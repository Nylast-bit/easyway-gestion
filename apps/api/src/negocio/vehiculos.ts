import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { esquemaVehiculo, type VehiculoFila } from '@easyway/shared';
import type { BaseDatos } from '../db/cliente';
import { clientes, gps, gpsAsignaciones, simcardAsignaciones, simcards, vehiculoImagenes, vehiculos } from '../db/esquema';
import type { Entorno } from '../auth/middleware';
import { leerId } from '../http/erroresBd';
import { ErrorHttp, leerJson } from '../http/validacion';
import type { AlmacenArchivos } from '../almacen/almacen';
import { asignarGpsAVehiculo } from './asignaciones';
import { SEGUNDOS_URL_TEMPORAL } from './fotos';

export function crearRutasVehiculos(bd: BaseDatos, reloj: () => Date, almacen: AlmacenArchivos) {
  async function listar(filtro?: { id?: number; cliente_id?: number }): Promise<VehiculoFila[]> {
    const condicion = filtro?.id ? eq(vehiculos.id, filtro.id) : filtro?.cliente_id ? eq(vehiculos.cliente_id, filtro.cliente_id) : undefined;
    const filas = await bd.select({ vehiculo: vehiculos, cliente_nombre: clientes.nombre }).from(vehiculos)
      .innerJoin(clientes, eq(clientes.id, vehiculos.cliente_id)).where(condicion).orderBy(desc(vehiculos.created_at));
    if (!filas.length) return [];
    const ids = filas.map(f => f.vehiculo.id);
    const [activos, conteos] = await Promise.all([
      bd.select({ vehiculo_id: gpsAsignaciones.vehiculo_id, id: gps.id, imei: gps.imei, modelo: gps.modelo, sim: simcards.numero })
        .from(gpsAsignaciones).innerJoin(gps, eq(gps.id, gpsAsignaciones.gps_id))
        .leftJoin(simcardAsignaciones, and(eq(simcardAsignaciones.gps_id, gps.id), isNull(simcardAsignaciones.fecha_fin)))
        .leftJoin(simcards, eq(simcards.id, simcardAsignaciones.simcard_id))
        .where(and(inArray(gpsAsignaciones.vehiculo_id, ids), isNull(gpsAsignaciones.fecha_fin))),
      bd.select({ vehiculo_id: vehiculoImagenes.vehiculo_id, total: sql<number>`count(*)`.mapWith(Number) }).from(vehiculoImagenes)
        .where(inArray(vehiculoImagenes.vehiculo_id, ids)).groupBy(vehiculoImagenes.vehiculo_id),
    ]);
    // La miniatura (URL firmada) solo se genera al pedir un vehículo concreto: la lista no descarga fotos.
    let miniatura: string | null = null;
    if (filtro?.id) {
      const [primera] = await bd.select({ storage_path: vehiculoImagenes.storage_path }).from(vehiculoImagenes)
        .where(eq(vehiculoImagenes.vehiculo_id, filtro.id)).orderBy(asc(vehiculoImagenes.id)).limit(1);
      if (primera) {
        const urls = await almacen.urlsTemporales([primera.storage_path], SEGUNDOS_URL_TEMPORAL)
          .catch(error => { console.error('No se pudo firmar la miniatura:', (error as Error).message); return new Map<string, string>(); });
        miniatura = urls.get(primera.storage_path) ?? null;
      }
    }
    const totalFotos = new Map(conteos.map(c => [c.vehiculo_id, c.total]));
    const gpsActivos = new Map(activos.map(a => [a.vehiculo_id, a]));
    return filas.map(({ vehiculo, cliente_nombre }) => {
      const activo = gpsActivos.get(vehiculo.id);
      return {
        ...vehiculo, cliente_nombre, created_at: vehiculo.created_at.toISOString(),
        gps: activo ? { id: activo.id, imei: activo.imei, modelo: activo.modelo, sim: activo.sim } : null,
        imagenes: totalFotos.get(vehiculo.id) ?? 0,
        miniatura,
      };
    });
  }

  async function uno(id: number) {
    const [fila] = await listar({ id });
    if (!fila) throw new ErrorHttp(404, 'Vehículo no encontrado');
    return fila;
  }

  return new Hono<Entorno>()
    .get('/', async c => {
      const cliente = Number(c.req.query('cliente_id'));
      return c.json(await listar(Number.isInteger(cliente) && cliente > 0 ? { cliente_id: cliente } : undefined));
    })
    .get('/:id', async c => c.json(await uno(leerId(c))))
    .post('/', async c => {
      const { gps_id, ...datos } = await leerJson(c, esquemaVehiculo);
      const id = await bd.transaction(async tx => {
        const [fila] = await tx.insert(vehiculos).values(datos).returning({ id: vehiculos.id });
        if (gps_id) await asignarGpsAVehiculo(tx, fila.id, gps_id, reloj());
        return fila.id;
      });
      return c.json(await uno(id), 201);
    })
    .put('/:id', async c => {
      const id = leerId(c);
      const { gps_id, ...datos } = await leerJson(c, esquemaVehiculo);
      await bd.transaction(async tx => {
        const [fila] = await tx.update(vehiculos).set(datos).where(eq(vehiculos.id, id)).returning({ id: vehiculos.id });
        if (!fila) throw new ErrorHttp(404, 'Vehículo no encontrado');
        // Solo se toca la asignación si el cliente envió el campo gps_id.
        if (gps_id !== undefined) await asignarGpsAVehiculo(tx, id, gps_id, reloj());
      });
      return c.json(await uno(id));
    })
    .delete('/:id', async c => {
      const id = leerId(c);
      // Las fotos no son historial: se borran con el vehículo. Si hay instalaciones o
      // asignaciones de GPS, la clave foránea revierte todo (409) y las fotos se conservan.
      const rutas = await bd.transaction(async tx => {
        const fotos = await tx.delete(vehiculoImagenes).where(eq(vehiculoImagenes.vehiculo_id, id)).returning({ ruta: vehiculoImagenes.storage_path });
        const [fila] = await tx.delete(vehiculos).where(eq(vehiculos.id, id)).returning({ id: vehiculos.id });
        if (!fila) throw new ErrorHttp(404, 'Vehículo no encontrado');
        return fotos.map(f => f.ruta);
      });
      // Tras confirmar en BD: un fallo aquí solo deja archivos huérfanos, nunca registros rotos.
      await almacen.borrar(rutas).catch(error => console.error('Fotos huérfanas tras borrar vehículo:', (error as Error).message));
      return c.body(null, 204);
    });
}
