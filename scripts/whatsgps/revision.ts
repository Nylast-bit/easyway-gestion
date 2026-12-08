// Excel de revisión del reinicio: compara la base real (DATABASE_URL, solo lectura) con la copia donde se ensayó
// (REINICIO_URL). Uso: REINICIO_URL=… npx tsx scripts/whatsgps/revision.ts → backups/whatsgps/revision-reinicio.xlsx
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';
import ExcelJS from 'exceljs';
import { equiposWhatsGps } from './cruce';

try { loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch { /* entorno ya cargado */ }
const real = postgres(process.env.DATABASE_URL!, { max: 1 });
const ensayo = postgres(process.env.REINICIO_URL!, { max: 1 });
const { equipos } = await equiposWhatsGps();
const vivo = new Map(equipos.map(q => [q.imei, q]));
const dias = (ms: number) => (ms ? Math.round((Date.now() - ms) / 86_400_000) : null);

const filas = await ensayo`
  SELECT c.nombre cliente, v.marca, v.modelo, v.placa, v.chasis, v.tipo, g.imei, g.estado, g.fecha_vencimiento::text vence, s.numero sim,
         t.nombre tecnico, i.fecha_instalacion::date::text instalado
  FROM gps g
  LEFT JOIN gps_asignaciones a ON a.gps_id = g.id AND a.fecha_fin IS NULL LEFT JOIN vehiculos v ON v.id = a.vehiculo_id LEFT JOIN clientes c ON c.id = v.cliente_id
  LEFT JOIN simcard_asignaciones sa ON sa.gps_id = g.id AND sa.fecha_fin IS NULL LEFT JOIN simcards s ON s.id = sa.simcard_id
  LEFT JOIN LATERAL (SELECT * FROM instalaciones i WHERE i.gps_id = g.id ORDER BY fecha_instalacion DESC NULLS LAST LIMIT 1) i ON true
  LEFT JOIN tecnicos t ON t.id = i.tecnico_id
  ORDER BY c.nombre NULLS LAST, v.marca, g.imei`;
const antes = new Map((await real`SELECT g.imei, c.nombre FROM gps g JOIN gps_asignaciones a ON a.gps_id=g.id AND a.fecha_fin IS NULL JOIN vehiculos v ON v.id=a.vehiculo_id JOIN clientes c ON c.id=v.cliente_id`).map(r => [r.imei as string, r.nombre as string]));
const clientesAntes = await real`SELECT c.nombre, count(v.id)::int vehiculos FROM clientes c LEFT JOIN vehiculos v ON v.cliente_id = c.id GROUP BY c.id ORDER BY c.nombre`;
const nombresDespues = new Set((await ensayo`SELECT nombre FROM clientes`).map(r => r.nombre as string));

const libro = new ExcelJS.Workbook();
const hoja = (nombre: string, columnas: [string, string, number][]) => {
  const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = columnas.map(([header, key, width]) => ({ header, key, width, style: { numFmt: key === 'imei' || key === 'sim' ? '@' : undefined } }));
  h.getRow(1).font = { bold: true };
  return h;
};

const r1 = hoja('Cómo queda', [['Cliente', 'cliente', 40], ['Vehículo', 'vehiculo', 36], ['Placa', 'placa', 11], ['Chasis', 'chasis', 20], ['Tipo', 'tipo', 9],
  ['IMEI', 'imei', 18], ['SIM', 'sim', 18], ['Vence GPS', 'vence', 12], ['Nombre en WhatsGPS', 'w', 36], ['WhatsGPS', 'senal', 16],
  ['Técnico', 'tecnico', 20], ['Instalado', 'instalado', 12], ['Antes en la app', 'antes', 34]]);
for (const f of filas.filter(f => f.cliente)) {
  const q = vivo.get(f.imei);
  const previo = antes.get(f.imei);
  r1.addRow({ ...f, vehiculo: [f.marca, f.modelo].filter(Boolean).join(' '), w: q?.nombre ?? '', senal: q?.enLinea ? 'en línea' : q ? `hace ${dias(q.ultimoReporte)} días` : 'plataforma anterior',
    antes: previo === f.cliente ? '' : previo ? `era de ${previo}` : 'nuevo en la app' });
}
r1.autoFilter = { from: 'A1', to: 'M1' };

const r2 = hoja('GPS sin cliente', [['IMEI', 'imei', 18], ['Estado', 'estado', 12], ['SIM', 'sim', 18], ['Vence', 'vence', 12], ['Nombre en WhatsGPS', 'w', 40], ['WhatsGPS', 'senal', 16]]);
for (const f of filas.filter(f => !f.cliente)) { const q = vivo.get(f.imei); r2.addRow({ ...f, w: q?.nombre ?? '', senal: q?.enLinea ? 'en línea' : q ? `hace ${dias(q.ultimoReporte)} días` : '' }); }

const r3 = hoja('Clientes que salen', [['Cliente', 'nombre', 44], ['Vehículos que tenía', 'vehiculos', 18], ['Motivo', 'motivo', 60]]);
for (const c of clientesAntes.filter(c => !nombresDespues.has(c.nombre as string))) {
  r3.addRow({ ...c, motivo: c.vehiculos ? 'Se unió a otro cliente, era de prueba o ya no es cliente; o todos sus GPS fueron reemplazados' : 'No tenía vehículos' });
}

const r4 = hoja('Resumen por cliente', [['Cliente', 'cliente', 44], ['Vehículos', 'n', 10]]);
const conteo = new Map<string, number>(); for (const f of filas) if (f.cliente) conteo.set(f.cliente, (conteo.get(f.cliente) ?? 0) + 1);
for (const [cliente, n] of [...conteo].sort((a, b) => b[1] - a[1])) r4.addRow({ cliente, n });

const archivo = fileURLToPath(new URL('../../backups/whatsgps/revision-reinicio.xlsx', import.meta.url));
await libro.xlsx.writeFile(archivo);
console.log(`Cómo queda: ${r1.rowCount - 1} · GPS sin cliente: ${r2.rowCount - 1} · Clientes que salen: ${r3.rowCount - 1} · Clientes: ${r4.rowCount - 1}`);
console.log(`Cambian de cliente: ${filas.filter(f => f.cliente && antes.get(f.imei) && antes.get(f.imei) !== f.cliente).length}; nuevos en la app: ${filas.filter(f => f.cliente && !antes.get(f.imei)).length}`);
console.log(archivo);
await real.end(); await ensayo.end();
