import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import TrabajoCampo from '../pantallas/TrabajoCampo';
import Aprobaciones from '../pantallas/Aprobaciones';
import Vehicles from '../pantallas/Vehicles';
import UbicacionCompartida from '../pantallas/UbicacionCompartida';
import Gps from '../pantallas/Gps';
import Simcards from '../pantallas/Simcards';
import { olvidarEstadosGps } from '../lib/estadosGps';
import { respuestaPorDefecto } from './preparacion';

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: avisos, Toaster: () => null }));

function simularApi(rutas: Record<string, () => Response>) {
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, opciones?: RequestInit) => {
    const metodo = opciones?.method ?? 'GET';
    llamadas.push({ url, metodo, cuerpo: opciones?.body ? JSON.parse(String(opciones.body)) : undefined });
    return rutas[`${metodo} ${url}`]?.() ?? respuestaPorDefecto(url);
  }));
  return llamadas;
}

function simularGeolocalizacion(resultado: 'ok' | 'denegado') {
  const getCurrentPosition = vi.fn((exito: PositionCallback, fallo: PositionErrorCallback) => {
    if (resultado === 'ok') exito({ coords: { latitude: 18.48612345, longitude: -69.93121234, accuracy: 12.4 }, timestamp: Date.parse('2026-11-21T13:10:00Z') } as GeolocationPosition);
    else fallo({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' } as GeolocationPositionError);
  });
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
}
afterEach(() => { Reflect.deleteProperty(navigator, 'geolocation'); });
beforeEach(() => olvidarEstadosGps());

const sinCoincidencias = { clientes: [], vehiculos: [], gps: null, simcard: null };
const trabajo = {
  id: 21, aprobacion: 'Pendiente', estado: 'Completado', tipo: 'Instalación', fecha_instalacion: '2026-11-21T13:00:00Z', created_at: '',
  motivo_rechazo: null, notas: null, cliente_nombre: 'Flota del Este SRL · nuevo', vehiculo_descripcion: 'TOYOTA HILUX (L123456) · nuevo',
  imei: '863829070000001', sim: null, vehiculo_id: null, costo_tecnico: null, costo_pagado_at: null, tecnico_nombre: 'Pedro', registrada_por_nombre: 'pedro', fotos: 0,
  ubicacion: null,
  propuesta: { cliente_id: null, cliente_nuevo: { nombre: 'Flota del Este SRL', telefono: null, correo: null, tipo: 'Empresa', documento: null, notas: null },
    vehiculo_nuevo: { marca: 'TOYOTA', modelo: 'HILUX', placa: 'L123456', año: null, chasis: null, color: null, tipo: 'Carro' }, imei: '863829070000001', sim: null },
  coincidencias: sinCoincidencias,
};
const rutasTecnico = {
  'GET /api/campo/trabajos': () => Response.json([]),
  'GET /api/campo/costos': () => Response.json({ tecnico_id: 2, tecnico_nombre: 'Pedro', trabajos: 0, total: 0, pagado: 0, pendiente: 0 }),
  'GET /api/tipos-servicio?activos=1': () => Response.json([{ id: 1, nombre: 'Instalación', activo: true }]),
  'POST /api/campo/trabajos': () => Response.json(trabajo, { status: 201 }),
};

async function llenarYEnviar() {
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo trabajo/ }));
  await waitFor(() => expect(screen.getByLabelText('Tipo de servicio *')).toHaveValue('1'));
  fireEvent.click(screen.getByRole('button', { name: 'Es un cliente nuevo' }));
  fireEvent.change(screen.getByLabelText('Cliente *'), { target: { value: 'Flota del Este SRL' } });
  fireEvent.change(screen.getByLabelText('Vehículo *'), { target: { value: 'L123456' } });
  fireEvent.change(screen.getByLabelText('IMEI *'), { target: { value: '863829070000001' } });
}

test('técnico: el trabajo se envía con la ubicación del teléfono', async () => {
  simularGeolocalizacion('ok');
  const llamadas = simularApi(rutasTecnico);
  render(<TrabajoCampo />);
  await llenarYEnviar();
  expect(await screen.findByText('Ubicación lista (±12 m). Se guarda con el trabajo.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Enviar trabajo' }));
  await waitFor(() => expect(llamadas.find(l => l.metodo === 'POST')).toBeDefined());
  expect((llamadas.find(l => l.metodo === 'POST')!.cuerpo as { ubicacion: unknown }).ubicacion)
    .toEqual({ lat: 18.486123, lon: -69.931212, precision: 12, capturada_at: '2026-11-21T13:10:00.000Z' });
});

test('técnico: sin permiso de ubicación se avisa y el trabajo se envía igual', async () => {
  simularGeolocalizacion('denegado');
  const llamadas = simularApi(rutasTecnico);
  render(<TrabajoCampo />);
  await llenarYEnviar();
  expect(await screen.findByText(/no dio permiso para la ubicación/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Enviar trabajo' }));
  await waitFor(() => expect(llamadas.find(l => l.metodo === 'POST')).toBeDefined());
  expect((llamadas.find(l => l.metodo === 'POST')!.cuerpo as { ubicacion: unknown }).ubicacion).toBeNull();
});

test('aprobaciones: marca el trabajo sin ubicación y muestra el semáforo de WhatsGPS', async () => {
  simularApi({
    'GET /api/aprobaciones': () => Response.json([trabajo]),
    'GET /api/aprobaciones/21/comprobar': () => Response.json({
      semaforo: 'rojo', distancia_m: 13000, consultado_at: '2026-11-21T15:00:00Z', ubicacion_tecnico: null,
      motivos: [{ nivel: 'rojo', texto: 'A la hora del registro el GPS estaba a 13 km del teléfono del técnico.' }, { nivel: 'verde', texto: 'El equipo está en línea.' }],
      equipo: { imei: trabajo.imei, car_id: '1', nombre: null, placa: null, sim: null, en_linea: true, ultima_senal_at: '2026-11-21T14:59:00Z',
        ultima_posicion_at: '2026-11-21T14:59:00Z', lat: 18.6, lon: -69.9, velocidad: 0, vencimiento_plataforma: '2099-09-09', vencimiento_usuario: '2027-11-21' },
      posicion_comparada: { lat: 18.6, lon: -69.9, at: '2026-11-21T13:09:00Z', origen: 'historial' },
    }),
  });
  render(<Aprobaciones />);
  fireEvent.click(await screen.findByRole('button', { name: /Instalación ·/ }));
  expect(screen.getByText('El técnico envió el trabajo sin la ubicación del teléfono.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Comprobar en WhatsGPS' }));
  expect(await screen.findByText('No cuadra')).toBeInTheDocument();
  expect(screen.getByText('A la hora del registro el GPS estaba a 13 km del teléfono del técnico.')).toBeInTheDocument();
  expect(screen.getByText('Plataforma: Sin vencimiento')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Ver en el mapa/ })).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=18.600000,-69.900000');
});

const vehiculo = {
  id: 7, cliente_id: 1, cliente_nombre: 'Transporte del Caribe SRL', marca: 'TOYOTA', modelo: 'HILUX', año: 2022, placa: 'L123456', chasis: 'MR0FB8CD3N0123456',
  color: 'BLANCO', tipo: 'Carro', gps: { id: 11, imei: '863829070755440', modelo: 'S102A' }, imagenes: 0, miniatura: null, created_at: '',
};

test('vehículos: ubicación en vivo, búsqueda por IMEI y enlace temporal para compartir', async () => {
  const llamadas = simularApi({
    'GET /api/vehiculos': () => Response.json([vehiculo, { ...vehiculo, id: 8, placa: 'A000001', gps: null, chasis: null }]),
    'GET /api/vehiculos/7/ubicacion': () => Response.json({ vehiculo_id: 7, imei: vehiculo.gps.imei, consultado_at: '', equipo: {
      imei: vehiculo.gps.imei, car_id: '1', nombre: null, placa: null, sim: null, en_linea: true, ultima_senal_at: '2026-11-21T14:59:00Z',
      ultima_posicion_at: '2026-11-21T14:59:00Z', lat: 18.4865, lon: -69.9312, velocidad: 40, vencimiento_plataforma: '2027-01-10', vencimiento_usuario: null } }),
    'GET /api/vehiculos/7/enlaces': () => Response.json([]),
    'POST /api/vehiculos/7/enlaces': () => Response.json({ id: 3, vehiculo_id: 7, motivo: 'Robo', creado_por_nombre: 'Ana', created_at: '', expira_at: '2026-11-22T15:00:00Z',
      revocado_at: null, accesos: 0, ultimo_acceso_at: null, token: 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDEF' }, { status: 201 }),
  });
  render(<Vehicles />);
  fireEvent.change(await screen.findByPlaceholderText(/Buscar por dueño/), { target: { value: '755440' } });
  await waitFor(() => expect(screen.queryByText('Placa: A000001')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Ubicación y fotos' }));

  expect(await screen.findByText('En línea')).toBeInTheDocument();
  expect(screen.getByText('40 km/h')).toBeInTheDocument();
  expect(screen.getByTitle('Ubicación de L123456')).toHaveAttribute('src', expect.stringContaining('marker=18.486500,-69.931200'));
  expect(screen.getByRole('link', { name: /Waze/ })).toHaveAttribute('href', 'https://waze.com/ul?ll=18.486500,-69.931200&navigate=yes');

  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Robo' } });
  fireEvent.change(screen.getByLabelText('Válido por'), { target: { value: '6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear enlace' }));
  const url = `${window.location.origin}/u/tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDEF`;
  expect(await screen.findByText(url)).toBeInTheDocument();
  expect(llamadas.find(l => l.metodo === 'POST')!.cuerpo).toEqual({ horas: 6, motivo: 'Robo' });
  const whatsapp = screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')!;
  expect(decodeURIComponent(whatsapp)).toContain(`placa L123456 (TOYOTA · HILUX · 2022 · BLANCO)`);
  expect(decodeURIComponent(whatsapp)).toContain(url);
});

test('enlace público: muestra vehículo, posición y fotos; caducado → aviso claro', async () => {
  simularApi({
    'GET /api/publico/ubicacion/tok-valido-1234567890abcdef': () => Response.json({
      vehiculo: { marca: 'TOYOTA', modelo: 'HILUX', año: 2022, color: 'BLANCO', placa: 'L123456', chasis: 'MR0FB8CD3N0123456', tipo: 'Carro' },
      posicion: { lat: 18.4865, lon: -69.9312, velocidad: 0, en_linea: false, ultima_posicion_at: new Date(Date.now() - 5 * 60_000).toISOString() },
      aviso: null, fotos: ['data:image/png;base64,AAAA'], expira_at: '2026-11-22T15:00:00Z', consultado_at: '2026-11-21T15:00:00Z',
    }),
    'GET /api/publico/ubicacion/tok-caducado-1234567890abc': () => Response.json({ error: 'Enlace caducado o inválido' }, { status: 404 }),
  });
  const { unmount } = render(<UbicacionCompartida token="tok-valido-1234567890abcdef" />);
  expect(await screen.findByText('L123456')).toBeInTheDocument();
  expect(screen.getByText('Sin señal ahora')).toBeInTheDocument();
  expect(screen.getByText(/Posición hace 5 min/)).toBeInTheDocument();
  expect(screen.getByText('Chasis: MR0FB8CD3N0123456')).toBeInTheDocument();
  expect(within(screen.getByRole('button', { name: 'Ampliar foto 1' })).getByRole('img')).toBeInTheDocument();
  unmount();

  render(<UbicacionCompartida token="tok-caducado-1234567890abc" />);
  expect(await screen.findByRole('heading', { name: 'Enlace no disponible' })).toBeInTheDocument();
});

test('tarjetas de Vehículos, GPS y Simcards muestran el estado en WhatsGPS', async () => {
  const hace5h = new Date(Date.now() - 5 * 3_600_000).toISOString();
  const hace10d = new Date(Date.now() - 10 * 86_400_000).toISOString();
  simularApi({
    'GET /api/gps/estados': () => Response.json({ consultado_at: '', estados: {
      '863829070755440': { en_linea: true, ultima_senal_at: hace5h },
      '863829070755441': { en_linea: false, ultima_senal_at: hace5h },
      '863829070755442': { en_linea: false, ultima_senal_at: hace10d },
    } }),
    'GET /api/vehiculos': () => Response.json([vehiculo]),
    'GET /api/gps': () => Response.json([
      { id: 11, imei: '863829070755440', modelo: null, estado: 'Instalado', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
      { id: 12, imei: '863829070755441', modelo: null, estado: 'Instalado', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
      { id: 13, imei: '863829070755442', modelo: null, estado: 'Instalado', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
      { id: 14, imei: '863829070755449', modelo: null, estado: 'Disponible', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
    ]),
    'GET /api/simcards': () => Response.json([
      { id: 5, numero: '8091802704', fecha_compra: null, fecha_vencimiento: null, estado: 'Asignada', created_at: '', gps: { id: 12, imei: '863829070755441' } },
    ]),
  });
  const { unmount } = render(<Vehicles />);
  expect(await screen.findByText('En línea')).toHaveClass('status-green');
  unmount();

  const gps = render(<Gps />);
  expect(await screen.findByText('Sin señal · hace 5 h')).toHaveClass('status-yellow');
  expect(screen.getByText('Sin señal · hace 10 días')).toHaveClass('status-red');
  expect(screen.getByText('Plataforma anterior · sin estado', { selector: 'span' })).toHaveClass('status-gray');
  gps.unmount();

  render(<Simcards />);
  expect(await screen.findByText('GPS: Sin señal · hace 5 h')).toBeInTheDocument();
});
