import { expect, test } from 'vitest';
import { validarConfiguracion, validarConfiguracionServidor } from './configuracion';

test('acepta PostgreSQL y omite variables ajenas al backend', () => {
  const DATABASE_URL = 'postgres://usuario:clave@localhost:5432/prueba';
  expect(validarConfiguracion({ DATABASE_URL, OTRA: 'valor' })).toEqual({ DATABASE_URL });
});
test.each([undefined, '', 'https://example.com'])('rechaza configuración inválida sin revelar credenciales: %s', DATABASE_URL => {
  expect(() => validarConfiguracion({ DATABASE_URL })).toThrow('DATABASE_URL ausente o inválida');
});

test('servidor: sin Resend en desarrollo usa correo simulado; en producción lo exige', () => {
  const DATABASE_URL = 'postgres://usuario:clave@localhost:5432/prueba';
  expect(validarConfiguracionServidor({ DATABASE_URL })).toMatchObject({ puerto: 3001, produccion: false, resend: null });
  expect(() => validarConfiguracionServidor({ DATABASE_URL, NODE_ENV: 'production' })).toThrow('RESEND_API_KEY');
  expect(() => validarConfiguracionServidor({ DATABASE_URL, RESEND_API_KEY: 're_x' })).toThrow('juntas');
  const correo = { RESEND_API_KEY: 're_x', CORREO_REMITENTE: 'Easyway <no-reply@ejemplo.do>' };
  expect(() => validarConfiguracionServidor({ DATABASE_URL, NODE_ENV: 'production', ...correo })).toThrow('SUPABASE_URL');
  const storage = { SUPABASE_URL: 'https://proyecto.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_prueba_0123456789' };
  const completa = validarConfiguracionServidor({ DATABASE_URL, NODE_ENV: 'production', API_PUERTO: '4000', ...correo, ...storage });
  expect(completa).toMatchObject({
    puerto: 4000, produccion: true, resend: { remitente: 'Easyway <no-reply@ejemplo.do>' },
    storage: { url: 'https://proyecto.supabase.co', bucket: 'vehicles' },
  });
});

test('servidor: puerto y host de Render (PORT, API_HOST) sin perder los valores locales', () => {
  const DATABASE_URL = 'postgres://usuario:clave@localhost:5432/prueba';
  expect(validarConfiguracionServidor({ DATABASE_URL })).toMatchObject({ puerto: 3001, host: '127.0.0.1' });
  expect(validarConfiguracionServidor({ DATABASE_URL, PORT: '10000', API_HOST: '0.0.0.0' })).toMatchObject({ puerto: 10000, host: '0.0.0.0' });
  expect(validarConfiguracionServidor({ DATABASE_URL, PORT: '10000', API_PUERTO: '3001' }).puerto).toBe(3001);
  expect(() => validarConfiguracionServidor({ DATABASE_URL, API_HOST: 'ejemplo.com' })).toThrow('API_HOST');
});

test('servidor: Storage opcional en desarrollo, completo y con clave secreta', () => {
  const DATABASE_URL = 'postgres://usuario:clave@localhost:5432/prueba';
  expect(validarConfiguracionServidor({ DATABASE_URL }).storage).toBeNull();
  expect(() => validarConfiguracionServidor({ DATABASE_URL, SUPABASE_URL: 'https://proyecto.supabase.co' })).toThrow('juntas');
  expect(() => validarConfiguracionServidor({ DATABASE_URL, SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SECRET_KEY: 'sb_publishable_0123456789abcdef' }))
    .toThrow('clave secreta');
});

test('servidor: WhatsGPS opcional, con usuario, clave y constantes del portal, solo por https', () => {
  const DATABASE_URL = 'postgres://usuario:clave@localhost:5432/prueba';
  const app = { WHATSGPS_APP_ID: 'id-app', WHATSGPS_APP_KEY: 'llave-app', WHATSGPS_APP_VERSION: '1.0.0', WHATSGPS_CLIENT_TYPE: '20' };
  expect(validarConfiguracionServidor({ DATABASE_URL }).whatsgps).toBeNull();
  expect(() => validarConfiguracionServidor({ DATABASE_URL, WHATSGPS_USUARIO: 'easyway' })).toThrow('WHATSGPS_USUARIO y WHATSGPS_CLAVE');
  expect(() => validarConfiguracionServidor({ DATABASE_URL, WHATSGPS_USUARIO: 'u', WHATSGPS_CLAVE: 'c' }))
    .toThrow('faltan: WHATSGPS_APP_ID, WHATSGPS_APP_KEY, WHATSGPS_APP_VERSION, WHATSGPS_CLIENT_TYPE');
  expect(() => validarConfiguracionServidor({ DATABASE_URL, WHATSGPS_USUARIO: 'u', WHATSGPS_CLAVE: 'c', ...app, WHATSGPS_URL: 'http://www.whatsgps.com' }))
    .toThrow('WHATSGPS_URL');
  const completa = validarConfiguracionServidor({ DATABASE_URL, WHATSGPS_USUARIO: 'easyway', WHATSGPS_CLAVE: 'secreta', ...app });
  expect(completa.whatsgps).toEqual({
    url: 'https://www.whatsgps.com/web/api', usuario: 'easyway', clave: 'secreta', appId: 'id-app', appKey: 'llave-app', appVersion: '1.0.0', clientType: '20',
  });
  // Los errores nombran variables, nunca valores.
  try { validarConfiguracionServidor({ DATABASE_URL, WHATSGPS_USUARIO: 'easyway', WHATSGPS_CLAVE: 'secreta', ...app, WHATSGPS_URL: 'ftp://x' }); }
  catch (error) { expect((error as Error).message).not.toMatch(/secreta|llave-app/); }
});
