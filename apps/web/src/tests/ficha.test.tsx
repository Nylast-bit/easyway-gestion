import { render, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fechaEnRD, sumarMeses } from '@easyway/shared';
import MainLayout from '../layouts/MainLayout';
import Clients from '../pantallas/Clients';
import { EVENTO_APROBACIONES } from '../lib/sesion';
import { respuestaPorDefecto } from './preparacion';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

const admin = { id: 1, nombre: 'Ana', usuario: 'admin', correo: null, rol: 'admin' as const, tecnico_id: null };

test('menú: Usuarios está en Sistema y Aprobaciones lleva el número de pendientes, que se actualiza al aprobar', async () => {
  let pendientes = 3;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/auth/sesion') return Response.json({ usuario: admin });
    if (url === '/api/aprobaciones/pendientes') return Response.json({ total: pendientes });
    return respuestaPorDefecto(url);
  }));
  render(<MainLayout><h1>Contenido</h1></MainLayout>);
  const aprobaciones = await screen.findByRole('link', { name: 'Aprobaciones (3 por aprobar)' }, { timeout: 5000 });
  expect(within(aprobaciones).getByText('3')).toHaveClass('sidebar-contador');
  expect(within(screen.getByRole('group', { name: 'Sistema' })).getByRole('link', { name: 'Usuarios' })).toBeInTheDocument();

  pendientes = 0;
  window.dispatchEvent(new Event(EVENTO_APROBACIONES));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Aprobaciones' })).toBeInTheDocument(), { timeout: 5000 });
  expect(document.querySelector('.sidebar-contador')).toBeNull();
});

test('ficha del cliente: se abre por enlace con sus vehículos, GPS, SIM y vencimientos', async () => {
  const hoy = fechaEnRD();
  window.history.replaceState(null, '', '/clients?cliente=3');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/clientes') return Response.json([
      { id: 3, nombre: 'Transporte Caribe', telefono: '8095550101', correo: null, tipo: 'Empresa', documento: '101-12345-6', notas: null, created_at: '' },
    ]);
    if (url === '/api/clientes/3/ficha') return Response.json({
      cliente: { id: 3, nombre: 'Transporte Caribe', telefono: '8095550101', correo: null, tipo: 'Empresa', documento: '101-12345-6', notas: 'Paga por transferencia', created_at: '' },
      vehiculos: [
        { id: 7, marca: 'TOYOTA', modelo: 'HILUX', año: 2022, placa: 'L123456', color: 'BLANCO', tipo: 'Carro', imagenes: 2,
          gps: { id: 11, imei: '863829070755440', modelo: 'FMB920', estado: 'Instalado', fecha_vencimiento: sumarMeses(hoy, -1) },
          simcard: { id: 5, numero: '8091802704', estado: 'Asignada', fecha_vencimiento: `${hoy.slice(0, 7)}-28` },
          ultimo_trabajo: { fecha: '2026-10-18T16:30:00Z', tipo: 'Instalación', tecnico_nombre: 'Pedro' } },
        { id: 8, marca: 'HONDA', modelo: 'CR-V', año: null, placa: null, color: null, tipo: 'Carro', imagenes: 0, gps: null, simcard: null, ultimo_trabajo: null },
      ],
    });
    return respuestaPorDefecto(url);
  }));
  render(<Clients />);
  const ficha = await screen.findByRole('dialog', { name: 'Ficha de Transporte Caribe' });
  expect(await within(ficha).findByRole('link', { name: /TOYOTA HILUX \(L123456\)/ })).toHaveAttribute('href', '/vehicles?vehiculo=7');
  expect(within(ficha).getByText('863829070755440 · FMB920')).toBeInTheDocument();
  expect(within(ficha).getByText('8091802704')).toBeInTheDocument();
  expect(within(ficha).getByText('Sin GPS')).toBeInTheDocument();
  expect(within(ficha).getByText(/Último trabajo: Instalación/)).toBeInTheDocument();
  const resumen = within(ficha).getByLabelText('Resumen del cliente');
  expect(within(resumen).getByText('Vencidos').previousSibling).toHaveTextContent('1');
  expect(within(resumen).getByText('Vencen este mes').previousSibling).toHaveTextContent('1');
  window.history.replaceState(null, '', '/');
});
