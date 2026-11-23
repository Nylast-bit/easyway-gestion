import { describe, expect, test, vi } from 'vitest';
import { conMemoria, crearClienteWhatsGps, ErrorPlataforma, type PlataformaGps } from './cliente';

// Respuestas con la forma del API del portal (/web/api), sin datos reales.
const IMEI = '863829070755440';
const lista = [
  { carGroupId: '1', carGroupName: 'Clientes', monitorCarsVoList: [
    { carId: '9001', imei: IMEI, customExpireTime: '2099-09-09 00:00:00', carStatus: {} },
    { carId: '9002', imei: '863829070755441', carStatus: {} },
  ] },
  { carGroupId: '2', carGroupName: 'Vacío', monitorCarsVoList: [] },
];
const estado = { carId: '9001', imei: IMEI, online: 1, heartTime: 1_779_000_000_000, pointTime: 1_778_999_990_000, lat: 18.48, latc: 18.4861, lon: -69.93, lonc: -69.9312, speed: 33 };
const detalle = { imei: IMEI, carNo: 'L123456', machineName: 'TOYOTA HILUX', simNo: '8091802704', serviceTime: '2027-07-03', customExpireTime: '2099-09-09' };

type Respuestas = Record<string, Array<{ estado?: number; cuerpo: unknown }>>;
function simularFetch(respuestas: Respuestas) {
  const llamadas: { ruta: string; metodo: string; url: URL; encabezados: Record<string, string>; cuerpo: string | null }[] = [];
  const fetch = vi.fn(async (entrada: string | URL | Request, opciones?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.replace('/web/api/', '');
    llamadas.push({ ruta, metodo: opciones?.method ?? 'GET', url, encabezados: opciones?.headers as Record<string, string>, cuerpo: opciones?.body ? String(opciones.body) : null });
    const cola = respuestas[ruta];
    if (!cola?.length) return new Response('{}', { status: 404 });
    const siguiente = cola.length > 1 ? cola.shift()! : cola[0];
    return Response.json(siguiente.cuerpo, { status: siguiente.estado ?? 200 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, llamadas };
}

const opciones = { url: 'https://gps.ejemplo.com/web/api/', usuario: 'easyway', clave: 'secreta', appId: 'id-app', appKey: 'llave-app', appVersion: '1.0.0', clientType: '20' };
const ok = (data: unknown) => ({ cuerpo: { ret: 1, code: '200', data } });
const rutasBase = (): Respuestas => ({
  'user-service/user/login': [ok({ token: 'tok-1' })],
  'device-service/structure/v2/getMonitorCars': [ok(lista)],
  'device-service/carStatus/getByCarIds': [ok([estado])],
  'device-service/car/deviceDetail': [ok(detalle)],
});

describe('cliente WhatsGPS (API del portal)', () => {
  test('inicia sesión con las constantes del portal, busca el carId y normaliza estado y vencimientos', async () => {
    const { fetch, llamadas } = simularFetch(rutasBase());
    const cliente = crearClienteWhatsGps({ ...opciones, fetch });
    expect(await cliente.equipo(IMEI)).toEqual({
      imei: IMEI, car_id: '9001', nombre: 'TOYOTA HILUX', placa: 'L123456', sim: '8091802704', en_linea: true,
      ultima_senal_at: new Date(estado.heartTime).toISOString(), ultima_posicion_at: new Date(estado.pointTime).toISOString(),
      lat: 18.4861, lon: -69.9312, velocidad: 33, vencimiento_plataforma: '2027-07-03', vencimiento_usuario: '2099-09-09',
    });
    const login = llamadas.find(l => l.ruta === 'user-service/user/login')!;
    expect(login.metodo).toBe('POST');
    expect(login.encabezados).toMatchObject({ appId: 'id-app', appKey: 'llave-app', appVersion: '1.0.0', clientType: '20', 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(Object.fromEntries(new URLSearchParams(login.cuerpo!))).toEqual({ name: 'easyway', password: 'secreta', timeZoneSecond: '-14400', lang: 'en' });
    // La lista incluye las subcuentas de los clientes.
    expect(JSON.parse(llamadas.find(l => l.ruta.endsWith('getMonitorCars'))!.cuerpo!)).toMatchObject({ subFlag: 1, mapType: 2 });
    const estadoLlamada = llamadas.find(l => l.ruta.endsWith('getByCarIds'))!;
    expect(estadoLlamada.encabezados.token).toBe('tok-1');
    expect(Object.fromEntries(estadoLlamada.url.searchParams)).toEqual({ carIds: '9001', mapType: '2' });
    expect(llamadas.find(l => l.ruta.endsWith('deviceDetail'))!.url.searchParams.get('carId')).toBe('9001');
    expect(estadoLlamada.url.origin).toBe('https://gps.ejemplo.com');

    // Segunda consulta: ni otro login ni otra lista completa.
    await cliente.equipo(IMEI);
    expect(llamadas.filter(l => l.ruta === 'user-service/user/login')).toHaveLength(1);
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars'))).toHaveLength(1);
  });

  test('token caducado (401 o 10006): vuelve a iniciar sesión y repite la consulta una vez', async () => {
    const rutas = rutasBase();
    rutas['user-service/user/login'] = [ok({ token: 'viejo' }), ok({ token: 'nuevo' })];
    rutas['device-service/structure/v2/getMonitorCars'] = [{ estado: 401, cuerpo: { ret: 0, code: '10006', msg: 'No permission' } }, ok(lista)];
    rutas['device-service/carStatus/getByCarIds'] = [ok([{ ...estado, online: 0, latc: 0, lonc: 0, lat: 0, lon: 0 }])];
    const { fetch, llamadas } = simularFetch(rutas);
    const equipo = await crearClienteWhatsGps({ ...opciones, fetch }).equipo(IMEI);
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars')).map(l => l.encabezados.token)).toEqual(['viejo', 'nuevo']);
    // 0,0 significa "sin posición".
    expect(equipo).toMatchObject({ en_linea: false, lat: null, lon: null });
  });

  test('IMEI que no está en la cuenta → null, recargando la lista como mucho una vez por minuto', async () => {
    let ahora = 0;
    const { fetch, llamadas } = simularFetch(rutasBase());
    const cliente = crearClienteWhatsGps({ ...opciones, fetch, reloj: () => new Date(ahora) });
    expect(await cliente.equipo('000000000000000')).toBeNull();
    ahora = 30_000;
    expect(await cliente.equipo('000000000000001')).toBeNull();
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars'))).toHaveLength(1);
    ahora = 61_000;
    expect(await cliente.equipo('000000000000002')).toBeNull();
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars'))).toHaveLength(2);
  });

  test('errores claros sin revelar credenciales: usuario/clave, constantes del portal y token rechazado', async () => {
    const malas = simularFetch({ 'user-service/user/login': [{ cuerpo: { ret: 0, code: '20001', msg: 'Wrong account or password' } }] });
    const error = await crearClienteWhatsGps({ ...opciones, fetch: malas.fetch }).equipo(IMEI).catch(e => e);
    expect(error).toBeInstanceOf(ErrorPlataforma);
    expect(error.message).toContain('WHATSGPS_USUARIO y WHATSGPS_CLAVE');
    expect(error.message).not.toMatch(/secreta|llave-app/);

    const app = simularFetch({ 'user-service/user/login': [{ estado: 401, cuerpo: { ret: 0, code: 'C08007', msg: '需要认证' } }] });
    await expect(crearClienteWhatsGps({ ...opciones, fetch: app.fetch }).equipo(IMEI)).rejects.toThrow('WHATSGPS_APP_ID y WHATSGPS_APP_KEY');

    const rechazado = simularFetch({ ...rutasBase(), 'device-service/structure/v2/getMonitorCars': [{ estado: 401, cuerpo: { ret: 0, code: '10006' } }] });
    await expect(crearClienteWhatsGps({ ...opciones, fetch: rechazado.fetch }).equipo(IMEI)).rejects.toThrow('token recién emitido');
  });

  test('sin red o con respuesta no JSON → ErrorPlataforma', async () => {
    const caido = vi.fn(async () => { throw new TypeError('fetch failed'); }) as unknown as typeof globalThis.fetch;
    await expect(crearClienteWhatsGps({ ...opciones, fetch: caido }).equipo(IMEI)).rejects.toThrow('WhatsGPS no respondió');
    const html = vi.fn(async () => new Response('<html>', { status: 502 })) as unknown as typeof globalThis.fetch;
    await expect(crearClienteWhatsGps({ ...opciones, fetch: html }).equipo(IMEI)).rejects.toThrow('estado 502');
  });

  test('estados: en línea y último reporte de todos los equipos con una sola lista, reutilizada un minuto', async () => {
    let ahora = 0;
    const rutas = rutasBase();
    rutas['device-service/structure/v2/getMonitorCars'] = [ok([{ carGroupId: '1', monitorCarsVoList: [
      { carId: '9001', imei: IMEI, carStatus: { online: 1, heartTime: 1_779_000_000_000 } },
      { carId: '9002', imei: '863829070755441', carStatus: { online: 0 } },
    ] }])];
    const { fetch, llamadas } = simularFetch(rutas);
    const cliente = crearClienteWhatsGps({ ...opciones, fetch, reloj: () => new Date(ahora) });
    expect(Object.fromEntries(await cliente.estados())).toEqual({
      [IMEI]: { en_linea: true, ultima_senal_at: new Date(1_779_000_000_000).toISOString() },
      '863829070755441': { en_linea: false, ultima_senal_at: null },
    });
    ahora = 30_000;
    await cliente.estados();
    // La misma lista sirve para traducir IMEI→carId.
    await cliente.equipo(IMEI);
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars'))).toHaveLength(1);
    ahora = 61_000;
    await cliente.estados();
    expect(llamadas.filter(l => l.ruta.endsWith('getMonitorCars'))).toHaveLength(2);
  });

  test('historial: sin endpoint documentado devuelve vacío (la comprobación usa la posición actual)', async () => {
    const { fetch, llamadas } = simularFetch(rutasBase());
    expect(await crearClienteWhatsGps({ ...opciones, fetch }).historial('9001', new Date(0), new Date())).toEqual([]);
    expect(llamadas).toHaveLength(0);
  });
});

test('conMemoria: reutiliza la consulta unos segundos y no guarda errores', async () => {
  let ahora = 0;
  let fallar = true;
  const base: PlataformaGps = {
    equipo: vi.fn(async (imei: string) => {
      if (fallar) { fallar = false; throw new ErrorPlataforma('caída'); }
      return { imei } as never;
    }),
    historial: vi.fn(async () => []),
    estados: vi.fn(async () => new Map()),
  };
  const conCache = conMemoria(base, 20_000, () => new Date(ahora));
  await expect(conCache.equipo('1')).rejects.toThrow('caída');
  await conCache.equipo('1');
  ahora = 10_000;
  await conCache.equipo('1');
  expect(base.equipo).toHaveBeenCalledTimes(2);
  ahora = 25_000;
  await conCache.equipo('1');
  expect(base.equipo).toHaveBeenCalledTimes(3);
});
