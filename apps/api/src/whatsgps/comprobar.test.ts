import { expect, test, vi } from 'vitest';
import type { EquipoPlataforma } from '@easyway/shared';
import { comprobarInstalacion, evaluarInstalacion, puntoMasCercano } from './comprobar';
import type { PlataformaGps } from './cliente';

const ahora = new Date('2026-11-21T15:00:00Z');
const fechaTrabajo = new Date('2026-11-21T13:00:00Z');
// Santo Domingo; ~111 m por cada 0.001° de latitud.
const tecnico = { lat: 18.4861, lon: -69.9312, precision: 20, capturada_at: '2026-11-21T13:10:00Z' };
const equipo: EquipoPlataforma = {
  imei: '863829070755440', car_id: '1', nombre: null, placa: null, sim: null, en_linea: true,
  ultima_senal_at: '2026-11-21T14:59:00Z', ultima_posicion_at: '2026-11-21T14:59:00Z', lat: 18.5, lon: -69.9, velocidad: 0,
  vencimiento_plataforma: '2027-11-21', vencimiento_usuario: '2027-11-21',
};
const cerca = { lat: 18.4865, lon: -69.9312, at: '2026-11-21T13:09:00Z', origen: 'historial' as const };

test('verde: en línea y a pocos metros del teléfono a la hora del registro', () => {
  const r = evaluarInstalacion({ equipo, ubicacion: tecnico, fechaTrabajo, posicion: cerca, ahora });
  expect(r.semaforo).toBe('verde');
  expect(r.distancia_m).toBe(44);
  expect(r.motivos.map(m => m.texto)).toContain('A la hora del registro el GPS estaba a 44 m del teléfono del técnico.');
});

test('rojo: IMEI fuera de la cuenta o lejos del técnico según el historial', () => {
  expect(evaluarInstalacion({ equipo: null, ubicacion: tecnico, fechaTrabajo, posicion: null, ahora }).motivos[0])
    .toEqual({ nivel: 'rojo', texto: 'El IMEI no está en la cuenta de WhatsGPS.' });
  const lejos = evaluarInstalacion({ equipo, ubicacion: tecnico, fechaTrabajo, posicion: { ...cerca, lat: 18.6 }, ahora });
  expect(lejos.semaforo).toBe('rojo');
  expect(lejos.motivos[0].texto).toBe('A la hora del registro el GPS estaba a 13 km del teléfono del técnico.');
});

test('amarillo: posición actual lejana (el vehículo pudo moverse), sin ubicación o enviado tarde', () => {
  const actual = evaluarInstalacion({ equipo, ubicacion: tecnico, fechaTrabajo, posicion: { ...cerca, lat: 18.6, origen: 'actual' }, ahora });
  expect(actual.semaforo).toBe('amarillo');
  expect(actual.motivos[0].texto).toContain('el vehículo pudo moverse');

  const sinUbicacion = evaluarInstalacion({ equipo, ubicacion: null, fechaTrabajo, posicion: cerca, ahora });
  expect(sinUbicacion.motivos[0]).toEqual({ nivel: 'amarillo', texto: 'El técnico no compartió la ubicación del teléfono.' });

  const tarde = evaluarInstalacion({ equipo, ubicacion: { ...tecnico, capturada_at: '2026-11-22T01:00:00Z', precision: 2500 }, fechaTrabajo, posicion: cerca, ahora });
  expect(tarde.motivos.map(m => m.texto)).toEqual(expect.arrayContaining([
    'Ubicación del teléfono poco precisa (±2.5 km).',
    'Se envió 12 h después del trabajo: la ubicación puede no ser la del lugar.',
  ]));
});

test('fuera de línea: amarillo tras 1 día, rojo tras 3 y aviso si no reporta desde el trabajo', () => {
  const offline = (senal: string) => evaluarInstalacion({ equipo: { ...equipo, en_linea: false, ultima_senal_at: senal }, ubicacion: tecnico, fechaTrabajo, posicion: cerca, ahora });
  expect(offline('2026-11-21T10:00:00Z').motivos.map(m => m.nivel)).toEqual(['amarillo', 'verde', 'verde']);
  expect(offline('2026-11-19T10:00:00Z').semaforo).toBe('amarillo');
  const viejo = offline('2026-11-10T10:00:00Z');
  expect(viejo.semaforo).toBe('rojo');
  expect(viejo.motivos[0].texto).toBe('Fuera de línea; último reporte hace 11 días.');
});

test('puntoMasCercano: elige el más próximo dentro de una hora', () => {
  const puntos = [
    { lat: 1, lon: 1, at: '2026-11-21T12:00:00Z' },
    { lat: 2, lon: 2, at: '2026-11-21T13:20:00Z' },
    { lat: 3, lon: 3, at: '2026-11-21T13:05:00Z' },
  ];
  expect(puntoMasCercano(puntos, new Date('2026-11-21T13:10:00Z'))?.lat).toBe(3);
  expect(puntoMasCercano(puntos, new Date('2026-11-21T18:00:00Z'))).toBeNull();
});

test('comprobarInstalacion: usa el historial alrededor de la ubicación y, si falla, la posición actual', async () => {
  const plataforma: PlataformaGps = {
    equipo: vi.fn(async () => equipo),
    historial: vi.fn(async () => [{ lat: 18.4865, lon: -69.9312, at: '2026-11-21T13:09:00Z' }]),
    estados: vi.fn(async () => new Map()),
  };
  const r = await comprobarInstalacion(plataforma, { imei: equipo.imei, ubicacion: tecnico, fechaTrabajo }, ahora);
  expect(r.posicion_comparada).toEqual({ ...cerca });
  expect(plataforma.historial).toHaveBeenCalledWith('1', new Date('2026-11-21T07:10:00Z'), new Date('2026-11-21T15:00:00Z'));
  expect(r.semaforo).toBe('verde');

  plataforma.historial = vi.fn(async () => { throw new Error('sin historial'); });
  const actual = await comprobarInstalacion(plataforma, { imei: equipo.imei, ubicacion: tecnico, fechaTrabajo }, ahora);
  expect(actual.posicion_comparada).toEqual({ lat: 18.5, lon: -69.9, at: equipo.ultima_posicion_at, origen: 'actual' });
});
