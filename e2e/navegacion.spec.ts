import { expect, test } from '@playwright/test';
import { iniciarSesionSimulada, prepararAislamiento, usuarioPrueba } from './sesion';

test('navega las siete rutas con datos de la API y recarga sin consultar producción', async ({ page, context }) => {
  const errores: string[] = [];
  page.on('pageerror', error => errores.push(error.message));
  await prepararAislamiento(page);
  await iniciarSesionSimulada(context, page);
  await page.goto('/');
  await expect(page.getByText('Ana Admin')).toBeVisible();
  await expect(page.locator('.stat-card').filter({ hasText: 'Simcards en Inventario' })).toContainText('4');
  for (const [ruta, titulo] of [
    ['/', 'Dashboard'], ['/clients', 'Clientes'], ['/technicians', 'Técnicos'],
    ['/vehicles', 'Vehículos'], ['/gps', 'GPS'], ['/simcards', 'Simcards'], ['/installations', 'Instalaciones'],
  ]) {
    await page.getByRole('link', { name: titulo, exact: true }).click();
    await expect(page).toHaveURL(ruta);
    await expect(page.getByRole('heading', { name: titulo, exact: true })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Instalaciones', exact: true })).toBeVisible();
  expect(errores).toEqual([]);
});

test('un técnico entra a su inicio y no accede a pantallas de administración', async ({ page, context }) => {
  await prepararAislamiento(page);
  await iniciarSesionSimulada(context, page);
  await page.route('**/api/auth/sesion', route => route.fulfill({ json: { usuario: { ...usuarioPrueba, nombre: 'Pedro Técnico', rol: 'tecnico', tecnico_id: 2 } } }));
  await page.route('**/api/campo/panel', route => route.fulfill({ json: { instalaciones: 12, pendientes_aprobacion: 0, gps_asignados: 11, pagado: 7200, pendiente_pago: 600, instalaciones_mes: 2 } }));
  await page.goto('/clients');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('Instalaciones totales')).toBeVisible();
  await expect(page.locator('.sidebar a')).toHaveCount(3);
  await page.getByRole('link', { name: 'Registrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trabajo de campo' })).toBeVisible();
  await page.getByRole('link', { name: 'Instalaciones', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mis instalaciones' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Agregar/ })).toHaveCount(0);
});
