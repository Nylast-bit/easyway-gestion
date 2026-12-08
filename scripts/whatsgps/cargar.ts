// Carga en la app los equipos de WhatsGPS que faltan. Por defecto SIMULA (no escribe nada); con --aplicar escribe
// todo en una sola transacción y guarda lo creado en backups/whatsgps/ para poder revertirlo.
//
//   npx tsx scripts/whatsgps/cargar.ts --csv-subcuentas        → backups/whatsgps/subcuentas-por-completar.xlsx (y .csv)
//   npx tsx scripts/whatsgps/cargar.ts --principal [--aplicar] → cuenta principal: clientes por nombre + inventario
//   npx tsx scripts/whatsgps/cargar.ts --desde-csv <archivo .xlsx o .csv> [--aplicar] → filas con la columna «cliente» llena
//
// Instalaciones con el técnico «Por verificar» (fecha = activación en WhatsGPS, sin costo). Vencimiento del GPS =
// «User Expiration Time» de WhatsGPS. Las SIM nuevas quedan sin fecha de vencimiento (no se conoce).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { and, eq, ilike, isNull } from 'drizzle-orm';
import { normalizarClaveNombre, normalizarSim } from '@easyway/shared';
import { crearBaseDatos } from '../../apps/api/src/db/cliente';
import { clientes, gps, instalaciones, simcardAsignaciones, simcards, tecnicos, tiposServicio, vehiculos } from '../../apps/api/src/db/esquema';
import { asignarGpsAVehiculo, asignarSimcardAGps, type Transaccion } from '../../apps/api/src/negocio/asignaciones';
import { registrarAuditoria } from '../../apps/api/src/negocio/auditoria';
import { clasificar, equiposWhatsGps, type EquipoWhatsGps } from './cruce';

try { loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch { /* entorno ya cargado */ }
const CARPETA = fileURLToPath(new URL('../../backups/whatsgps/', import.meta.url));
const HOY = new Date().toISOString().slice(0, 10);
const NOTA = `Importado de WhatsGPS el ${HOY}; técnico por verificar.`;

/** Una fila a cargar (de la cuenta principal o del CSV completado). */
export interface Fila {
  origen: string; imei: string; cliente: string | null; telefono: string | null; documento: string | null;
  vehiculo: string | null; tipo_vehiculo: 'Carro' | 'Motor' | 'Camión' | 'Otro'; placa: string | null; chasis: string | null;
  sim: string | null; modelo: string | null; vence: string | null; activacion: string | null; estado: 'Instalado' | 'Disponible' | 'Dañado';
}

const MOTOS = /\b(bajaj|haojue|xpress|tauro|nitro|loncin|hero|voge|platina|boxer|cg\b|suzuki gn|yamaha|motor|moto)\b/i;
const quitarEmojis = (t: string) => t.replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\u{FE0F}/gu, ' ');

/** "Anthony Steven Torres  bajaj 100 ⚫102A-743937" → nombre "Anthony Steven Torres" y vehículo "bajaj 100". */
export function separarNombre(original: string): { nombre: string; vehiculo: string | null } {
  const limpio = quitarEmojis(original).replace(/\b[A-Z]?\d{2,}[A-Z]?-\d{4,}\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const corte = limpio.search(MOTOS);
  const nombre = (corte > 0 ? limpio.slice(0, corte) : limpio).replace(/[\s.,-]+$/, '').trim();
  const vehiculo = corte > 0 ? limpio.slice(corte).replace(/\b\d{6,}\b/g, '').replace(/\s+/g, ' ').trim() || null : null;
  return { nombre, vehiculo };
}

/** La "placa" de WhatsGPS puede ser placa, chasis (17), un código del equipo (S102A-947407) o una descripción. */
export function separarPlaca(valor: string | null, imei: string): { placa: string | null; chasis: string | null; descripcion: string | null } {
  const v = (valor ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!v || v.endsWith(imei.slice(-6)) || /^[A-Z0-9]{1,6}-\d{4,}$/.test(v)) return { placa: null, chasis: null, descripcion: null };
  if (/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return { placa: null, chasis: v, descripcion: null };
  if (/^[A-Z]{1,2}\d{5,6}$/.test(v)) return { placa: v, chasis: null, descripcion: null };
  return { placa: null, chasis: null, descripcion: (valor ?? '').trim() };
}

const modeloDe = (q: EquipoWhatsGps) => (q.nombre ?? q.placa ?? '').match(/^([A-Z]{1,4}\d{1,3}[A-Z]?)\s*-/i)?.[1]?.toUpperCase() ?? null;
const instante = (t: string | null) => (t ? new Date(`${t.replace(' ', 'T')}Z`) : null);

function filaPrincipal(q: EquipoWhatsGps, ent: string): Fila | null {
  const clase = clasificar(q, ent);
  const base = { origen: `whatsgps:${clase}`, imei: q.imei, telefono: null, documento: null, sim: q.sim, modelo: modeloDe(q), vence: q.vencimientoUsuario, activacion: q.activo };
  if (clase === 'inventario' || clase === 'quemado') {
    return { ...base, cliente: null, vehiculo: null, tipo_vehiculo: 'Otro', placa: null, chasis: null, sim: clase === 'quemado' ? null : q.sim, estado: clase === 'quemado' ? 'Dañado' : 'Disponible' };
  }
  if (clase !== 'cliente') return null;
  const { nombre, vehiculo } = separarNombre(q.nombre ?? '');
  const p = separarPlaca(q.placa, q.imei);
  const moto = q.modelo === '65' || MOTOS.test(q.nombre ?? '') || /^(MD2|ME4|LC6)/.test(p.chasis ?? '');
  return { ...base, cliente: nombre, vehiculo: vehiculo ?? p.descripcion, tipo_vehiculo: moto ? 'Motor' : 'Carro', placa: p.placa, chasis: p.chasis, estado: 'Instalado' };
}

// ── CSV ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const COLUMNAS = ['imei', 'subcuenta', 'cliente', 'telefono_cliente', 'cedula_rnc', 'vehiculo', 'tipo_vehiculo', 'placa', 'chasis', 'sim', 'vence', 'activacion'] as const;
// Números largos (IMEI, SIM, ICCID) como ="…": así Excel no los pasa a notación científica ni les borra dígitos.
const comoTexto = (v: string | null) => (v && /^[\d-]{9,}$/.test(v) ? `="${v}"` : v);
const celda = (v: string | null) => (v && /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v ?? '');

function leerCsv(texto: string): Record<string, string>[] {
  const filas: string[][] = []; let fila: string[] = []; let actual = ''; let comillas = false;
  const t = texto.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g)?.length ?? 0) >= (t.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) { if (c === '"' && t[i + 1] === '"') { actual += '"'; i++; } else if (c === '"') comillas = false; else actual += c; }
    else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(actual); actual = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; fila.push(actual); filas.push(fila); fila = []; actual = ''; }
    else actual += c;
  }
  if (actual || fila.length) { fila.push(actual); filas.push(fila); }
  const [cabecera, ...resto] = filas.filter(f => f.some(x => x.trim()));
  const valor = (v: string) => v.trim().replace(/^="(.*)"$/, '$1').trim();
  return resto.map(f => Object.fromEntries(cabecera.map((c, i) => [c.trim().toLowerCase(), valor(f[i] ?? '')])));
}

/** Primera hoja del Excel completado, con las claves de COLUMNAS (por título o por nombre de columna). */
async function leerExcel(ruta: string): Promise<Record<string, string>[]> {
  const { default: ExcelJS } = await import('exceljs');
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  const hoja = libro.worksheets[0];
  const porTitulo: Record<string, string> = {
    'imei': 'imei', 'subcuenta whatsgps': 'subcuenta', 'cliente (llenar)': 'cliente', 'cliente': 'cliente', 'teléfono cliente': 'telefono_cliente',
    'cédula / rnc': 'cedula_rnc', 'vehículo (nombre en whatsgps)': 'vehiculo', 'tipo vehículo': 'tipo_vehiculo', 'placa': 'placa', 'chasis': 'chasis',
    'sim': 'sim', 'vence (usuario)': 'vence', 'activación': 'activacion',
  };
  const claves: string[] = [];
  hoja.getRow(1).eachCell((c, i) => { const t = c.text.trim().toLowerCase(); claves[i] = porTitulo[t] ?? t; });
  const filas: Record<string, string>[] = [];
  hoja.eachRow((fila, n) => {
    if (n === 1) return;
    const registro: Record<string, string> = {};
    fila.eachCell({ includeEmpty: true }, (c, i) => { if (claves[i]) registro[claves[i]] = c.text.trim(); });
    filas.push(registro);
  });
  return filas;
}

// ── Carga ───────────────────────────────────────────────────────────────────────────────────────────────────────
interface Resultado { creados: Record<string, number[]>; avisos: string[] }

async function cargar(tx: Transaccion, filas: Fila[], r: Resultado) {
  const anotar = (tabla: string, id: number) => (r.creados[tabla] ??= []).push(id);
  const [tipoInstalacion] = await tx.select({ id: tiposServicio.id }).from(tiposServicio).where(ilike(tiposServicio.nombre, 'instalación'));
  let [tecnico] = await tx.select({ id: tecnicos.id }).from(tecnicos).where(ilike(tecnicos.nombre, 'por verificar'));
  if (!tecnico && filas.some(f => f.estado === 'Instalado')) {
    [tecnico] = await tx.insert(tecnicos).values({ nombre: 'Por verificar' }).returning({ id: tecnicos.id });
    anotar('tecnicos', tecnico.id);
  }
  const clientesPorClave = new Map<string, number>();
  for (const c of await tx.select({ id: clientes.id, nombre: clientes.nombre }).from(clientes)) clientesPorClave.set(normalizarClaveNombre(c.nombre), c.id);

  for (const f of filas) {
    if ((await tx.select({ id: gps.id }).from(gps).where(eq(gps.imei, f.imei))).length) { r.avisos.push(`${f.imei}: ya existe en la app, se omite`); continue; }
    const ahora = instante(f.activacion) ?? new Date();
    const [equipo] = await tx.insert(gps).values({ imei: f.imei, modelo: f.modelo, estado: f.estado === 'Dañado' ? 'Dañado' : 'Disponible' }).returning({ id: gps.id });
    anotar('gps', equipo.id);
    await registrarAuditoria(tx, null, 'importar_whatsgps', 'gps', equipo.id, { origen: f.origen });

    // SIM: se reutiliza si existe y está libre; si la tiene otro GPS, se deja sin SIM y se avisa.
    const sim = f.sim ? normalizarSim(f.sim).valor : null;
    if (f.sim && !sim) r.avisos.push(`${f.imei}: SIM «${f.sim}» inválida, se omite`);
    if (sim && f.estado !== 'Dañado') {
      let [existente] = await tx.select({ id: simcards.id, estado: simcards.estado }).from(simcards).where(eq(simcards.numero, sim));
      if (!existente) {
        [existente] = await tx.insert(simcards).values({ numero: sim }).returning({ id: simcards.id, estado: simcards.estado });
        anotar('simcards', existente.id);
      }
      if (existente.estado === 'Disponible') {
        await asignarSimcardAGps(tx, equipo.id, existente.id, ahora);
        anotar('simcard_asignaciones', equipo.id);
        // Vencimiento de la SIM desconocido: no se inventa (la asignación pone 1 año si estaba vacío).
        if (r.creados.simcards?.includes(existente.id)) await tx.update(simcards).set({ fecha_vencimiento: null }).where(eq(simcards.id, existente.id));
      } else r.avisos.push(`${f.imei}: la SIM ${sim} ya está ${existente.estado} en la app; el GPS queda sin SIM`);
    }

    if (f.estado === 'Instalado' && f.cliente) {
      const clave = normalizarClaveNombre(f.cliente);
      let clienteId = clientesPorClave.get(clave);
      if (!clienteId) {
        [{ id: clienteId }] = await tx.insert(clientes).values({ nombre: f.cliente, telefono: f.telefono, documento: f.documento, notas: NOTA }).returning({ id: clientes.id });
        clientesPorClave.set(clave, clienteId);
        anotar('clientes', clienteId);
      } else if (!r.creados.clientes?.includes(clienteId)) r.avisos.push(`${f.imei}: se usó el cliente que ya existía «${f.cliente}»`);
      if (f.placa && (await tx.select({ id: vehiculos.id }).from(vehiculos).where(eq(vehiculos.placa, f.placa))).length) {
        r.avisos.push(`${f.imei}: la placa ${f.placa} ya existe en otro vehículo; se crea sin placa`);
        f.placa = null;
      }
      const [marca, ...resto] = (f.vehiculo ?? '').toUpperCase().split(/\s+/).filter(Boolean);
      const [vehiculo] = await tx.insert(vehiculos).values({
        cliente_id: clienteId, tipo: f.tipo_vehiculo, placa: f.placa, chasis: f.chasis, marca: marca ?? null, modelo: resto.join(' ') || null,
      }).returning({ id: vehiculos.id });
      anotar('vehiculos', vehiculo.id);
      await asignarGpsAVehiculo(tx, vehiculo.id, equipo.id, ahora);
      const [inst] = await tx.insert(instalaciones).values({
        vehiculo_id: vehiculo.id, gps_id: equipo.id, tecnico_id: tecnico.id, tipo_servicio_id: tipoInstalacion.id, fecha_instalacion: ahora,
        estado: 'Completado', aprobacion: 'Aprobada', notas: NOTA,
        simcard_id: (await tx.select({ id: simcardAsignaciones.simcard_id }).from(simcardAsignaciones)
          .where(and(eq(simcardAsignaciones.gps_id, equipo.id), isNull(simcardAsignaciones.fecha_fin))))[0]?.id ?? null,
      }).returning({ id: instalaciones.id });
      anotar('instalaciones', inst.id);
    }
    // Vencimiento del GPS: el de WhatsGPS ("User Expiration Time").
    if (f.vence) await tx.update(gps).set({ fecha_vencimiento: f.vence }).where(eq(gps.id, equipo.id));
  }
}

// Solo como comando (importarlo desde otro script no ejecuta nada).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const aplicar = args.includes('--aplicar');
  mkdirSync(CARPETA, { recursive: true });

  if (args.includes('--csv-subcuentas')) {
    const { equipos, entPrincipal } = await equiposWhatsGps();
    const { bd, cerrar } = crearBaseDatos(process.env.DATABASE_URL!, { max: 1 });
    const enApp = new Set((await bd.select({ imei: gps.imei }).from(gps)).map(g => g.imei));
    await cerrar();
    const filas = equipos.filter(q => !enApp.has(q.imei) && clasificar(q, entPrincipal) === 'subcuenta').sort((a, b) => a.entId.localeCompare(b.entId));
    const datos = filas.map(q => {
      const p = separarPlaca(q.placa, q.imei);
      const moto = q.modelo === '65' && MOTOS.test(q.nombre ?? '');
      const tipo = moto ? 'Motor' : /cami[oó]n|isuzu|hino|freightliner|mack|volvo|internacional|sinotruck|volteo/i.test(q.nombre ?? '') ? 'Camión' : 'Carro';
      return { imei: q.imei, subcuenta: q.entId, cliente: '', telefono_cliente: '', cedula_rnc: '', vehiculo: q.nombre ?? '', tipo_vehiculo: tipo,
        placa: p.placa ?? '', chasis: p.chasis ?? '', sim: q.sim ?? '', vence: q.vencimientoUsuario ?? '', activacion: q.activo ?? '' };
    });
    // CSV (por si se prefiere) y Excel: en el Excel el IMEI y la SIM van como texto y en la primera columna.
    const lineas = [COLUMNAS.join(';'), ...datos.map(d => COLUMNAS.map(c => celda(c === 'imei' || c === 'sim' ? comoTexto(d[c]) : d[c])).join(';'))];
    writeFileSync(`${CARPETA}subcuentas-por-completar.csv`, '﻿' + lineas.join('\r\n') + '\r\n', 'utf8');
    const { default: ExcelJS } = await import('exceljs');
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Por completar', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
    const titulos: Record<string, string> = {
      imei: 'IMEI', subcuenta: 'Subcuenta WhatsGPS', cliente: 'Cliente (llenar)', telefono_cliente: 'Teléfono cliente', cedula_rnc: 'Cédula / RNC',
      vehiculo: 'Vehículo (nombre en WhatsGPS)', tipo_vehiculo: 'Tipo vehículo', placa: 'Placa', chasis: 'Chasis', sim: 'SIM', vence: 'Vence (usuario)', activacion: 'Activación',
    };
    const anchos: Record<string, number> = { imei: 18, subcuenta: 22, cliente: 32, telefono_cliente: 16, cedula_rnc: 15, vehiculo: 40, tipo_vehiculo: 12, placa: 11, chasis: 20, sim: 18, vence: 13, activacion: 20 };
    hoja.columns = COLUMNAS.map(c => ({ header: titulos[c], key: c, width: anchos[c], style: { numFmt: '@' } }));
    for (const d of datos) hoja.addRow(d);
    hoja.getRow(1).font = { bold: true };
    hoja.getColumn('cliente').eachCell((celdaCliente, fila) => { if (fila > 1) celdaCliente.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } }; });
    hoja.autoFilter = { from: 'A1', to: 'L1' };
    // Resumen por subcuenta: ayuda a reconocer al cliente por sus vehículos.
    const resumen = libro.addWorksheet('Por subcuenta', { views: [{ state: 'frozen', ySplit: 1 }] });
    resumen.columns = [
      { header: 'Subcuenta WhatsGPS', key: 'subcuenta', width: 22, style: { numFmt: '@' } }, { header: 'Equipos', key: 'n', width: 9 },
      { header: 'IMEI', key: 'imeis', width: 60, style: { numFmt: '@' } }, { header: 'Vehículos', key: 'vehiculos', width: 80 },
    ];
    for (const sub of [...new Set(datos.map(d => d.subcuenta))]) {
      const suyas = datos.filter(d => d.subcuenta === sub);
      resumen.addRow({ subcuenta: sub, n: suyas.length, imeis: suyas.map(d => d.imei).join(', '), vehiculos: suyas.map(d => d.vehiculo).join(' · ') });
    }
    resumen.getRow(1).font = { bold: true };
    const archivo = `${CARPETA}subcuentas-por-completar.xlsx`;
    await libro.xlsx.writeFile(archivo);
    console.log(`${filas.length} equipos de ${new Set(filas.map(q => q.entId)).size} subcuentas → ${archivo} (y .csv)`);
  } else if (args.includes('--principal') || args.includes('--desde-csv')) {
    let filas: Fila[];
    if (args.includes('--principal')) {
      const { equipos, entPrincipal } = await equiposWhatsGps();
      filas = equipos.map(q => filaPrincipal(q, entPrincipal)).filter((f): f is Fila => f !== null);
    } else {
      const ruta = args[args.indexOf('--desde-csv') + 1];
      filas = (ruta.toLowerCase().endsWith('.xlsx') ? await leerExcel(ruta) : leerCsv(readFileSync(ruta, 'utf8'))).filter(c => c.cliente && /^\d{15}$/.test(c.imei)).map(c => ({
        origen: `csv:${c.subcuenta}`, imei: c.imei, cliente: c.cliente, telefono: c.telefono_cliente || null, documento: c.cedula_rnc || null,
        vehiculo: c.vehiculo || null, tipo_vehiculo: (['Carro', 'Motor', 'Camión', 'Otro'].includes(c.tipo_vehiculo) ? c.tipo_vehiculo : 'Carro') as Fila['tipo_vehiculo'],
        placa: c.placa?.toUpperCase().replace(/[\s-]/g, '') || null, chasis: c.chasis?.toUpperCase() || null, sim: c.sim || null, modelo: null,
        vence: /^\d{4}-\d{2}-\d{2}$/.test(c.vence) ? c.vence : null, activacion: c.activacion || null, estado: 'Instalado' as const,
      }));
    }
    const { bd, cerrar } = crearBaseDatos(process.env.DATABASE_URL!, { max: 1 });
    const enApp = new Set((await bd.select({ imei: gps.imei }).from(gps)).map(g => g.imei));
    filas = filas.filter(f => !enApp.has(f.imei));
    const r: Resultado = { creados: {}, avisos: [] };
    class Simulacion extends Error {}
    try {
      await bd.transaction(async tx => {
        await cargar(tx, filas, r);
        if (!aplicar) throw new Simulacion();
      });
    } catch (error) { if (!(error instanceof Simulacion)) throw error; }
    finally { await cerrar(); }
    const resumen = Object.fromEntries(Object.entries(r.creados).map(([k, v]) => [k, v.length]));
    console.log(`${aplicar ? 'APLICADO' : 'SIMULACIÓN (no se guardó nada)'}: ${filas.length} equipos →`, resumen);
    console.log(`Por estado: ${['Instalado', 'Disponible', 'Dañado'].map(e => `${e} ${filas.filter(f => f.estado === e).length}`).join(', ')}`);
    for (const a of r.avisos) console.log(`  aviso: ${a}`);
    if (args.includes('--ver')) for (const f of filas.filter(x => x.cliente)) console.log(`  ${f.cliente} | ${f.vehiculo ?? '-'} | ${f.tipo_vehiculo} | placa ${f.placa ?? '-'} | chasis ${f.chasis ?? '-'} | SIM ${f.sim ?? '-'} | vence ${f.vence ?? '-'}`);
    if (aplicar) {
      const archivo = `${CARPETA}carga-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      writeFileSync(archivo, JSON.stringify({ fecha: new Date().toISOString(), creados: r.creados, avisos: r.avisos }, null, 2));
      console.log(`Registro de lo creado: ${archivo}`);
    }
  } else {
    console.log('Uso: --csv-subcuentas | --principal [--aplicar] [--ver] | --desde-csv <archivo> [--aplicar]');
  }
}
