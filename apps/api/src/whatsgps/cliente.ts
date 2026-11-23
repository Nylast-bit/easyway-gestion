import type { EquipoPlataforma, EstadoGpsPlataforma } from '@easyway/shared';

// Cliente del API del portal web de WhatsGPS (https://www.whatsgps.com/web/api). El manual antiguo
// (`user/login.do`) ya no acepta inicios de sesión: responde 401 «需要认证». El portal exige en cada petición
// los encabezados appId/appKey/appVersion/clientType (constantes de su JavaScript público) y el token de la
// sesión en el encabezado `token`. No es un API oficial: si WhatsGPS cambia esas constantes, hay que
// actualizar las variables WHATSGPS_APP_*. Ver docs/whatsgps-api.md. Solo se usa desde el servidor.

export interface PuntoHistorial { lat: number; lon: number; at: string }

export interface PlataformaGps {
  /** Ficha y estado en vivo de un IMEI; null si no está en la cuenta. */
  equipo(imei: string): Promise<EquipoPlataforma | null>;
  /** Puntos del recorrido entre dos instantes (vacío si no hay datos). */
  historial(carId: string, desde: Date, hasta: Date): Promise<PuntoHistorial[]>;
  /** En línea y último reporte de todos los equipos de la cuenta, por IMEI. */
  estados(): Promise<Map<string, EstadoGpsPlataforma>>;
}

export class ErrorPlataforma extends Error {
  constructor(mensaje: string, public codigo?: string) { super(mensaje); }
}

export interface OpcionesWhatsGps {
  /** Base del API del portal, p. ej. https://www.whatsgps.com/web/api */
  url: string;
  usuario: string;
  clave: string;
  appId: string;
  appKey: string;
  appVersion: string;
  clientType: string;
  fetch?: typeof globalThis.fetch;
  /** Milisegundos máximos por petición. */
  espera?: number;
  reloj?: () => Date;
}

interface Respuesta { ret?: number; code?: string | number; data?: unknown }
type Fila = Record<string, unknown>;
type Consulta = { query?: Record<string, string>; formulario?: Record<string, string>; json?: unknown };

// HTTP 401 o estos códigos: token caducado o ausente (10006 en el portal; C08007 «se requiere autenticación»).
const CODIGOS_TOKEN = new Set(['10006', 'C08007']);
// RD está en UTC−4.
const ZONA_RD_SEGUNDOS = String(-4 * 3600);
// La lista completa de equipos (con subcuentas) pesa ~0,5 MB: se guarda el mapa IMEI→carId un rato.
const VIGENCIA_MAPA = 10 * 60_000;
const ESPERA_ENTRE_RECARGAS = 60_000;
// Las tarjetas muestran el estado de todos los equipos: la lista se reutiliza durante un minuto.
const VIGENCIA_ESTADOS = 60_000;

const numero = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

/** Milisegundos o "yyyy-MM-dd HH:mm:ss" (UTC) → ISO. */
function instante(v: unknown): string | null {
  const n = numero(v);
  if (n !== null && n > 0) return new Date(n).toISOString();
  const t = texto(v);
  if (!t) return null;
  const fecha = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(t) ? t : `${t.replace(' ', 'T')}Z`);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

/** Fecha de vencimiento → "yyyy-MM-dd". */
function dia(v: unknown): string | null {
  const t = texto(v);
  if (t && /^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const iso = instante(v);
  return iso ? iso.slice(0, 10) : null;
}

/** Coordenada válida: prefiere la calibrada (mapType=2, Google/WGS84) y descarta el 0,0 de "sin posición". */
function coordenadas(f: Fila): { lat: number; lon: number } | null {
  const lat = numero(f.latc) || numero(f.lat);
  const lon = numero(f.lonc) || numero(f.lon);
  if (lat === null || lon === null || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export function crearClienteWhatsGps(opciones: OpcionesWhatsGps): PlataformaGps {
  const { usuario, clave, fetch = globalThis.fetch, espera = 15_000, reloj = () => new Date() } = opciones;
  const base = opciones.url.replace(/\/$/, '');
  const aplicacion = { appId: opciones.appId, appKey: opciones.appKey, appVersion: opciones.appVersion, clientType: opciones.clientType };
  let token: string | null = null;
  let iniciando: Promise<string> | null = null;
  let mapa: { hasta: number; recargado: number; carIds: Map<string, string> } | null = null;
  let recargando: Promise<Map<string, string>> | null = null;
  let estados: { hasta: number; porImei: Map<string, EstadoGpsPlataforma> } | null = null;

  async function pedir(metodo: 'GET' | 'POST', ruta: string, { query, formulario, json }: Consulta, conToken: string | null) {
    const destino = new URL(`${base}/${ruta}`);
    for (const [k, v] of Object.entries(query ?? {})) destino.searchParams.set(k, v);
    const encabezados: Record<string, string> = { ...aplicacion, Accept: 'application/json' };
    if (conToken) encabezados.token = conToken;
    let cuerpo: BodyInit | undefined;
    if (formulario) { cuerpo = new URLSearchParams(formulario); encabezados['Content-Type'] = 'application/x-www-form-urlencoded'; }
    else if (json !== undefined) { cuerpo = JSON.stringify(json); encabezados['Content-Type'] = 'application/json'; }
    let respuesta: Response;
    try {
      respuesta = await fetch(destino, { method: metodo, headers: encabezados, body: cuerpo, signal: AbortSignal.timeout(espera) });
    } catch {
      throw new ErrorPlataforma('WhatsGPS no respondió');
    }
    let datos: Respuesta | null = null;
    try { datos = (await respuesta.json()) as Respuesta; } catch { /* se trata abajo */ }
    return { estado: respuesta.status, datos };
  }

  async function iniciarSesion() {
    const { estado, datos } = await pedir('POST', 'user-service/user/login', {
      formulario: { name: usuario, password: clave, timeZoneSecond: ZONA_RD_SEGUNDOS, lang: 'en' },
    }, null);
    const nuevo = datos?.ret === 1 ? texto((datos.data as Fila | undefined)?.token) : null;
    if (nuevo) return nuevo;
    // Los mensajes nombran las variables, nunca sus valores.
    if (estado === 401 || CODIGOS_TOKEN.has(String(datos?.code))) {
      throw new ErrorPlataforma('WhatsGPS rechazó la aplicación: revisa WHATSGPS_APP_ID y WHATSGPS_APP_KEY (pueden haber cambiado en el portal)', String(datos?.code ?? estado));
    }
    if (!datos) throw new ErrorPlataforma(`WhatsGPS respondió con estado ${estado}`);
    throw new ErrorPlataforma('No se pudo iniciar sesión en WhatsGPS: revisa WHATSGPS_USUARIO y WHATSGPS_CLAVE', String(datos.code ?? ''));
  }

  // Un solo inicio de sesión a la vez aunque lleguen varias consultas juntas.
  async function obtenerToken(renovar: boolean) {
    if (renovar) token = null;
    if (token) return token;
    iniciando ??= iniciarSesion().finally(() => { iniciando = null; });
    token = await iniciando;
    return token;
  }

  async function llamar(metodo: 'GET' | 'POST', ruta: string, consulta: Consulta): Promise<unknown> {
    for (const renovar of [false, true]) {
      const { estado, datos } = await pedir(metodo, ruta, consulta, await obtenerToken(renovar));
      if (datos?.ret === 1) return datos.data;
      const tokenRechazado = estado === 401 || CODIGOS_TOKEN.has(String(datos?.code));
      // Token caducado: se inicia sesión otra vez y se repite la consulta una sola vez.
      if (tokenRechazado && !renovar) continue;
      if (tokenRechazado) throw new ErrorPlataforma('WhatsGPS rechazó el token recién emitido: revisa WHATSGPS_APP_ID y WHATSGPS_APP_KEY', String(datos?.code ?? estado));
      if (!datos) throw new ErrorPlataforma(`WhatsGPS respondió con estado ${estado}`);
      throw new ErrorPlataforma(`WhatsGPS rechazó la consulta (código ${datos.code ?? 'desconocido'})`, String(datos.code ?? ''));
    }
    throw new ErrorPlataforma('WhatsGPS rechazó la consulta');
  }

  /** IMEI → carId de todos los equipos de la cuenta, incluidas las subcuentas de los clientes (subFlag=1). */
  async function cargarMapa() {
    const grupos = await llamar('POST', 'device-service/structure/v2/getMonitorCars', {
      json: { subFlag: 1, targetEntId: '', carGroupIds: '', orderType: '0', carId: '', mapType: 2, isQueryDeviceImage: 0 },
    });
    const carIds = new Map<string, string>();
    const porImei = new Map<string, EstadoGpsPlataforma>();
    for (const grupo of (Array.isArray(grupos) ? grupos : []) as Fila[]) {
      for (const equipo of (Array.isArray(grupo.monitorCarsVoList) ? grupo.monitorCarsVoList : []) as Fila[]) {
        const imei = texto(equipo.imei);
        const carId = texto(equipo.carId);
        if (!imei || !carId) continue;
        carIds.set(imei, carId);
        const estado = (equipo.carStatus ?? {}) as Fila;
        porImei.set(imei, { en_linea: numero(estado.online) === 1, ultima_senal_at: instante(estado.heartTime) });
      }
    }
    const ahora = reloj().getTime();
    mapa = { hasta: ahora + VIGENCIA_MAPA, recargado: ahora, carIds };
    estados = { hasta: ahora + VIGENCIA_ESTADOS, porImei };
    return carIds;
  }

  async function buscarCarId(imei: string) {
    const ahora = reloj().getTime();
    if (mapa && mapa.hasta > ahora && mapa.carIds.has(imei)) return mapa.carIds.get(imei)!;
    // Si no está, se recarga (puede ser un equipo nuevo), pero no más de una vez por minuto.
    const puedeRecargar = !mapa || mapa.hasta <= ahora || ahora - mapa.recargado >= ESPERA_ENTRE_RECARGAS;
    if (puedeRecargar) {
      recargando ??= cargarMapa().finally(() => { recargando = null; });
      return (await recargando).get(imei) ?? null;
    }
    return mapa?.carIds.get(imei) ?? null;
  }

  return {
    async equipo(imei) {
      const carId = await buscarCarId(imei);
      if (!carId) return null;
      const [estados, detalle] = await Promise.all([
        llamar('GET', 'device-service/carStatus/getByCarIds', { query: { carIds: carId, mapType: '2' } }),
        llamar('GET', 'device-service/car/deviceDetail', { query: { carId } }),
      ]);
      const estado = ((Array.isArray(estados) ? estados : []) as Fila[]).find(e => texto(e.carId) === carId) ?? {};
      const ficha = (detalle ?? {}) as Fila;
      const punto = coordenadas(estado);
      return {
        imei, car_id: carId,
        nombre: texto(ficha.machineName), placa: texto(ficha.carNo), sim: texto(ficha.simNo),
        en_linea: numero(estado.online) === 1,
        ultima_senal_at: instante(estado.heartTime), ultima_posicion_at: instante(estado.pointTime),
        lat: punto?.lat ?? null, lon: punto?.lon ?? null, velocidad: numero(estado.speed),
        // "Expiry time" del Device List = serviceTime; "User Expiration Time" = customExpireTime.
        vencimiento_plataforma: dia(ficha.serviceTime), vencimiento_usuario: dia(ficha.customExpireTime),
      };
    },

    async estados() {
      if (!estados || estados.hasta <= reloj().getTime()) {
        recargando ??= cargarMapa().finally(() => { recargando = null; });
        await recargando;
      }
      return estados!.porImei;
    },

    // El portal tiene `location-service/position/queryHistory`, pero sus parámetros no están documentados
    // (responde 500 con los del manual antiguo). Hasta tener el Open API oficial, la comprobación usa la
    // posición actual del equipo.
    async historial() {
      return [];
    },
  };
}

/**
 * Guarda cada equipo unos segundos: el enlace público se refresca solo y no debe consultar
 * WhatsGPS en cada visita ni con varias personas mirándolo a la vez.
 */
export function conMemoria(plataforma: PlataformaGps, milisegundos: number, reloj: () => Date = () => new Date()): PlataformaGps {
  const memoria = new Map<string, { hasta: number; valor: Promise<EquipoPlataforma | null> }>();
  return {
    equipo(imei) {
      const ahora = reloj().getTime();
      const guardado = memoria.get(imei);
      if (guardado && guardado.hasta > ahora) return guardado.valor;
      const valor = plataforma.equipo(imei);
      memoria.set(imei, { hasta: ahora + milisegundos, valor });
      // Un error no se guarda: la siguiente visita vuelve a intentarlo.
      valor.catch(() => memoria.delete(imei));
      if (memoria.size > 500) for (const [clave, v] of memoria) if (v.hasta <= ahora) memoria.delete(clave);
      return valor;
    },
    historial: (carId, desde, hasta) => plataforma.historial(carId, desde, hasta),
    estados: () => plataforma.estados(),
  };
}
