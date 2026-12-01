import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { PeriodoVehiculo, VehiculoDeEquipo } from '@easyway/shared';
import type { BaseDatos } from '../db/cliente';
import { clientes, gpsAsignaciones, vehiculos } from '../db/esquema';

// Consultas compartidas por GPS y Simcards: en qué vehículo (y de qué cliente) está o estuvo cada GPS.

const columnas = {
  gps_id: gpsAsignaciones.gps_id, fecha_inicio: gpsAsignaciones.fecha_inicio, fecha_fin: gpsAsignaciones.fecha_fin,
  id: vehiculos.id, marca: vehiculos.marca, modelo: vehiculos.modelo, placa: vehiculos.placa,
  cliente_id: clientes.id, cliente_nombre: clientes.nombre, cliente_telefono: clientes.telefono,
};

const aVehiculo = (f: VehiculoDeEquipo): VehiculoDeEquipo => ({
  id: f.id, marca: f.marca, modelo: f.modelo, placa: f.placa, cliente_id: f.cliente_id, cliente_nombre: f.cliente_nombre, cliente_telefono: f.cliente_telefono,
});

/** Vehículo actual (asignación abierta) de cada GPS. */
export async function vehiculosActuales(bd: Pick<BaseDatos, 'select'>, gpsIds: number[]): Promise<Map<number, VehiculoDeEquipo>> {
  if (!gpsIds.length) return new Map();
  const filas = await bd.select(columnas).from(gpsAsignaciones)
    .innerJoin(vehiculos, eq(vehiculos.id, gpsAsignaciones.vehiculo_id))
    .innerJoin(clientes, eq(clientes.id, vehiculos.cliente_id))
    .where(and(inArray(gpsAsignaciones.gps_id, gpsIds), isNull(gpsAsignaciones.fecha_fin)));
  return new Map(filas.map(f => [f.gps_id, aVehiculo(f)]));
}

/** Todos los periodos (abiertos y cerrados) de los GPS en vehículos, del más reciente al más antiguo. */
export async function periodosEnVehiculos(bd: Pick<BaseDatos, 'select'>, gpsIds: number[]): Promise<(PeriodoVehiculo & { gps_id: number })[]> {
  if (!gpsIds.length) return [];
  const filas = await bd.select(columnas).from(gpsAsignaciones)
    .innerJoin(vehiculos, eq(vehiculos.id, gpsAsignaciones.vehiculo_id))
    .innerJoin(clientes, eq(clientes.id, vehiculos.cliente_id))
    .where(inArray(gpsAsignaciones.gps_id, gpsIds))
    .orderBy(desc(gpsAsignaciones.fecha_inicio), desc(gpsAsignaciones.id));
  return filas.map(f => ({
    gps_id: f.gps_id, fecha_inicio: f.fecha_inicio.toISOString(), fecha_fin: f.fecha_fin?.toISOString() ?? null, vehiculo: aVehiculo(f),
  }));
}

/** ¿Se solapan dos periodos (fin null = sigue abierto)? */
export function seSolapan(a: { fecha_inicio: string; fecha_fin: string | null }, b: { fecha_inicio: string; fecha_fin: string | null }) {
  const finA = a.fecha_fin ?? '9999';
  const finB = b.fecha_fin ?? '9999';
  return a.fecha_inicio < finB && b.fecha_inicio < finA;
}
