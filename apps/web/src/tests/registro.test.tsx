import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import TrabajoCampo from '../pantallas/TrabajoCampo';
import FotosPendientes from '../components/FotosPendientes';
import { puntasFlecha } from '../lib/editorFoto';
import { respuestaPorDefecto } from './preparacion';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

const tipos = [
  { id: 1, nombre: 'Instalación', activo: true }, { id: 3, nombre: 'Mantenimiento', activo: true },
  { id: 4, nombre: 'Cambio de equipo', activo: true }, { id: 5, nombre: 'Cambio de SIM', activo: true },
];

test('registrar: al elegir un vehículo registrado se ponen su IMEI y SIM, y solo se cambian según el tipo de servicio', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/tipos-servicio?activos=1') return Response.json(tipos);
    if (url === '/api/campo/trabajos') return Response.json([]);
    if (url === '/api/campo/costos') return Response.json({ tecnico_id: 2, tecnico_nombre: 'Pedro', trabajos: 0, total: 0, pagado: 0, pendiente: 0 });
    if (url.startsWith('/api/campo/clientes?q=')) return Response.json([{ id: 50, nombre: 'Flota del Este' }]);
    if (url === '/api/campo/vehiculos?cliente_id=50') return Response.json([
      { id: 7, descripcion: 'TOYOTA HILUX (L123456)', placa: 'L123456', tipo: 'Carro', imei: '863829070000001', sim: '8095551001' },
      { id: 8, descripcion: 'HONDA CR-V (S/P)', placa: null, tipo: 'Carro', imei: null, sim: null },
    ]);
    return respuestaPorDefecto(url);
  }));
  render(<TrabajoCampo />);
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo trabajo/ }));
  await waitFor(() => expect(screen.getByLabelText('Tipo de servicio *')).toHaveValue('1'));
  fireEvent.change(screen.getByLabelText('Cliente *'), { target: { value: 'Flota' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Flota del Este' }));
  fireEvent.change(await screen.findByRole('combobox', { name: 'Vehículo *' }), { target: { value: '7' } });

  // Instalación: IMEI y SIM del vehículo, bloqueados y sin botón de cámara.
  const imei = () => screen.getByLabelText(/^IMEI/) as HTMLInputElement;
  const sim = () => screen.getByLabelText(/^SIM/) as HTMLInputElement;
  await waitFor(() => expect(imei()).toHaveValue('863829070000001'));
  expect(sim()).toHaveValue('8095551001');
  expect(imei()).toHaveAttribute('readonly');
  expect(sim()).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', { name: 'Escanear IMEI con la cámara' })).not.toBeInTheDocument();
  expect(screen.getByText(/Es el GPS de este vehículo. Para cambiarlo elige: Mantenimiento, Cambio de equipo/)).toBeInTheDocument();

  // Cambio de SIM: solo la SIM.
  fireEvent.change(screen.getByLabelText('Tipo de servicio *'), { target: { value: '5' } });
  await waitFor(() => expect(sim()).not.toHaveAttribute('readonly'));
  expect(imei()).toHaveAttribute('readonly');
  fireEvent.change(sim(), { target: { value: '8095559999' } });

  // Cambio de equipo: solo el IMEI; la SIM vuelve a la del vehículo.
  fireEvent.change(screen.getByLabelText('Tipo de servicio *'), { target: { value: '4' } });
  await waitFor(() => expect(imei()).not.toHaveAttribute('readonly'));
  expect(sim()).toHaveAttribute('readonly');
  expect(sim()).toHaveValue('8095551001');
  expect(screen.getByRole('button', { name: 'Escanear IMEI con la cámara' })).toBeInTheDocument();

  // Vehículo sin GPS: campos libres y vacíos.
  fireEvent.change(screen.getByLabelText('Tipo de servicio *'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Vehículo *'), { target: { value: '8' } });
  await waitFor(() => expect(imei()).toHaveValue(''));
  expect(imei()).not.toHaveAttribute('readonly');
  expect(sim()).not.toHaveAttribute('readonly');
});

test('editor de fotos: cada foto por enviar tiene «Editar» que abre el editor con herramientas y colores', async () => {
  const foto = new File([new Uint8Array([1, 2, 3])], 'tablero.jpg', { type: 'image/jpeg' });
  render(<FotosPendientes archivos={[foto]} onCambio={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Editar foto 1' }));
  const editor = await screen.findByRole('dialog', { name: 'Editar foto' });
  expect(editor).toBeInTheDocument();
  for (const nombre of ['Lápiz', 'Flecha', 'Círculo', 'Cuadrado']) expect(screen.getByRole('radio', { name: nombre })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Flecha' }));
  expect(screen.getByRole('radio', { name: 'Flecha' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('radio', { name: 'Amarillo' }));
  expect(screen.getByRole('radio', { name: 'Amarillo' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar edición' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar foto' })).not.toBeInTheDocument());
});

test('editor de fotos: la punta de la flecha queda simétrica detrás del extremo', () => {
  const [a, b] = puntasFlecha([0, 0], [100, 0], 4);
  expect(a[0]).toBeLessThan(100);
  expect(b[0]).toBeCloseTo(a[0]);
  expect(a[1]).toBeCloseTo(-b[1]);
});
