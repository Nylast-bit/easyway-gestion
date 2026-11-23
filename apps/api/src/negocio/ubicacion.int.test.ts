import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { EquipoPlataforma } from '@easyway/shared';
import { iniciarPostgresEfimero } from '../../../../scripts/db/postgres-efimero';
import { crearApp } from '../app';
import { crearAlmacenLocal } from '../almacen/local';
import { crearBaseDatos } from '../db/cliente';
import { usuarios } from '../db/esquema';
import { hashearContrasena } from '../auth/criptografia';
import { ErrorPlataforma, type PlataformaGps } from '../whatsgps/cliente';

let base: Awaited<ReturnType<typeof iniciarPostgresEfimero>> | undefined;
let conexion: ReturnType<typeof crearBaseDatos>;
let app: ReturnType<typeof crearApp>;
let sinPlataforma: ReturnType<typeof crearApp>;
const sesiones: Record<string, string> = {};
const CLAVE = 'clave-segura-123';
let ahora = new Date('2026-11-21T15:00:00Z');
const reloj = () => ahora;
const IMEI = '863829070755440';

const equipo: EquipoPlataforma = {
  imei: IMEI, car_id: '77', nombre: 'HILUX', placa: 'L123456', sim: null, en_linea: true,
  ultima_senal_at: '2026-11-21T14:59:00Z', ultima_posicion_at: '2026-11-21T14:59:00Z', lat: 18.4865, lon: -69.9312, velocidad: 12,
  vencimiento_plataforma: '2099-09-09', vencimiento_usuario: '2027-11-21',
};
const plataforma: PlataformaGps = {
  equipo: vi.fn(async (imei: string) => (imei === IMEI ? equipo : null)),
  historial: vi.fn(async () => [{ lat: 18.4863, lon: -69.9312, at: '2026-11-21T13:09:00Z' }]),
  estados: vi.fn(async () => new Map([[IMEI, { en_linea: true, ultima_senal_at: '2026-11-21T14:59:00Z' }]])),
};

async function pedir(destino: ReturnType<typeof crearApp>, ruta: string, opciones: { cuerpo?: unknown; quien?: string | null } = {}) {
  const cookie = opciones.quien === null ? undefined : sesiones[opciones.quien ?? 'admin'];
  const r = await destino.request(`/api${ruta}`, {
    method: opciones.cuerpo === undefined ? 'GET' : 'POST',
    headers: { ...(opciones.cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
  });
  const texto = await r.text();
  return { estado: r.status, datos: texto ? JSON.parse(texto) : null };
}
const api = (ruta: string, opciones?: { cuerpo?: unknown; quien?: string | null }) => pedir(app, ruta, opciones);

async function iniciar(usuario: string, rol: 'admin' | 'tecnico', tecnico_id: number | null = null) {
  await conexion.bd.insert(usuarios).values({ nombre: usuario, usuario, rol, tecnico_id, contrasena_hash: await hashearContrasena(CLAVE) });
  const r = await app.request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identificador: usuario, contrasena: CLAVE }) });
  sesiones[usuario] = r.headers.get('set-cookie')!.split(';')[0];
}

let vehiculoId: number;

beforeAll(async () => {
  base = await iniciarPostgresEfimero();
  conexion = crearBaseDatos(base.url, { max: 6 });
  const almacen = crearAlmacenLocal({ directorio: mkdtempSync(join(tmpdir(), 'easyway-ubicacion-')) });
  const comun = { bd: conexion.bd, enviador: { enviar: async () => {} }, produccion: false, reloj, almacen };
  app = crearApp({ ...comun, plataformaGps: plataforma });
  sinPlataforma = crearApp(comun);
}, 180000);

afterAll(async () => {
  await conexion?.cerrar();
  await base?.detener();
});

beforeEach(async () => {
  ahora = new Date('2026-11-21T15:00:00Z');
  vi.mocked(plataforma.equipo).mockClear();
  await base!.cliente`TRUNCATE usuarios, sesiones, auditoria, enlaces_ubicacion, instalaciones, gps_asignaciones, simcard_asignaciones,
    vehiculo_imagenes, servicios, vehiculos, gps, simcards, clientes, tecnicos RESTART IDENTITY CASCADE`;
  await iniciar('admin', 'admin');
  const tecnico = (await api('/tecnicos', { cuerpo: { nombre: 'Técnico A' } })).datos.id;
  await iniciar('tec', 'tecnico', tecnico);
  const cliente = (await api('/clientes', { cuerpo: { nombre: 'Flota del Este SRL', tipo: 'Empresa' } })).datos.id;
  const equipoBd = (await api('/gps', { cuerpo: { imei: IMEI, modelo: 'S102A' } })).datos.id;
  vehiculoId = (await api('/vehiculos', { cuerpo: { cliente_id: cliente, marca: 'TOYOTA', modelo: 'HILUX', placa: 'L123456', color: 'BLANCO', tipo: 'Carro', gps_id: equipoBd } })).datos.id;
});

test('el técnico registra con la ubicación del teléfono y el admin comprueba en WhatsGPS', async () => {
  const ubicacion = { lat: 18.4861, lon: -69.9312, precision: 15.4, capturada_at: '2026-11-21T13:10:00Z' };
  const registro = await api('/campo/trabajos', { quien: 'tec', cuerpo: {
    cliente_nuevo: { nombre: 'Juan Pérez' }, vehiculo_nuevo: { marca: 'HONDA', placa: 'A000001' },
    imei: IMEI, tipo_servicio_id: 1, fecha_instalacion: '2026-11-21T09:00:00-04:00', ubicacion,
  } });
  expect(registro.estado).toBe(201);
  expect(registro.datos.ubicacion).toEqual({ ...ubicacion, precision: 15, capturada_at: '2026-11-21T13:10:00.000Z' });

  const sinUbicacion = await api('/campo/trabajos', { quien: 'tec', cuerpo: {
    cliente_nuevo: { nombre: 'Ana Gómez' }, vehiculo_nuevo: { marca: 'KIA' }, imei: '863829070755441', tipo_servicio_id: 1, fecha_instalacion: '2026-11-21T09:00:00-04:00',
  } });
  expect(sinUbicacion.datos.ubicacion).toBeNull();
  const fueraDeRango = await api('/campo/trabajos', { quien: 'tec', cuerpo: {
    cliente_nuevo: { nombre: 'Ana Gómez' }, vehiculo_nuevo: { marca: 'KIA' }, imei: IMEI, tipo_servicio_id: 1,
    fecha_instalacion: '2026-11-21T09:00:00-04:00', ubicacion: { ...ubicacion, lat: 95 },
  } });
  expect(fueraDeRango.estado).toBe(400);

  const pendientes = (await api('/aprobaciones')).datos;
  expect(pendientes.find((t: { id: number }) => t.id === registro.datos.id).ubicacion.lat).toBe(18.4861);

  const comprobacion = await api(`/aprobaciones/${registro.datos.id}/comprobar`);
  expect(comprobacion.estado).toBe(200);
  expect(comprobacion.datos).toMatchObject({ semaforo: 'verde', distancia_m: 22, posicion_comparada: { origen: 'historial' } });

  const desconocido = await api(`/aprobaciones/${sinUbicacion.datos.id}/comprobar`);
  expect(desconocido.datos.semaforo).toBe('rojo');
  expect(desconocido.datos.motivos[0].texto).toBe('El IMEI no está en la cuenta de WhatsGPS.');

  // Solo admin; sin credenciales de WhatsGPS → 503 claro.
  expect((await api(`/aprobaciones/${registro.datos.id}/comprobar`, { quien: 'tec' })).estado).toBe(403);
  const sinConfigurar = await pedir(sinPlataforma, `/aprobaciones/${registro.datos.id}/comprobar`);
  expect(sinConfigurar.estado).toBe(503);
  expect(sinConfigurar.datos.error).toContain('WHATSGPS_USUARIO');
});

test('ubicación del vehículo: consulta su GPS activo, queda en auditoría y traduce fallos de WhatsGPS', async () => {
  const r = await api(`/vehiculos/${vehiculoId}/ubicacion`);
  expect(r.estado).toBe(200);
  expect(r.datos).toMatchObject({ vehiculo_id: vehiculoId, imei: IMEI, equipo: { lat: 18.4865, en_linea: true } });
  const auditoria = await base!.cliente`SELECT accion, entidad_id FROM auditoria WHERE accion = 'consultar_ubicacion'`;
  expect(auditoria).toEqual([{ accion: 'consultar_ubicacion', entidad_id: vehiculoId }]);

  vi.mocked(plataforma.equipo).mockRejectedValueOnce(new ErrorPlataforma('WhatsGPS no respondió'));
  const caida = await api(`/vehiculos/${vehiculoId}/ubicacion`);
  expect(caida).toEqual({ estado: 502, datos: { error: 'WhatsGPS no respondió' } });
  expect((await api('/vehiculos/9999/ubicacion')).estado).toBe(404);
  expect((await api(`/vehiculos/${vehiculoId}/ubicacion`, { quien: 'tec' })).estado).toBe(403);
});

test('estados de los GPS para las tarjetas: solo admin, 503 sin WhatsGPS y no choca con /gps/:id', async () => {
  const r = await api('/gps/estados');
  expect(r).toEqual({ estado: 200, datos: { consultado_at: '2026-11-21T15:00:00.000Z', estados: { [IMEI]: { en_linea: true, ultima_senal_at: '2026-11-21T14:59:00Z' } } } });
  expect((await api('/gps/estados', { quien: 'tec' })).estado).toBe(403);
  expect((await pedir(sinPlataforma, '/gps/estados')).estado).toBe(503);
  expect((await api('/gps/1')).datos.imei).toBe(IMEI);
});

test('enlace para compartir: público sin sesión, sin datos del dueño, caduca y se puede revocar', async () => {
  const creado = await api(`/vehiculos/${vehiculoId}/enlaces`, { cuerpo: { horas: 6, motivo: 'Robo · denuncia 2026-1188' } });
  expect(creado.estado).toBe(201);
  expect(creado.datos).toMatchObject({ motivo: 'Robo · denuncia 2026-1188', expira_at: '2026-11-21T21:00:00.000Z', accesos: 0 });
  const token: string = creado.datos.token;
  expect(token).toMatch(/^[\w-]{43}$/);
  const [guardado] = await base!.cliente`SELECT token_hash FROM enlaces_ubicacion`;
  expect(guardado.token_hash).not.toBe(token);

  const publico = await api(`/publico/ubicacion/${token}`, { quien: null });
  expect(publico.estado).toBe(200);
  expect(publico.datos).toMatchObject({
    vehiculo: { marca: 'TOYOTA', modelo: 'HILUX', placa: 'L123456', color: 'BLANCO' },
    posicion: { lat: 18.4865, lon: -69.9312, velocidad: 12, en_linea: true }, aviso: null, fotos: [],
  });
  expect(JSON.stringify(publico.datos)).not.toContain('Flota del Este');
  await api(`/publico/ubicacion/${token}`, { quien: null });
  const lista = (await api(`/vehiculos/${vehiculoId}/enlaces`)).datos;
  expect(lista).toMatchObject([{ accesos: 2, creado_por_nombre: 'admin', revocado_at: null }]);
  expect(lista[0].token).toBeUndefined();

  // Caducado.
  ahora = new Date('2026-11-21T21:00:01Z');
  expect((await api(`/publico/ubicacion/${token}`, { quien: null })).estado).toBe(404);

  // Revocado.
  ahora = new Date('2026-11-21T15:00:00Z');
  const otro = (await api(`/vehiculos/${vehiculoId}/enlaces`, { cuerpo: {} })).datos;
  expect(otro.expira_at).toBe('2026-11-22T15:00:00.000Z');
  expect((await api(`/vehiculos/${vehiculoId}/enlaces/${otro.id}/revocar`, { cuerpo: {} })).estado).toBe(200);
  expect((await api(`/publico/ubicacion/${otro.token}`, { quien: null })).estado).toBe(404);
  expect((await api(`/vehiculos/${vehiculoId}/enlaces/${otro.id}/revocar`, { cuerpo: {} })).estado).toBe(404);
  expect((await api('/publico/ubicacion/no-es-un-token', { quien: null })).estado).toBe(404);

  // Sin WhatsGPS el enlace sigue abriendo con los datos del vehículo y un aviso.
  const sinPosicion = await pedir(sinPlataforma, `/publico/ubicacion/${(await api(`/vehiculos/${vehiculoId}/enlaces`, { cuerpo: {} })).datos.token}`, { quien: null });
  expect(sinPosicion.datos).toMatchObject({ posicion: null, aviso: 'La posición no está disponible en este momento.' });

  // Solo admin crea enlaces; un vehículo sin GPS no se puede compartir.
  expect((await api(`/vehiculos/${vehiculoId}/enlaces`, { cuerpo: {}, quien: 'tec' })).estado).toBe(403);
  const sinGps = (await api('/vehiculos', { cuerpo: { cliente_id: 1, marca: 'KIA', tipo: 'Carro' } })).datos.id;
  expect((await api(`/vehiculos/${sinGps}/enlaces`, { cuerpo: {} })).estado).toBe(409);
  expect((await api(`/vehiculos/${vehiculoId}/enlaces`, { cuerpo: { horas: 500 } })).estado).toBe(400);
  const acciones = await base!.cliente`SELECT accion FROM auditoria WHERE accion LIKE '%enlace%' OR accion = 'compartir_ubicacion' ORDER BY id`;
  expect(acciones.map(a => a.accion)).toEqual(['compartir_ubicacion', 'compartir_ubicacion', 'revocar_enlace_ubicacion', 'compartir_ubicacion']);
});
