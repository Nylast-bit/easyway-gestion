// Cruce de solo lectura entre los equipos de WhatsGPS y la base de datos de la app.
// Uso: npx tsx scripts/whatsgps/cruce.ts [--detalle]
// Imprime conteos y, con --detalle, la lista de equipos de WhatsGPS que no están en la app
// (IMEI, placa, SIM, nombre del equipo y subcuenta). No imprime credenciales ni coordenadas.
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';

try { loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch { /* entorno ya cargado */ }
const e = process.env;
const base = (e.WHATSGPS_URL?.trim() || 'https://www.whatsgps.com/web/api').replace(/\/$/, '');
const cab: Record<string, string> = {
  appId: e.WHATSGPS_APP_ID ?? '', appKey: e.WHATSGPS_APP_KEY ?? '', appVersion: e.WHATSGPS_APP_VERSION ?? '',
  clientType: e.WHATSGPS_CLIENT_TYPE ?? '', Accept: 'application/json',
};

export interface EquipoWhatsGps {
  imei: string; carId: string; entId: string; placa: string | null; sim: string | null; iccid: string | null;
  nombre: string | null; modelo: string | null; vencimientoUsuario: string | null; activo: string | null;
  /** En línea ahora y último reporte (ms UTC, 0 si nunca). */
  enLinea: boolean; ultimoReporte: number;
}

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

export async function equiposWhatsGps(): Promise<{ equipos: EquipoWhatsGps[]; entPrincipal: string }> {
  const login = await fetch(`${base}/user-service/user/login`, {
    method: 'POST', headers: { ...cab, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name: e.WHATSGPS_USUARIO ?? '', password: e.WHATSGPS_CLAVE ?? '', timeZoneSecond: '-14400', lang: 'en' }),
  }).then(r => r.json()) as { ret: number; data?: { token: string; entId: number } };
  if (login.ret !== 1 || !login.data) throw new Error('No se pudo iniciar sesión en WhatsGPS');
  const r = await fetch(`${base}/device-service/structure/v2/getMonitorCars`, {
    method: 'POST', headers: { ...cab, token: login.data.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ subFlag: 1, mapType: 2 }),
  }).then(x => x.json()) as { data: { monitorCarsVoList: Record<string, unknown>[] }[] };
  const equipos = r.data.flatMap(g => g.monitorCarsVoList).map(q => ({
    imei: String(q.imei), carId: String(q.carId), entId: String(q.entId), placa: texto(q.carNO), sim: texto(q.simNO), iccid: texto(q.iccid),
    nombre: texto(q.machineName), modelo: texto(q.machineType), vencimientoUsuario: texto(q.customExpireTime)?.slice(0, 10) ?? null, activo: texto(q.activeTime),
    enLinea: (q.carStatus as { online?: number } | undefined)?.online === 1,
    ultimoReporte: Math.max(Number((q.carStatus as { heartTime?: number } | undefined)?.heartTime ?? 0), Number((q.carStatus as { pointTime?: number } | undefined)?.pointTime ?? 0)),
  }));
  return { equipos, entPrincipal: String(login.data.entId) };
}

/** Qué es cada equipo que falta: de subcuenta, cliente por nombre (cuenta principal), inventario (código) o quemado. */
export function clasificar(q: EquipoWhatsGps, entPrincipal: string): 'quemado' | 'subcuenta' | 'inventario' | 'cliente' {
  const nombre = (q.nombre ?? '').trim();
  if (/quemad|dañad|danad|averiad/i.test(nombre)) return 'quemado';
  if (q.entId !== entPrincipal) return 'subcuenta';
  // Sin nombre, igual a la "placa" o solo un código de modelo + dígitos (R16-253307, D11-993545 -funciona, 1340).
  const sinCodigo = nombre.replace(/^[A-Z]{0,4}\d{0,3}[A-Z]?\s*-?\s*\d{3,}/i, '').replace(/[-\s]*(funciona|nuevo|ok)\s*$/i, '').trim();
  if (!nombre || nombre === q.placa || !/[a-záéíóúñ]{3,}/i.test(sinCodigo)) return 'inventario';
  return 'cliente';
}

if (process.argv[1] &&fileURLToPath(import.meta.url) === process.argv[1]) {
  const { equipos, entPrincipal } = await equiposWhatsGps();
  const sql = postgres(e.DATABASE_URL!, { max: 1 });
  try {
    const enApp = await sql<{ imei: string; estado: string; vehiculo_id: number | null }[]>`
      SELECT g.imei, g.estado, a.vehiculo_id FROM gps g
      LEFT JOIN gps_asignaciones a ON a.gps_id = g.id AND a.fecha_fin IS NULL`;
    const porImei = new Map(enApp.map(f => [f.imei, f]));
    const faltan = equipos.filter(q => !porImei.has(q.imei));
    const sinVehiculo = equipos.filter(q => porImei.has(q.imei) && !porImei.get(q.imei)!.vehiculo_id);
    const placasApp = new Set((await sql<{ placa: string }[]>`SELECT placa FROM vehiculos WHERE placa IS NOT NULL`).map(f => f.placa.replace(/[\s-]/g, '').toUpperCase()));
    const simsApp = new Set((await sql<{ numero: string }[]>`SELECT numero FROM simcards`).map(f => f.numero));
    const placaConocida = faltan.filter(q => q.placa && placasApp.has(q.placa.replace(/[\s-]/g, '').toUpperCase()));
    const simConocida = faltan.filter(q => q.sim && simsApp.has(q.sim.replace(/\D/g, '').slice(-10)));
    console.log(`WhatsGPS: ${equipos.length} equipos. App: ${enApp.length} GPS.`);
    console.log(`En WhatsGPS y no en la app: ${faltan.length} (en la cuenta principal: ${faltan.filter(q => q.entId === entPrincipal).length}; en subcuentas: ${faltan.filter(q => q.entId !== entPrincipal).length}, de ${new Set(faltan.filter(q => q.entId !== entPrincipal).map(q => q.entId)).size} subcuentas)`);
    console.log(`  con placa: ${faltan.filter(q => q.placa).length}; placa que ya existe en la app: ${placaConocida.length}; con SIM: ${faltan.filter(q => q.sim).length}; SIM que ya existe en la app: ${simConocida.length}`);
    console.log(`En ambos pero sin vehículo en la app: ${sinVehiculo.length}`);
    console.log(`En la app y no en WhatsGPS: ${enApp.filter(f => !equipos.some(q => q.imei === f.imei)).length}`);
    const clases: Record<string, number> = {};
    for (const q of faltan) { const k = clasificar(q, entPrincipal); clases[k] = (clases[k] ?? 0) + 1; }
    console.log('Clasificación de los que faltan:', clases);
    for (const k of Object.keys(clases)) console.log(`  ej. ${k}: ${faltan.filter(q => clasificar(q, entPrincipal) === k).slice(0, 6).map(q => q.nombre ?? '-').join(' / ')}`);
    if (process.argv.includes('--detalle')) {
      console.log('\nsubcuenta | IMEI | placa | SIM | nombre del equipo | modelo | vence (usuario)');
      for (const q of faltan.sort((a, b) => a.entId.localeCompare(b.entId))) {
        console.log([q.entId === entPrincipal ? 'PRINCIPAL' : q.entId, q.imei, q.placa ?? '-', q.sim ?? '-', q.nombre ?? '-', q.modelo ?? '-', q.vencimientoUsuario ?? '-'].join(' | '));
      }
    }
  } finally { await sql.end(); }
}
