import { Hono } from 'hono';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { esquemaGps, estadosGps, type EstadoGps, type GpsFila, type HistorialGps } from '@easyway/shared';
import type { BaseDatos } from '../db/cliente';
import { clientes, gps, instalaciones, simcardAsignaciones, simcards, tecnicos, tiposServicio, vehiculos } from '../db/esquema';
import type { Entorno } from '../auth/middleware';
import { leerId } from '../http/erroresBd';
import { ErrorHttp, leerJson } from '../http/validacion';
import { asignarSimcardAGps, cerrarAsignacionVehiculoDeGps } from './asignaciones';
import { periodosEnVehiculos, vehiculosActuales } from './equipos';

export function crearRutasGps(bd: BaseDatos, reloj: () => Date) {
  async function listar(filtro?: { id?: number; estado?: EstadoGps }): Promise<GpsFila[]> {
    const condicion = filtro?.id ? eq(gps.id, filtro.id) : filtro?.estado ? eq(gps.estado, filtro.estado) : undefined;
    const filas = await bd.select().from(gps).where(condicion).orderBy(desc(gps.created_at));
    if (!filas.length) return [];
    const ids = filas.map(f => f.id);
    const [sims, vehs] = await Promise.all([
      bd.select({ gps_id: simcardAsignaciones.gps_id, id: simcards.id, numero: simcards.numero }).from(simcardAsignaciones)
        .innerJoin(simcards, eq(simcards.id, simcardAsignaciones.simcard_id))
        .where(and(inArray(simcardAsignaciones.gps_id, ids), isNull(simcardAsignaciones.fecha_fin))),
      vehiculosActuales(bd, ids),
    ]);
    const simDe = new Map(sims.map(s => [s.gps_id, s]));
    return filas.map(fila => {
      const sim = simDe.get(fila.id);
      return {
        ...fila, created_at: fila.created_at.toISOString(),
        simcard: sim ? { id: sim.id, numero: sim.numero } : null,
        vehiculo: vehs.get(fila.id) ?? null,
      };
    });
  }

  async function uno(id: number) {
    const [fila] = await listar({ id });
    if (!fila) throw new ErrorHttp(404, 'GPS no encontrado');
    return fila;
  }

  return new Hono<Entorno>()
    .get('/', async c => {
      const estado = c.req.query('estado');
      if (estado && !(estadosGps as readonly string[]).includes(estado)) throw new ErrorHttp(400, 'Estado de GPS inválido');
      return c.json(await listar(estado ? { estado: estado as EstadoGps } : undefined));
    })
    // Desglose para la ventana de historial: vehículos y clientes que lo tuvieron, SIM y trabajos registrados.
    .get('/:id/historial', async c => {
      const id = leerId(c);
      await uno(id);
      const [periodos, sims, trabajos] = await Promise.all([
        periodosEnVehiculos(bd, [id]),
        bd.select({ fecha_inicio: simcardAsignaciones.fecha_inicio, fecha_fin: simcardAsignaciones.fecha_fin, id: simcards.id, numero: simcards.numero })
          .from(simcardAsignaciones).innerJoin(simcards, eq(simcards.id, simcardAsignaciones.simcard_id))
          .where(eq(simcardAsignaciones.gps_id, id)).orderBy(desc(simcardAsignaciones.fecha_inicio)),
        bd.select({
          id: instalaciones.id, fecha: instalaciones.fecha_instalacion, tipo: tiposServicio.nombre, estado: instalaciones.estado,
          tecnico_nombre: tecnicos.nombre, cliente_nombre: clientes.nombre,
        }).from(instalaciones)
          .innerJoin(tiposServicio, eq(tiposServicio.id, instalaciones.tipo_servicio_id))
          .leftJoin(tecnicos, eq(tecnicos.id, instalaciones.tecnico_id))
          .leftJoin(vehiculos, eq(vehiculos.id, instalaciones.vehiculo_id))
          .leftJoin(clientes, eq(clientes.id, vehiculos.cliente_id))
          .where(and(eq(instalaciones.gps_id, id), eq(instalaciones.aprobacion, 'Aprobada')))
          .orderBy(sql`${instalaciones.fecha_instalacion} DESC NULLS LAST`, desc(instalaciones.id)),
      ]);
      const historial: HistorialGps = {
        vehiculos: periodos.map(({ gps_id: _, ...p }) => p),
        simcards: sims.map(s => ({ fecha_inicio: s.fecha_inicio.toISOString(), fecha_fin: s.fecha_fin?.toISOString() ?? null, simcard: { id: s.id, numero: s.numero } })),
        instalaciones: trabajos.map(t => ({ ...t, fecha: t.fecha?.toISOString() ?? null })),
      };
      return c.json(historial);
    })
    .get('/:id', async c => c.json(await uno(leerId(c))))
    .post('/', async c => {
      const { simcard_id, ...datos } = await leerJson(c, esquemaGps);
      const id = await bd.transaction(async tx => {
        const [fila] = await tx.insert(gps).values(datos).returning({ id: gps.id });
        if (simcard_id) await asignarSimcardAGps(tx, fila.id, simcard_id, reloj());
        return fila.id;
      });
      return c.json(await uno(id), 201);
    })
    .put('/:id', async c => {
      const id = leerId(c);
      const { simcard_id, ...datos } = await leerJson(c, esquemaGps);
      await bd.transaction(async tx => {
        const ahora = reloj();
        const [fila] = await tx.update(gps).set(datos).where(eq(gps.id, id)).returning({ id: gps.id });
        if (!fila) throw new ErrorHttp(404, 'GPS no encontrado');
        // Un GPS que deja de estar "Instalado" se retira del vehículo (conserva el historial).
        if (datos.estado !== 'Instalado') await cerrarAsignacionVehiculoDeGps(tx, id, ahora);
        if (simcard_id !== undefined) await asignarSimcardAGps(tx, id, simcard_id, ahora);
      });
      return c.json(await uno(id));
    })
    .delete('/:id', async c => {
      const [fila] = await bd.delete(gps).where(eq(gps.id, leerId(c))).returning({ id: gps.id });
      if (!fila) throw new ErrorHttp(404, 'GPS no encontrado');
      return c.body(null, 204);
    });
}
