import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Cliente, FichaCliente } from '@easyway/shared';
import type { BaseDatos } from '../db/cliente';
import {
  clientes, gps, gpsAsignaciones, instalaciones, simcardAsignaciones, simcards, tecnicos, tiposServicio, vehiculoImagenes, vehiculos,
} from '../db/esquema';
import type { Entorno } from '../auth/middleware';
import { leerId } from '../http/erroresBd';
import { ErrorHttp } from '../http/validacion';

// Ficha del cliente: todo lo suyo en un solo lugar (vehículos, el GPS y la SIM de cada uno y su último trabajo).
export function crearRutasFichaCliente(bd: BaseDatos) {
  return new Hono<Entorno>().get('/:id/ficha', async c => {
    const id = leerId(c);
    const [fila] = await bd.select().from(clientes).where(eq(clientes.id, id));
    if (!fila) throw new ErrorHttp(404, 'Cliente no encontrado');
    const cliente: Cliente = { ...fila, created_at: fila.created_at.toISOString() };

    const lista = await bd.select().from(vehiculos).where(eq(vehiculos.cliente_id, id)).orderBy(asc(vehiculos.placa), asc(vehiculos.id));
    if (!lista.length) return c.json({ cliente, vehiculos: [] } satisfies FichaCliente);
    const ids = lista.map(v => v.id);

    const [equipos, fotos, trabajos] = await Promise.all([
      bd.select({
        vehiculo_id: gpsAsignaciones.vehiculo_id, id: gps.id, imei: gps.imei, modelo: gps.modelo, estado: gps.estado, fecha_vencimiento: gps.fecha_vencimiento,
      }).from(gpsAsignaciones).innerJoin(gps, eq(gps.id, gpsAsignaciones.gps_id))
        .where(and(inArray(gpsAsignaciones.vehiculo_id, ids), isNull(gpsAsignaciones.fecha_fin))),
      bd.select({ vehiculo_id: vehiculoImagenes.vehiculo_id, total: sql<number>`count(*)`.mapWith(Number) }).from(vehiculoImagenes)
        .where(inArray(vehiculoImagenes.vehiculo_id, ids)).groupBy(vehiculoImagenes.vehiculo_id),
      // Último trabajo aprobado de cada vehículo.
      bd.selectDistinctOn([instalaciones.vehiculo_id], {
        vehiculo_id: instalaciones.vehiculo_id, fecha: instalaciones.fecha_instalacion, tipo: tiposServicio.nombre, tecnico_nombre: tecnicos.nombre,
      }).from(instalaciones)
        .innerJoin(tiposServicio, eq(tiposServicio.id, instalaciones.tipo_servicio_id))
        .leftJoin(tecnicos, eq(tecnicos.id, instalaciones.tecnico_id))
        .where(and(inArray(instalaciones.vehiculo_id, ids), eq(instalaciones.aprobacion, 'Aprobada')))
        .orderBy(instalaciones.vehiculo_id, sql`${instalaciones.fecha_instalacion} DESC NULLS LAST`, desc(instalaciones.id)),
    ]);
    const sims = equipos.length
      ? await bd.select({ gps_id: simcardAsignaciones.gps_id, id: simcards.id, numero: simcards.numero, estado: simcards.estado, fecha_vencimiento: simcards.fecha_vencimiento })
        .from(simcardAsignaciones).innerJoin(simcards, eq(simcards.id, simcardAsignaciones.simcard_id))
        .where(and(inArray(simcardAsignaciones.gps_id, equipos.map(e => e.id)), isNull(simcardAsignaciones.fecha_fin)))
      : [];

    const gpsDe = new Map(equipos.map(e => [e.vehiculo_id, e]));
    const simDe = new Map(sims.map(s => [s.gps_id, s]));
    const fotosDe = new Map(fotos.map(f => [f.vehiculo_id, f.total]));
    const trabajoDe = new Map(trabajos.map(t => [t.vehiculo_id, t]));
    const ficha: FichaCliente = {
      cliente,
      vehiculos: lista.map(v => {
        const equipo = gpsDe.get(v.id);
        const sim = equipo ? simDe.get(equipo.id) : undefined;
        const trabajo = trabajoDe.get(v.id);
        return {
          id: v.id, marca: v.marca, modelo: v.modelo, año: v.año, placa: v.placa, color: v.color, tipo: v.tipo, imagenes: fotosDe.get(v.id) ?? 0,
          gps: equipo ? { id: equipo.id, imei: equipo.imei, modelo: equipo.modelo, estado: equipo.estado, fecha_vencimiento: equipo.fecha_vencimiento } : null,
          simcard: sim ? { id: sim.id, numero: sim.numero, estado: sim.estado, fecha_vencimiento: sim.fecha_vencimiento } : null,
          ultimo_trabajo: trabajo ? { fecha: trabajo.fecha?.toISOString() ?? null, tipo: trabajo.tipo, tecnico_nombre: trabajo.tecnico_nombre } : null,
        };
      }),
    };
    return c.json(ficha);
  });
}
