import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { imeiDeCodigo, imeiValido } from '../lib/escaner';
import { rangoDe, consultaDe, filtroInicial } from '../lib/filtrosInstalaciones';
import InicioTecnico from '../pantallas/InicioTecnico';
import CampoImei from '../components/CampoImei';
import { ContextoSesion } from '../lib/sesion';

// La lectura de la foto (createImageBitmap/ZXing) no existe en jsdom: se simula con el texto de una etiqueta real.
vi.mock('../lib/lectorCodigos', async original => ({ ...(await original<typeof import('../lib/lectorCodigos')>()), leerFoto: vi.fn(async () => [']C1354778346616371']) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

const tecnico = { id: 5, nombre: 'Pedro Técnico', usuario: 'pedro', correo: null, rol: 'tecnico' as const, tecnico_id: 2 };

test('escáner: extrae el IMEI de 15 dígitos del texto del código de barras', () => {
  // Etiqueta R16 de la foto de ejemplo.
  expect(imeiValido('354778346665717')).toBe(true);
  expect(imeiDeCodigo('354778346665717')).toBe('354778346665717');
  expect(imeiDeCodigo('IMEI:354778346665717')).toBe('354778346665717');
  // Si hay varios números de 15 dígitos, gana el que tiene el dígito de control correcto.
  expect(imeiDeCodigo('SN 123456789012345 IMEI 354778346665717')).toBe('354778346665717');
  // El lector antepone el identificador de simbología "]C1" (Code 128 con FNC1): se descarta.
  expect(imeiDeCodigo(']C1354778346657342')).toBe('354778346657342');
  expect(imeiDeCodigo('<<]C1354778346657342>>')).toBe('354778346657342');
  expect(imeiDeCodigo(']C1354778346665717')).toBe('354778346665717');
  expect(imeiDeCodigo('R16 Ver:E')).toBeNull();
  expect(imeiDeCodigo('3547783466657171')).toBeNull();
});

test('filtros: día específico, mes puntual y cliente viajan a la API como rango y cliente_id', () => {
  expect(rangoDe({ ...filtroInicial, periodo: 'dia', dia: '2026-11-15' })).toEqual({ desde: '2026-11-15', hasta: '2026-11-15' });
  expect(rangoDe({ ...filtroInicial, periodo: 'mes_puntual', mes: '2026-02' })).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
  expect(rangoDe({ ...filtroInicial, periodo: 'hoy' }, '2026-12-01')).toEqual({ desde: '2026-12-01', hasta: '2026-12-01' });
  expect(consultaDe({ ...filtroInicial, periodo: 'mes_puntual', mes: '2024-02', cliente_id: '7' })).toBe('desde=2024-02-01&hasta=2024-02-29&cliente_id=7');
});

test('inicio del técnico: muestra instalaciones, GPS asignados y dinero pagado', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/campo/panel'
    ? Response.json({ instalaciones: 42, pendientes_aprobacion: 2, gps_asignados: 40, pagado: 25200, pendiente_pago: 1800, instalaciones_mes: 6 })
    : Response.json({}, { status: 404 }))));
  render(<ContextoSesion.Provider value={tecnico}><InicioTecnico /></ContextoSesion.Provider>);
  expect(await screen.findByText('42')).toBeInTheDocument();
  expect(screen.getByText('Instalaciones totales')).toBeInTheDocument();
  expect(screen.getByText('40')).toBeInTheDocument();
  expect(screen.getByText(/25,200/)).toBeInTheDocument();
  expect(screen.getByText(/1,800.*pendiente de pago/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /2 trabajos esperando aprobación/ })).toHaveAttribute('href', '/field');
});

test('campo IMEI: el botón de cámara abre el escáner y sin cámara permite escribir a mano', async () => {
  const cambio = vi.fn();
  render(<CampoImei id="imei" value="" onChange={cambio} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '35 47a' } });
  expect(cambio).toHaveBeenCalledWith('35 47');
  fireEvent.click(screen.getByRole('button', { name: 'Escanear IMEI con la cámara' }));
  // jsdom no tiene cámara: el escáner avisa y ofrece escribir a mano.
  expect(await screen.findByText(/No se pudo abrir la cámara aquí/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Escribir a mano' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Escanear IMEI' })).not.toBeInTheDocument());
});

test('escáner: «Subir foto» lee el código de una imagen de la galería y rellena el IMEI', async () => {
  const cambio = vi.fn();
  render(<CampoImei id="imei" value="" onChange={cambio} />);
  fireEvent.click(screen.getByRole('button', { name: 'Escanear IMEI con la cámara' }));
  expect(await screen.findByRole('button', { name: /Subir foto/ })).toBeInTheDocument();
  const galeria = screen.getByTestId('galeria-escaner');
  expect(galeria).not.toHaveAttribute('capture');
  fireEvent.change(galeria, { target: { files: [new File([new Uint8Array([1])], 'etiqueta.jpg', { type: 'image/jpeg' })] } });
  await waitFor(() => expect(cambio).toHaveBeenCalledWith('354778346616371'));
});
