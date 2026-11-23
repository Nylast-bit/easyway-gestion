import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { crearClienteWhatsGps, ErrorPlataforma } from './whatsgps/cliente';

// Prueba de solo lectura contra la cuenta real de WhatsGPS: inicia sesión y consulta algunos IMEI.
// No imprime credenciales, tokens ni coordenadas; los IMEI se muestran recortados.
// Uso: npm run whatsgps:verificar -- [IMEI ...]   (sin IMEI toma hasta 5 GPS instalados de la base de datos)
try { loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url))); }
catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('No se pudo cargar .env'); }

const entorno = process.env;
const faltan = ['WHATSGPS_USUARIO', 'WHATSGPS_CLAVE', 'WHATSGPS_APP_ID', 'WHATSGPS_APP_KEY', 'WHATSGPS_APP_VERSION', 'WHATSGPS_CLIENT_TYPE'].filter(v => !entorno[v]?.trim());
if (faltan.length) {
  console.error(`Faltan en el .env: ${faltan.join(', ')} (revisa que no haya líneas repetidas)`);
  process.exit(1);
}
const url = entorno.WHATSGPS_URL?.trim() || 'https://www.whatsgps.com/web/api';

const recortar = (imei: string) => `…${imei.slice(-4)}`;
const paso = (texto: string, ok: boolean) => { console.log(`${ok ? '✔' : '✘'} ${texto}`); if (!ok) process.exitCode = 1; };
const hace = (iso: string | null) => {
  if (!iso) return 'nunca';
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return minutos < 60 ? `hace ${minutos} min` : minutos < 2880 ? `hace ${Math.round(minutos / 60)} h` : `hace ${Math.round(minutos / 1440)} días`;
};

async function imeisDeLaBase(): Promise<string[]> {
  if (!process.env.DATABASE_URL) return [];
  const { crearBaseDatos } = await import('./db/cliente');
  const { gps } = await import('./db/esquema');
  const { eq } = await import('drizzle-orm');
  const { bd, cerrar } = crearBaseDatos(process.env.DATABASE_URL, { max: 1 });
  try { return (await bd.select({ imei: gps.imei }).from(gps).where(eq(gps.estado, 'Instalado')).limit(5)).map(f => f.imei); }
  finally { await cerrar(); }
}

const imeis = process.argv.slice(2).filter(a => /^\d{15}$/.test(a));
if (!imeis.length) imeis.push(...await imeisDeLaBase());
if (!imeis.length) {
  console.error('Indica al menos un IMEI: npm run whatsgps:verificar -- 863829070755440');
  process.exit(1);
}

const cliente = crearClienteWhatsGps({
  url, usuario: entorno.WHATSGPS_USUARIO!.trim(), clave: entorno.WHATSGPS_CLAVE!,
  appId: entorno.WHATSGPS_APP_ID!.trim(), appKey: entorno.WHATSGPS_APP_KEY!.trim(),
  appVersion: entorno.WHATSGPS_APP_VERSION!.trim(), clientType: entorno.WHATSGPS_CLIENT_TYPE!.trim(),
});
console.log(`WhatsGPS: ${new URL(url).host} · ${imeis.length} IMEI a consultar`);
let primero: { carId: string; imei: string } | null = null;
for (const imei of imeis) {
  try {
    const equipo = await cliente.equipo(imei);
    if (!equipo) { paso(`${recortar(imei)}: no está en la cuenta`, true); continue; }
    primero ??= { carId: equipo.car_id, imei };
    paso(`${recortar(imei)}: ${equipo.en_linea ? 'en línea' : 'fuera de línea'} · último reporte ${hace(equipo.ultima_senal_at)} · `
      + `posición ${equipo.lat !== null ? 'sí' : 'no'} · vence plataforma ${equipo.vencimiento_plataforma ?? '—'} · usuario ${equipo.vencimiento_usuario ?? '—'}`, true);
  } catch (error) {
    paso(`${recortar(imei)}: ${error instanceof ErrorPlataforma ? error.message : (error as Error).message}`, false);
    if (error instanceof ErrorPlataforma && /iniciar sesión|aplicación|token recién/.test(error.message)) break;
  }
}
if (!primero && !process.exitCode) {
  paso('Ningún IMEI consultado está en la cuenta: no se pudo probar el estado ni el historial', false);
}
