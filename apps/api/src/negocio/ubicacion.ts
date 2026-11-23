import { Hono } from 'hono';
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { esquemaEnlaceUbicacion, type EstadosGps, type EnlaceUbicacionCreado, type EnlaceUbicacionFila, type UbicacionPublica, type UbicacionVehiculo } from '@easyway/shared';
import type { BaseDatos } from '../db/cliente';
import { enlacesUbicacion, gps, gpsAsignaciones, usuarios, vehiculoImagenes, vehiculos } from '../db/esquema';
import type { Entorno } from '../auth/middleware';
import { generarToken, sha256 } from '../auth/criptografia';
import { leerId } from '../http/erroresBd';
import { ErrorHttp, leerJson } from '../http/validacion';
import type { AlmacenArchivos } from '../almacen/almacen';
import { ErrorPlataforma, type PlataformaGps } from '../whatsgps/cliente';
import { registrarAuditoria } from './auditoria';
import { SEGUNDOS_URL_TEMPORAL } from './fotos';

// Ubicación en vivo de los vehículos (WhatsGPS) y enlaces temporales para compartirla, p. ej. con la policía.

export function exigirPlataforma(plataforma: PlataformaGps | null) {
  if (!plataforma) throw new ErrorHttp(503, 'WhatsGPS no está configurado (faltan WHATSGPS_USUARIO y WHATSGPS_CLAVE en la API)');
  return plataforma;
}

/** Errores de la plataforma → 502 con un mensaje que no revela credenciales. */
export async function consultarPlataforma<T>(consulta: Promise<T>): Promise<T> {
  try { return await consulta; }
  catch (error) {
    if (error instanceof ErrorPlataforma) throw new ErrorHttp(502, error.message);
    throw error;
  }
}

async function imeiActivo(bd: Pick<BaseDatos, 'select'>, vehiculoId: number) {
  const [fila] = await bd.select({ imei: gps.imei }).from(gpsAsignaciones).innerJoin(gps, eq(gps.id, gpsAsignaciones.gps_id))
    .where(and(eq(gpsAsignaciones.vehiculo_id, vehiculoId), isNull(gpsAsignaciones.fecha_fin)));
  return fila?.imei ?? null;
}

async function exigirVehiculo(bd: Pick<BaseDatos, 'select'>, id: number) {
  const [fila] = await bd.select().from(vehiculos).where(eq(vehiculos.id, id));
  if (!fila) throw new ErrorHttp(404, 'Vehículo no encontrado');
  return fila;
}

const aFila = (e: typeof enlacesUbicacion.$inferSelect, creado_por_nombre: string | null): EnlaceUbicacionFila => ({
  id: e.id, vehiculo_id: e.vehiculo_id, motivo: e.motivo, creado_por_nombre, created_at: e.created_at.toISOString(),
  expira_at: e.expira_at.toISOString(), revocado_at: e.revocado_at?.toISOString() ?? null, accesos: e.accesos,
  ultimo_acceso_at: e.ultimo_acceso_at?.toISOString() ?? null,
});

// Montada bajo /gps antes de las rutas de inventario (solo admin): estado de todos los equipos para las tarjetas.
export function crearRutasEstadosGps(reloj: () => Date, plataforma: PlataformaGps | null) {
  return new Hono<Entorno>().get('/estados', async c => {
    const porImei = await consultarPlataforma(exigirPlataforma(plataforma).estados());
    return c.json({ consultado_at: reloj().toISOString(), estados: Object.fromEntries(porImei) } satisfies EstadosGps);
  });
}

// Montadas bajo /vehiculos (solo admin, ver `proteger` en app.ts).
export function crearRutasUbicacion(bd: BaseDatos, reloj: () => Date, plataforma: PlataformaGps | null) {
  return new Hono<Entorno>()
    .get('/:id/ubicacion', async c => {
      const id = leerId(c);
      await exigirVehiculo(bd, id);
      const fuente = exigirPlataforma(plataforma);
      const imei = await imeiActivo(bd, id);
      const equipo = imei ? await consultarPlataforma(fuente.equipo(imei)) : null;
      // Consultar dónde está el vehículo de un cliente es sensible: queda en auditoría.
      await registrarAuditoria(bd, c.get('usuario'), 'consultar_ubicacion', 'vehiculo', id, { imei });
      return c.json({ vehiculo_id: id, imei, equipo, consultado_at: reloj().toISOString() } satisfies UbicacionVehiculo);
    })
    .get('/:id/enlaces', async c => {
      const id = leerId(c);
      const filas = await bd.select({ enlace: enlacesUbicacion, creado_por_nombre: usuarios.nombre }).from(enlacesUbicacion)
        .leftJoin(usuarios, eq(usuarios.id, enlacesUbicacion.creado_por))
        .where(eq(enlacesUbicacion.vehiculo_id, id)).orderBy(desc(enlacesUbicacion.id)).limit(20);
      return c.json(filas.map(f => aFila(f.enlace, f.creado_por_nombre)));
    })
    .post('/:id/enlaces', async c => {
      const id = leerId(c);
      const { horas, motivo } = await leerJson(c, esquemaEnlaceUbicacion);
      const usuario = c.get('usuario');
      await exigirVehiculo(bd, id);
      if (!(await imeiActivo(bd, id))) throw new ErrorHttp(409, 'El vehículo no tiene un GPS instalado');
      const token = generarToken();
      const ahora = reloj();
      const fila = await bd.transaction(async tx => {
        const [enlace] = await tx.insert(enlacesUbicacion).values({
          vehiculo_id: id, token_hash: sha256(token), motivo, creado_por: usuario.id,
          created_at: ahora, expira_at: new Date(ahora.getTime() + horas * 3_600_000),
        }).returning();
        await registrarAuditoria(tx, usuario, 'compartir_ubicacion', 'vehiculo', id, { enlace_id: enlace.id, horas, motivo });
        return enlace;
      });
      return c.json({ ...aFila(fila, usuario.nombre), token } satisfies EnlaceUbicacionCreado, 201);
    })
    .post('/:id/enlaces/:enlace/revocar', async c => {
      const id = leerId(c);
      const enlaceId = leerId(c, 'enlace');
      const usuario = c.get('usuario');
      const fila = await bd.transaction(async tx => {
        const [enlace] = await tx.update(enlacesUbicacion).set({ revocado_at: reloj(), revocado_por: usuario.id })
          .where(and(eq(enlacesUbicacion.id, enlaceId), eq(enlacesUbicacion.vehiculo_id, id), isNull(enlacesUbicacion.revocado_at))).returning();
        if (!enlace) throw new ErrorHttp(404, 'Enlace no encontrado o ya revocado');
        await registrarAuditoria(tx, usuario, 'revocar_enlace_ubicacion', 'vehiculo', id, { enlace_id: enlaceId });
        return enlace;
      });
      return c.json(aFila(fila, null));
    });
}

// Montadas bajo /publico: sin sesión. El token (256 bits aleatorios) con caducidad es la autorización.
export function crearRutasPublicas(bd: BaseDatos, reloj: () => Date, almacen: AlmacenArchivos, plataforma: PlataformaGps | null) {
  return new Hono<Entorno>().get('/ubicacion/:token', async c => {
    const token = c.req.param('token');
    if (!/^[\w-]{20,100}$/.test(token)) throw new ErrorHttp(404, 'Enlace caducado o inválido');
    const ahora = reloj();
    const [enlace] = await bd.update(enlacesUbicacion)
      .set({ accesos: sql`${enlacesUbicacion.accesos} + 1`, ultimo_acceso_at: ahora })
      .where(and(eq(enlacesUbicacion.token_hash, sha256(token)), isNull(enlacesUbicacion.revocado_at), gt(enlacesUbicacion.expira_at, ahora)))
      .returning({ vehiculo_id: enlacesUbicacion.vehiculo_id, expira_at: enlacesUbicacion.expira_at });
    if (!enlace) throw new ErrorHttp(404, 'Enlace caducado o inválido');

    const v = await exigirVehiculo(bd, enlace.vehiculo_id);
    const [imei, rutas] = await Promise.all([
      imeiActivo(bd, v.id),
      bd.select({ ruta: vehiculoImagenes.storage_path }).from(vehiculoImagenes).where(eq(vehiculoImagenes.vehiculo_id, v.id))
        .orderBy(asc(vehiculoImagenes.id)).limit(10),
    ]);
    let posicion: UbicacionPublica['posicion'] = null;
    let aviso: string | null = null;
    if (!plataforma || !imei) aviso = 'La posición no está disponible en este momento.';
    else {
      try {
        const equipo = await plataforma.equipo(imei);
        if (equipo?.lat != null && equipo.lon != null) {
          posicion = { lat: equipo.lat, lon: equipo.lon, velocidad: equipo.velocidad, en_linea: equipo.en_linea, ultima_posicion_at: equipo.ultima_posicion_at };
        } else aviso = 'El equipo todavía no ha reportado una posición.';
      } catch {
        aviso = 'No se pudo consultar la posición; se volverá a intentar en unos segundos.';
      }
    }
    const urls = await almacen.urlsTemporales(rutas.map(r => r.ruta), SEGUNDOS_URL_TEMPORAL).catch(() => new Map<string, string>());
    return c.json({
      vehiculo: { marca: v.marca, modelo: v.modelo, año: v.año, color: v.color, placa: v.placa, chasis: v.chasis, tipo: v.tipo },
      posicion, aviso, fotos: rutas.flatMap(r => urls.get(r.ruta) ?? []),
      expira_at: enlace.expira_at.toISOString(), consultado_at: ahora.toISOString(),
    } satisfies UbicacionPublica);
  });
}
