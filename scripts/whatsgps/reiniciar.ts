// Reinicio con WhatsGPS como fuente de verdad: la app queda solo con los GPS que hoy están en la plataforma,
// cada uno con su cliente y vehículo, sin duplicados. Todo en UNA transacción; sin --aplicar solo simula.
//
//   REINICIO_URL=postgres://… npx tsx scripts/whatsgps/reiniciar.ts [--aplicar] [--produccion] [--informe archivo.json]
//
// Entradas: equipos de WhatsGPS (en vivo), backups/whatsgps/subcuentas-por-completar.xlsx (clientes llenados por el
// usuario) y backups/whatsgps/decisiones.json (dueños por IMEI, SIM en conflicto, clientes que son el mismo).
// Se conserva: usuarios, técnicos, tipos de servicio, auditoría y las instalaciones de `conservar_instalaciones`.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';
import ExcelJS from 'exceljs';
import { normalizarClaveNombre, normalizarSim } from '@easyway/shared';
import { equiposWhatsGps, type EquipoWhatsGps } from './cruce';
import { separarNombre, separarPlaca } from './cargar';

try { loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch { /* entorno ya cargado */ }
const args = process.argv.slice(2);
const url = process.env.REINICIO_URL;
if (!url) { console.error('Falta REINICIO_URL (la base donde aplicar el reinicio)'); process.exit(1); }
if (/supabase\.(co|com)/.test(url) && !args.includes('--produccion')) { console.error('REINICIO_URL apunta a Supabase: añade --produccion para confirmarlo'); process.exit(1); }
const aplicar = args.includes('--aplicar');
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const NOTA = 'Reinicio desde WhatsGPS (diciembre 2026).';

interface Decisiones {
  duenos_por_imei: Record<string, { cliente: string; vehiculo?: string }>;
  ignorar_imei?: string[];
  sim_va_al_imei_de_whatsgps: Record<string, { queda_en: string; pierde: string } | string>;
  clientes_iguales: string[][];
  conservar_instalaciones: number[];
  clientes_eliminar?: string[];
  imeis_eliminar?: string[];
  conservar_plataforma_anterior?: boolean;
}
const decisiones = JSON.parse(readFileSync(`${RAIZ}backups/whatsgps/decisiones.json`, 'utf8')) as Decisiones;

/** Clientes llenados por el usuario en el Excel (IMEI → datos). */
async function leerExcel() {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(`${RAIZ}backups/whatsgps/subcuentas-por-completar.xlsx`);
  const datos = new Map<string, { cliente: string; telefono: string | null; documento: string | null; vehiculo: string | null; tipo: string | null; placa: string | null; chasis: string | null }>();
  libro.worksheets[0].eachRow((r, n) => {
    if (n === 1) return;
    const t = (i: number) => r.getCell(i).text.trim() || null;
    const imei = t(1); const cliente = t(3);
    if (imei && cliente) datos.set(imei, { cliente, telefono: t(4), documento: t(5), vehiculo: t(6), tipo: t(7), placa: t(8), chasis: t(9) });
  });
  return datos;
}

/** Código de unidad dentro de un nombre ("F-2 Isuzu", "C-004 Kia", "GOLF F-38", "38 - GOLF") → "F2", "C4", "F38", "38". */
function codigos(texto: string | null): Set<string> {
  const resultado = new Set<string>();
  for (const m of (texto ?? '').toUpperCase().matchAll(/\b([A-Z]{1,2})\s*-?\s*0*(\d{1,3})\b|(?:^|\s)0*(\d{1,3})\s*-/g)) {
    resultado.add(m[3] ? m[3] : `${m[1]}${m[2]}`);
  }
  return resultado;
}

const normPlaca = (v: string | null) => (v ?? '').toUpperCase().replace(/[\s-]/g, '') || null;
const tipoDe = (q: EquipoWhatsGps, sugerido: string | null): string => {
  if (sugerido && ['Carro', 'Motor', 'Camión', 'Otro'].includes(sugerido)) return sugerido;
  const n = q.nombre ?? '';
  if (/golf/i.test(n)) return 'Otro';
  if (/cami[oó]n|isuzu|hino|freightliner|mack|volvo|internacional|sinotruck|volteo|kenworth|cat\b|rodillo|grúa|grua/i.test(n)) return 'Camión';
  if (/bajaj|haojue|xpress|tauro|loncin|hero|voge|platina|honda navi|ktm|cg x|poppy|sym\b/i.test(n) || q.modelo === '65') return 'Motor';
  return 'Carro';
};

const sql = postgres(url, { max: 1, onnotice: () => {} });
const { equipos, entPrincipal } = await equiposWhatsGps();
const excel = await leerExcel();
const informe: Record<string, unknown> = { fecha: new Date().toISOString(), aplicado: aplicar };
const avisos: string[] = [];
class Simulacion extends Error {}

try {
  await sql.begin(async tx => {
    const contar = async (tabla: string) => (await tx.unsafe(`SELECT count(*)::int n FROM ${tabla}`))[0].n as number;
    const antes: Record<string, number> = {};
    for (const t of ['clientes', 'vehiculos', 'gps', 'simcards', 'instalaciones', 'gps_asignaciones', 'simcard_asignaciones', 'vehiculo_imagenes', 'servicios']) antes[t] = await contar(t);
    informe.antes = antes;

    // ── 1. Clientes que son el mismo: se unen en el primer nombre del grupo (y los iguales por nombre normalizado).
    const clientesBd = await tx<{ id: number; nombre: string }[]>`SELECT id, nombre FROM clientes ORDER BY id`;
    const porClave = new Map<string, number[]>();
    for (const c of clientesBd) porClave.set(normalizarClaveNombre(c.nombre), [...(porClave.get(normalizarClaveNombre(c.nombre)) ?? []), c.id]);
    const canonico = new Map<string, string>(); // clave normalizada → nombre que queda
    for (const grupo of decisiones.clientes_iguales) for (const n of grupo) canonico.set(normalizarClaveNombre(n), grupo[0]);
    const fusiones: string[] = [];
    async function idCliente(nombre: string, extra: { telefono?: string | null; documento?: string | null } = {}): Promise<number> {
      const queda = canonico.get(normalizarClaveNombre(nombre)) ?? nombre;
      const clave = normalizarClaveNombre(queda);
      const existentes = porClave.get(clave);
      if (existentes?.length) return existentes[0];
      const [c] = await tx<{ id: number }[]>`INSERT INTO clientes (nombre, telefono, documento, notas) VALUES (${queda}, ${extra.telefono ?? null}, ${extra.documento ?? null}, ${NOTA}) RETURNING id`;
      porClave.set(clave, [c.id]);
      return c.id;
    }
    // Unir grupos de decisiones y duplicados exactos.
    const grupos = new Map<string, number[]>();
    for (const c of clientesBd) {
      const destino = normalizarClaveNombre(canonico.get(normalizarClaveNombre(c.nombre)) ?? c.nombre);
      grupos.set(destino, [...(grupos.get(destino) ?? []), c.id]);
    }
    for (const [clave, ids] of grupos) {
      const nombreFinal = [...canonico.entries()].find(([k]) => normalizarClaveNombre(canonico.get(k)!) === clave)?.[1];
      const [queda, ...sobran] = ids;
      if (nombreFinal) await tx`UPDATE clientes SET nombre = ${nombreFinal} WHERE id = ${queda}`;
      if (sobran.length) {
        const nombres = clientesBd.filter(c => ids.includes(c.id)).map(c => c.nombre);
        fusiones.push(`${nombreFinal ?? nombres[0]} ← ${nombres.slice(1).join(', ')}`);
        await tx`UPDATE vehiculos SET cliente_id = ${queda} WHERE cliente_id IN ${tx(sobran)}`;
        await tx`DELETE FROM clientes WHERE id IN ${tx(sobran)}`;
      }
      porClave.set(clave, [queda]);
    }
    informe.clientes_unidos = fusiones;

    // ── 2. Datos actuales de la app para los IMEI de WhatsGPS.
    const imeisW = new Set(equipos.map(q => q.imei));
    const gpsBd = await tx<{ id: number; imei: string; estado: string; vehiculo_id: number | null; cliente_id: number | null }[]>`
      SELECT g.id, g.imei, g.estado, a.vehiculo_id, v.cliente_id FROM gps g
      LEFT JOIN gps_asignaciones a ON a.gps_id = g.id AND a.fecha_fin IS NULL LEFT JOIN vehiculos v ON v.id = a.vehiculo_id`;
    const gpsPorImei = new Map(gpsBd.map(g => [g.imei, g]));
    // Último trabajo conocido de cada GPS (técnico y fecha) para la instalación inicial.
    const trabajos = await tx<{ gps_id: number; tecnico_id: number | null; fecha: Date | null }[]>`
      SELECT DISTINCT ON (gps_id) gps_id, tecnico_id, fecha_instalacion fecha FROM instalaciones WHERE gps_id IS NOT NULL AND aprobacion = 'Aprobada'
      ORDER BY gps_id, fecha_instalacion DESC NULLS LAST, id DESC`;
    const trabajoDe = new Map(trabajos.map(t => [t.gps_id, t]));

    // Subcuenta → cliente: si los equipos de una subcuenta que ya están en la app son de un solo cliente, ese es el dueño.
    const clientesPorSub = new Map<string, Set<number>>();
    for (const q of equipos) {
      if (q.entId === entPrincipal) continue;
      const g = gpsPorImei.get(q.imei);
      const nombreExcel = excel.get(q.imei)?.cliente ?? decisiones.duenos_por_imei[q.imei]?.cliente;
      const id = nombreExcel ? porClave.get(normalizarClaveNombre(canonico.get(normalizarClaveNombre(nombreExcel)) ?? nombreExcel))?.[0] : g?.cliente_id;
      if (id) clientesPorSub.set(q.entId, new Set([...(clientesPorSub.get(q.entId) ?? []), id]));
    }
    const subcuentasMixtas = [...clientesPorSub].filter(([, s]) => s.size > 1);

    // ── 3. GPS que no están en WhatsGPS. Si su cliente no tiene NINGÚN GPS en WhatsGPS es de la plataforma anterior:
    //       se conserva (cliente, vehículo, GPS y SIM). Si el cliente ya tiene GPS en WhatsGPS, era un equipo reemplazado: se va.
    //       Los clientes de `clientes_eliminar` se van siempre.
    const conservar = decisiones.conservar_instalaciones;
    const idDeNombre = (n: string) => porClave.get(normalizarClaveNombre(canonico.get(normalizarClaveNombre(n)) ?? n))?.[0];
    const eliminar = new Set((decisiones.clientes_eliminar ?? []).map(idDeNombre).filter((id): id is number => id !== undefined));
    const clientesConW = new Set<number>();
    for (const g of gpsBd) if (imeisW.has(g.imei) && g.cliente_id) clientesConW.add(g.cliente_id);
    for (const q of equipos) {
      const n = decisiones.duenos_por_imei[q.imei]?.cliente ?? excel.get(q.imei)?.cliente;
      const id = n ? idDeNombre(n) : undefined;
      if (id) clientesConW.add(id);
    }
    const anteriores = gpsBd.filter(g => !imeisW.has(g.imei) && g.cliente_id && g.vehiculo_id && decisiones.conservar_plataforma_anterior
      && !clientesConW.has(g.cliente_id) && !eliminar.has(g.cliente_id) && !(decisiones.imeis_eliminar ?? []).includes(g.imei));
    const idsAnteriores = anteriores.map(g => g.id);
    const historicos = gpsBd.filter(g => !imeisW.has(g.imei) && !idsAnteriores.includes(g.id)).map(g => g.id);
    const SIN = [-1]; // para `IN` con listas vacías

    // ── 4. SIM: una SIM va a un solo GPS. Primero las decisiones del usuario; si no, el que reporta (en línea / más reciente).
    const simDe = new Map<string, string>(); // imei → sim normalizada
    const forzadas = new Map<string, string>(); // sim → imei
    for (const [sim, v] of Object.entries(decisiones.sim_va_al_imei_de_whatsgps)) if (typeof v === 'object') forzadas.set(sim, v.queda_en);
    const porSim = new Map<string, EquipoWhatsGps[]>();
    for (const q of equipos) {
      const sim = q.sim ? normalizarSim(q.sim).valor : null;
      if (sim && !(decisiones.ignorar_imei ?? []).includes(q.imei)) porSim.set(sim, [...(porSim.get(sim) ?? []), q]);
    }
    const simsRepetidas: string[] = [];
    for (const [sim, lista] of porSim) {
      const elegido = forzadas.get(sim) ?? [...lista].sort((a, b) => Number(b.enLinea) - Number(a.enLinea) || b.ultimoReporte - a.ultimoReporte)[0].imei;
      simDe.set(elegido, sim);
      if (lista.length > 1) simsRepetidas.push(`${sim}: queda en ${elegido}; sin SIM: ${lista.filter(q => q.imei !== elegido).map(q => q.imei).join(', ')}`);
    }

    // Borrado: cobros (sin uso), importación, instalaciones (salvo las a conservar), asignaciones y GPS reemplazados.
    // Los GPS de la plataforma anterior conservan su vehículo y su SIM (si ningún GPS de WhatsGPS la usa).
    await tx`DELETE FROM pago_aplicaciones`; await tx`DELETE FROM cargos`; await tx`DELETE FROM pagos`; await tx`DELETE FROM servicios`;
    await tx`DELETE FROM importacion_registros`; await tx`DELETE FROM importaciones`;
    await tx`UPDATE vehiculo_imagenes SET instalacion_id = NULL WHERE instalacion_id IS NOT NULL AND instalacion_id NOT IN ${tx(conservar)}`;
    await tx`DELETE FROM instalaciones WHERE id NOT IN ${tx(conservar)}`;
    const simsDeWhatsGps = [...simDe.values()];
    await tx`DELETE FROM simcard_asignaciones a WHERE NOT (a.gps_id IN ${tx(idsAnteriores.length ? idsAnteriores : SIN)} AND a.fecha_fin IS NULL
      AND (SELECT numero FROM simcards s WHERE s.id = a.simcard_id) NOT IN ${tx(simsDeWhatsGps.length ? simsDeWhatsGps : ['-'])})`;
    await tx`DELETE FROM gps_asignaciones a WHERE NOT (a.gps_id IN ${tx(idsAnteriores.length ? idsAnteriores : SIN)} AND a.fecha_fin IS NULL)`;
    if (historicos.length) await tx`DELETE FROM gps WHERE id IN ${tx(historicos)}`;

    // ── 5. Cada GPS de WhatsGPS: dueño, vehículo, SIM, estado, vencimiento e instalación inicial.
    let [porVerificar] = await tx<{ id: number }[]>`SELECT id FROM tecnicos WHERE nombre ILIKE 'por verificar'`;
    porVerificar ??= (await tx<{ id: number }[]>`INSERT INTO tecnicos (nombre) VALUES ('Por verificar') RETURNING id`)[0];
    const [tipoInstalacion] = await tx<{ id: number }[]>`SELECT id FROM tipos_servicio WHERE nombre ILIKE 'instalación'`;
    const ocupados = new Set<number>(anteriores.map(g => g.vehiculo_id!)); // vehículos que ya tienen GPS en este reinicio
    const cuentas = { gps_creados: 0, vehiculos_creados: 0, vehiculos_reusados: 0, vehiculos_movidos: 0, /* GPS que cambian de dueño (va a un vehículo del nuevo) */ por_codigo: 0, sin_dueno: 0, instalados: 0, sims_creadas: 0 };
    const vehiculosDe = async (clienteId: number) => tx<{ id: number; marca: string | null; modelo: string | null; placa: string | null; chasis: string | null }[]>`
      SELECT id, marca, modelo, placa, chasis FROM vehiculos WHERE cliente_id = ${clienteId} ORDER BY id`;
    const sinDueno: string[] = [];

    for (const q of equipos) {
      let g = gpsPorImei.get(q.imei);
      const danado = /quemad|dañad|danad|averiad/i.test(q.nombre ?? '') || g?.estado === 'Dañado';
      if (!g) {
        const modelo = (q.nombre ?? q.placa ?? '').match(/^([A-Z]{1,4}\d{1,3}[A-Z]?)\s*-/i)?.[1]?.toUpperCase() ?? null;
        const [nuevo] = await tx<{ id: number }[]>`INSERT INTO gps (imei, modelo, estado) VALUES (${q.imei}, ${modelo}, 'Disponible') RETURNING id`;
        g = { id: nuevo.id, imei: q.imei, estado: 'Disponible', vehiculo_id: null, cliente_id: null };
        cuentas.gps_creados++;
      }
      await tx`UPDATE gps SET fecha_vencimiento = ${q.vencimientoUsuario}, estado = ${danado ? 'Dañado' : 'Disponible'} WHERE id = ${g.id}`;
      const inicio = q.activo ? new Date(`${q.activo.replace(' ', 'T')}Z`) : new Date();

      // SIM de WhatsGPS.
      const sim = simDe.get(q.imei);
      if (sim && !danado) {
        let [s] = await tx<{ id: number }[]>`SELECT id FROM simcards WHERE numero = ${sim}`;
        if (!s) { [s] = await tx<{ id: number }[]>`INSERT INTO simcards (numero) VALUES (${sim}) RETURNING id`; cuentas.sims_creadas++; }
        await tx`INSERT INTO simcard_asignaciones (simcard_id, gps_id, fecha_inicio) VALUES (${s.id}, ${g.id}, ${inicio})`;
        await tx`UPDATE simcards SET estado = 'Asignada' WHERE id = ${s.id}`;
      }
      if (danado) continue;

      // Dueño: decisión del usuario > Excel > subcuenta con un solo cliente conocido > el que ya tenía en la app.
      const datosExcel = excel.get(q.imei);
      const nombreDueno = decisiones.duenos_por_imei[q.imei]?.cliente ?? datosExcel?.cliente ?? null;
      let clienteId: number | null = null;
      if (nombreDueno) clienteId = await idCliente(nombreDueno, { telefono: datosExcel?.telefono, documento: datosExcel?.documento });
      else if (g.cliente_id) clienteId = g.cliente_id;
      if (!clienteId && q.entId !== entPrincipal) {
        const conocidos = clientesPorSub.get(q.entId);
        if (conocidos?.size === 1) clienteId = [...conocidos][0];
      }
      if (!clienteId && q.entId !== entPrincipal) {
        // Subcuenta sin dueño conocido: si el nombre en WhatsGPS es solo un código (R16-251673) queda sin cliente;
        // si describe un vehículo, va a un cliente temporal «Por identificar · subcuenta N» (luego se renombra).
        const soloCodigo = !q.nombre || /^[A-Z0-9]{1,6}\s*-\s*\d{4,}$/i.test(q.nombre.trim());
        if (!soloCodigo) clienteId = await idCliente(`Por identificar · subcuenta ${q.entId}`);
        cuentas.sin_dueno++;
        sinDueno.push(`${q.imei} · subcuenta ${q.entId} · ${q.nombre ?? '-'} → ${soloCodigo ? 'sin cliente' : 'Por identificar'}`);
      }
      if (!clienteId) continue; // inventario de la cuenta principal o código sin dueño: GPS sin vehículo

      // Vehículo: el que ya tenía si es del mismo cliente > uno del cliente por placa/chasis/código > nuevo.
      // Si el GPS cambia de dueño, su vehículo anterior NO se mueve (su descripción era de otro cliente).
      const p = separarPlaca(datosExcel?.placa ?? q.placa, q.imei);
      const placa = normPlaca(datosExcel?.placa ?? null) ?? p.placa;
      const chasis = (datosExcel?.chasis ?? p.chasis)?.toUpperCase() ?? null;
      let vehiculoId: number | null = null;
      if (g.vehiculo_id && !ocupados.has(g.vehiculo_id)) {
        const [v] = await tx<{ cliente_id: number }[]>`SELECT cliente_id FROM vehiculos WHERE id = ${g.vehiculo_id}`;
        if (v.cliente_id === clienteId) { vehiculoId = g.vehiculo_id; cuentas.vehiculos_reusados++; }
        else cuentas.vehiculos_movidos++;
      }
      if (!vehiculoId) {
        const candidatos = (await vehiculosDe(clienteId)).filter(v => !ocupados.has(v.id));
        const descripcion = datosExcel?.vehiculo ?? q.nombre;
        const misCodigos = codigos(descripcion);
        const coincide = candidatos.filter(v => (placa && normPlaca(v.placa) === placa) || (chasis && v.chasis === chasis));
        const porCodigo = misCodigos.size ? candidatos.filter(v => [...codigos(`${v.marca ?? ''} ${v.modelo ?? ''} ${v.placa ?? ''}`)].some(c => misCodigos.has(c))) : [];
        const elegido = coincide.length === 1 ? coincide[0] : porCodigo.length === 1 ? porCodigo[0] : null;
        if (elegido) { vehiculoId = elegido.id; cuentas.vehiculos_reusados++; if (!coincide.length) cuentas.por_codigo++; }
        else {
          const principal = q.entId === entPrincipal ? separarNombre(q.nombre ?? '') : null;
          const texto = (principal ? principal.vehiculo : descripcion) ?? '';
          const [marca, ...resto] = texto.toUpperCase().split(/\s+/).filter(Boolean);
          const placaLibre = placa && !(await tx`SELECT 1 FROM vehiculos WHERE placa = ${placa}`).length ? placa : null;
          const [v] = await tx<{ id: number }[]>`INSERT INTO vehiculos (cliente_id, marca, modelo, placa, chasis, tipo)
            VALUES (${clienteId}, ${marca ?? null}, ${resto.join(' ') || null}, ${placaLibre}, ${chasis}, ${tipoDe(q, datosExcel?.tipo ?? null)}) RETURNING id`;
          vehiculoId = v.id; cuentas.vehiculos_creados++;
        }
      }
      ocupados.add(vehiculoId);
      await tx`INSERT INTO gps_asignaciones (gps_id, vehiculo_id, fecha_inicio) VALUES (${g.id}, ${vehiculoId}, ${inicio})`;
      await tx`UPDATE gps SET estado = 'Instalado' WHERE id = ${g.id}`;
      cuentas.instalados++;

      // Instalación inicial (si no hay una conservada para este GPS): técnico y fecha del último trabajo conocido.
      if (!(await tx`SELECT 1 FROM instalaciones WHERE gps_id = ${g.id}`).length) {
        const previo = trabajoDe.get(g.id);
        const [simAsig] = await tx<{ simcard_id: number }[]>`SELECT simcard_id FROM simcard_asignaciones WHERE gps_id = ${g.id} AND fecha_fin IS NULL`;
        await tx`INSERT INTO instalaciones (vehiculo_id, gps_id, simcard_id, tecnico_id, tipo_servicio_id, fecha_instalacion, estado, aprobacion, notas)
          VALUES (${vehiculoId}, ${g.id}, ${simAsig?.simcard_id ?? null}, ${previo?.tecnico_id ?? porVerificar.id}, ${tipoInstalacion.id},
          ${previo?.fecha ?? inicio}, 'Completado', 'Aprobada', ${previo ? `${NOTA} Último trabajo conocido.` : `${NOTA} Técnico por verificar.`})`;
      }
    }

    // ── 5b. Plataforma anterior: GPS instalado con su instalación inicial y nota en el cliente.
    const NOTA_ANTERIOR = 'Cliente de la plataforma anterior: sus GPS no están en WhatsGPS, por eso no se puede validar si están en línea.';
    for (const g of anteriores) {
      await tx`UPDATE gps SET estado = 'Instalado' WHERE id = ${g.id}`;
      const previo = trabajoDe.get(g.id);
      const [simAsig] = await tx<{ simcard_id: number }[]>`SELECT simcard_id FROM simcard_asignaciones WHERE gps_id = ${g.id} AND fecha_fin IS NULL`;
      await tx`INSERT INTO instalaciones (vehiculo_id, gps_id, simcard_id, tecnico_id, tipo_servicio_id, fecha_instalacion, estado, aprobacion, notas)
        VALUES (${g.vehiculo_id}, ${g.id}, ${simAsig?.simcard_id ?? null}, ${previo?.tecnico_id ?? porVerificar.id}, ${tipoInstalacion.id},
        ${previo?.fecha ?? null}, 'Completado', 'Aprobada', ${`${NOTA} Plataforma anterior (no está en WhatsGPS).`})`;
    }
    const clientesAnteriores = [...new Set(anteriores.map(g => g.cliente_id!))];
    if (clientesAnteriores.length) {
      await tx`UPDATE clientes SET notas = trim(COALESCE(notas, '') || ' ' || ${NOTA_ANTERIOR}) WHERE id IN ${tx(clientesAnteriores)} AND COALESCE(notas, '') NOT LIKE '%plataforma anterior%'`;
    }

    // ── 6. Limpieza: vehículos sin GPS (y sus fotos y enlaces), clientes sin vehículos y SIM sin GPS.
    // Un vehículo sin GPS se quita solo si su cliente conserva otros con GPS (unidad reemplazada) o si el cliente se elimina:
    // ningún cliente desaparece por quedarse sin GPS (decisión del usuario).
    const vehiculosSinGps = (await tx<{ id: number }[]>`SELECT id FROM vehiculos v WHERE NOT EXISTS (SELECT 1 FROM gps_asignaciones a WHERE a.vehiculo_id = v.id)
      AND NOT EXISTS (SELECT 1 FROM instalaciones i WHERE i.vehiculo_id = v.id)
      AND (v.cliente_id IN ${tx(eliminar.size ? [...eliminar] : SIN)}
        OR EXISTS (SELECT 1 FROM vehiculos o JOIN gps_asignaciones a ON a.vehiculo_id = o.id WHERE o.cliente_id = v.cliente_id))`).map(v => v.id);
    let fotosQuitadas = 0;
    if (vehiculosSinGps.length) {
      fotosQuitadas = (await tx`DELETE FROM vehiculo_imagenes WHERE vehiculo_id IN ${tx(vehiculosSinGps)} RETURNING storage_path`).length;
      await tx`DELETE FROM enlaces_ubicacion WHERE vehiculo_id IN ${tx(vehiculosSinGps)}`;
      await tx`DELETE FROM vehiculos WHERE id IN ${tx(vehiculosSinGps)}`;
    }
    const clientesSinVehiculos = (await tx`DELETE FROM clientes c WHERE NOT EXISTS (SELECT 1 FROM vehiculos v WHERE v.cliente_id = c.id) RETURNING nombre`).length;
    const simsSobrantes = (await tx`DELETE FROM simcards s WHERE NOT EXISTS (SELECT 1 FROM simcard_asignaciones a WHERE a.simcard_id = s.id) RETURNING id`).length;
    await tx`INSERT INTO auditoria (accion, entidad, entidad_id, detalle) VALUES ('reinicio_whatsgps', 'sistema', NULL, ${tx.json({ cuentas, historicos: historicos.length })})`;

    const despues: Record<string, number> = {};
    for (const t of ['clientes', 'vehiculos', 'gps', 'simcards', 'instalaciones', 'gps_asignaciones', 'simcard_asignaciones', 'vehiculo_imagenes', 'servicios']) despues[t] = await contar(t);
    Object.assign(informe, {
      despues, cuentas, gps_historicos_quitados: historicos.length, vehiculos_quitados: vehiculosSinGps.length, fotos_quitadas: fotosQuitadas,
      clientes_quitados: clientesSinVehiculos, sims_quitadas: simsSobrantes,
      gps_por_estado: await tx`SELECT estado, count(*)::int n FROM gps GROUP BY estado ORDER BY 2 DESC`,
      sims_repetidas_en_whatsgps: simsRepetidas, subcuentas_con_varios_clientes: subcuentasMixtas.map(([k, s]) => `${k}: clientes ${[...s].join(', ')}`),
      gps_sin_dueno: sinDueno, avisos,
      plataforma_anterior: { gps: anteriores.length, clientes: (await tx`SELECT nombre FROM clientes WHERE id IN ${tx(clientesAnteriores.length ? clientesAnteriores : SIN)} ORDER BY nombre`).map(c => c.nombre) },
      clientes_eliminados: decisiones.clientes_eliminar ?? [],
      conservadas: await tx`SELECT i.id, ts.nombre tipo, t.nombre tecnico, c.nombre cliente FROM instalaciones i JOIN tipos_servicio ts ON ts.id=i.tipo_servicio_id
        LEFT JOIN tecnicos t ON t.id=i.tecnico_id LEFT JOIN vehiculos v ON v.id=i.vehiculo_id LEFT JOIN clientes c ON c.id=v.cliente_id WHERE i.id IN ${tx(conservar)}`,
      cruce_final: { gps_app: despues.gps, en_whatsgps: equipos.length, de_plataforma_anterior: anteriores.length, faltan: equipos.length - (await tx`SELECT count(*)::int n FROM gps WHERE imei IN ${tx([...imeisW])}`)[0].n },
    });
    if (!aplicar) throw new Simulacion();
  });
} catch (error) { if (!(error instanceof Simulacion)) throw error; }
finally { await sql.end(); }

const destino = args.includes('--informe') ? args[args.indexOf('--informe') + 1] : `${RAIZ}backups/whatsgps/reinicio-${aplicar ? 'aplicado' : 'simulado'}.json`;
writeFileSync(destino, JSON.stringify(informe, null, 2));
const { antes, despues, cuentas } = informe as { antes: object; despues: object; cuentas: object };
console.log(aplicar ? 'APLICADO' : 'SIMULACIÓN (no se guardó nada)');
console.log('Antes:', antes); console.log('Después:', despues); console.log('Detalle:', cuentas);
console.log('plataforma anterior:', (informe.plataforma_anterior as { gps: number; clientes: string[] }).gps, 'GPS de', (informe.plataforma_anterior as { clientes: string[] }).clientes.length, 'clientes');
for (const k of ['gps_historicos_quitados', 'vehiculos_quitados', 'fotos_quitadas', 'clientes_quitados', 'sims_quitadas', 'cruce_final', 'clientes_unidos']) console.log(`${k}:`, (informe as Record<string, unknown>)[k]);
console.log(`Informe completo: ${destino}`);
