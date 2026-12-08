import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fechaEnRD, sumarMeses } from '@easyway/shared';
import Simcards from '../pantallas/Simcards';
import Vehicles from '../pantallas/Vehicles';
import GaleriaFotos from '../components/GaleriaFotos';
import { cumpleVencimiento } from '../lib/filtrosEquipos';
import { respuestaPorDefecto } from './preparacion';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

function simularApi(rutas: Record<string, () => Response | Promise<Response>>) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(url); return rutas[url]?.() ?? respuestaPorDefecto(url); }));
  return urls;
}

const hoy = fechaEnRD();
const esteMes = `${hoy.slice(0, 7)}-28`;
const proximoMes = sumarMeses(`${hoy.slice(0, 7)}-01`, 1).slice(0, 7) + '-10';
const vencida = sumarMeses(hoy, -2);
const cliente = { id: 7, marca: 'TOYOTA', modelo: 'HILUX', placa: 'L123456', cliente_id: 3, cliente_nombre: 'Transporte Caribe', cliente_telefono: '809-555-0101' };
const sim = (id: number, numero: string, fecha: string | null, imei: string | null, vehiculo: typeof cliente | null = null) => ({
  id, numero, fecha_compra: null, fecha_vencimiento: fecha, estado: imei ? 'Asignada' : 'Disponible', created_at: '',
  gps: imei ? { id: id + 100, imei } : null, vehiculo,
});

test('vencimiento: vencidos, este mes, próximo mes, un mes concreto y sin fecha', () => {
  expect(cumpleVencimiento('2026-10-31', 'vencidos', '', '2026-11-01')).toBe(true);
  expect(cumpleVencimiento('2026-11-30', 'este_mes', '', '2026-11-01')).toBe(true);
  expect(cumpleVencimiento('2026-12-15', 'proximo_mes', '', '2026-11-20')).toBe(true);
  expect(cumpleVencimiento('2027-03-01', 'mes', '2027-03', '2026-11-20')).toBe(true);
  expect(cumpleVencimiento('2027-04-01', 'mes', '2027-03', '2026-11-20')).toBe(false);
  expect(cumpleVencimiento(null, 'sin_fecha', '', '2026-11-20')).toBe(true);
  expect(cumpleVencimiento(null, 'vencidos', '', '2026-11-20')).toBe(false);
});

test('simcards: filtros con contador, atajos de vencimiento, vehículo y cliente, e historial con el desglose', async () => {
  simularApi({
    '/api/gps/estados': () => Response.json({ consultado_at: '', estados: { '863829070755440': { en_linea: true, ultima_senal_at: null } } }),
    '/api/simcards': () => Response.json([
      sim(1, '8091110001', vencida, null),
      sim(2, '8091110002', esteMes, '863829070755440', cliente),
      sim(3, '8091110003', esteMes, '863829070755441'),
      sim(4, '8091110004', proximoMes, null),
    ]),
    '/api/simcards/2/historial': () => Response.json([{
      fecha_inicio: '2026-01-15T12:00:00Z', fecha_fin: null, gps: { id: 102, imei: '863829070755440', modelo: 'FMB920' },
      vehiculos: [{ fecha_inicio: '2026-02-01T12:00:00Z', fecha_fin: null, vehiculo: cliente }],
    }]),
  });
  render(<Simcards />);
  expect(await screen.findByText('4 simcards')).toBeInTheDocument();
  const atajos = screen.getByLabelText('Vencimientos');
  expect(within(atajos).getByRole('button', { name: /Vencidos/ })).toHaveTextContent('1');
  expect(within(atajos).getByRole('button', { name: /Vencen este mes/ })).toHaveTextContent('2');

  // Presupuesto del mes: lo que vence este mes.
  fireEvent.click(within(atajos).getByRole('button', { name: /Vencen este mes/ }));
  expect(screen.getByText('2 de 4 simcards')).toBeInTheDocument();
  expect(screen.queryByText('8091110001')).not.toBeInTheDocument();

  // Solo las que están en WhatsGPS: de esas dos, una.
  await waitFor(() => expect(screen.getByLabelText('WhatsGPS')).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText('WhatsGPS'), { target: { value: 'en_whatsgps' } });
  expect(screen.getByText('1 de 4 simcards')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /TOYOTA HILUX \(L123456\)/ })).toHaveAttribute('href', '/vehicles?vehiculo=7');
  expect(screen.getByText(/Transporte Caribe · 809-555-0101/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Ver historial' }));
  const ventana = await screen.findByRole('dialog', { name: 'Historial de 8091110002' });
  expect(await within(ventana).findByRole('link', { name: '863829070755440' })).toHaveAttribute('href', '/gps?imei=863829070755440');
  expect(within(ventana).getByText('Lo tiene ahora')).toBeInTheDocument();
  expect(within(ventana).getByText(/Transporte Caribe/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  expect(screen.getByText('4 simcards')).toBeInTheDocument();
});

test('vehículos: la lista no descarga fotos y ?vehiculo=ID abre ese vehículo', async () => {
  window.history.replaceState(null, '', '/vehicles?vehiculo=7');
  const urls = simularApi({
    '/api/vehiculos': () => Response.json([
      { id: 7, cliente_id: 3, cliente_nombre: 'Transporte Caribe', marca: 'TOYOTA', modelo: 'HILUX', año: 2022, placa: 'L123456', chasis: null, color: null, tipo: 'Carro', gps: null, imagenes: 3, miniatura: null, created_at: '' },
      { id: 8, cliente_id: 4, cliente_nombre: 'Otra Empresa', marca: 'HONDA', modelo: 'CR-V', año: null, placa: null, chasis: null, color: null, tipo: 'Carro', gps: null, imagenes: 0, miniatura: null, created_at: '' },
    ]),
    '/api/fotos?vehiculo_id=7': () => Response.json([]),
  });
  render(<Vehicles />);
  expect(await screen.findByRole('dialog', { name: /Ubicación y fotos · L123456/ })).toBeInTheDocument();
  expect(screen.getByText('Mostrando solo el vehículo del enlace.')).toBeInTheDocument();
  expect(screen.queryByText('Dueño: Otra Empresa')).not.toBeInTheDocument();
  // Solo se piden las fotos del vehículo abierto.
  await waitFor(() => expect(urls).toContain('/api/fotos?vehiculo_id=7'));
  expect(urls.filter(u => u.startsWith('/api/fotos'))).toEqual(['/api/fotos?vehiculo_id=7']);
  window.history.replaceState(null, '', '/');
});

test('galería: no dice 0/5 mientras carga y no cuenta las fotos de trabajos de campo', async () => {
  let responder: (r: Response) => void = () => {};
  simularApi({ '/api/fotos?vehiculo_id=7': () => new Promise<Response>(r => { responder = r; }) });
  render(<GaleriaFotos vehiculoId={7} />);
  expect(await screen.findByText('Fotos del vehículo — cargando…')).toBeInTheDocument();
  responder(Response.json([
    { id: 1, url: 'data:,', created_at: '', propia: true, autor: null, trabajo_id: null },
    { id: 2, url: 'data:,', created_at: '', propia: false, autor: 'Pedro', trabajo_id: 21 },
  ]));
  expect(await screen.findByText('Fotos del vehículo — 1/5')).toBeInTheDocument();
  expect(screen.getByText('1 foto viene de trabajos de campo y no cuentan en el límite de 5.')).toBeInTheDocument();
});

test('enlaces: ?imei=… en GPS muestra solo ese equipo y las etiquetas llevan a GPS y Simcards', async () => {
  const { default: Gps } = await import('../pantallas/Gps');
  window.history.replaceState(null, '', '/gps?imei=863829070755440');
  simularApi({
    '/api/gps': () => Response.json([
      { id: 11, imei: '863829070755440', modelo: null, estado: 'Instalado', created_at: '', fecha_vencimiento: null, simcard: { id: 5, numero: '8091802704' }, vehiculo: null },
      { id: 12, imei: '863829070755441', modelo: null, estado: 'Disponible', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
    ]),
  });
  render(<Gps />);
  expect(await screen.findByText('1 de 2 GPS')).toBeInTheDocument();
  expect(screen.getByText(/Mostrando el GPS 863829070755440/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'SIM: 8091802704' })).toHaveAttribute('href', '/simcards?sim=8091802704');
  fireEvent.click(screen.getByRole('button', { name: 'Ver todos los GPS' }));
  expect(screen.getByText('2 GPS')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('copiar: cada IMEI y cada teléfono tiene su propio botón que copia solo ese valor', async () => {
  const { default: BotonCopiar } = await import('../components/BotonCopiar');
  const escribir = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: escribir }, configurable: true });
  render(<><BotonCopiar valor="354778346587671" que="IMEI" /><BotonCopiar valor="8094914465" que="teléfono" /></>);
  fireEvent.click(screen.getByRole('button', { name: 'Copiar IMEI 354778346587671' }));
  await waitFor(() => expect(escribir).toHaveBeenCalledWith('354778346587671'));
  fireEvent.click(screen.getByRole('button', { name: 'Copiar teléfono 8094914465' }));
  await waitFor(() => expect(escribir).toHaveBeenLastCalledWith('8094914465'));
  expect(escribir).toHaveBeenCalledTimes(2);
});
