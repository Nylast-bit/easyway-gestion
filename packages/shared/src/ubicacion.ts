import { z } from 'zod';
import { textoOpcional, type TipoVehiculo } from './entidades';

// Ubicación: posición del teléfono del técnico al registrar, estado de los equipos en WhatsGPS
// y enlaces temporales para compartir dónde está un vehículo (p. ej. con la policía en un robo).

/** Posición que toma el teléfono del técnico al enviar un trabajo. */
export const esquemaUbicacionTelefono = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  // Radio de incertidumbre en metros que informa el navegador.
  precision: z.number().min(0).max(100_000).transform(Math.round),
  capturada_at: z.iso.datetime({ offset: true, error: 'Hora de la ubicación inválida' }),
});
export type UbicacionTelefono = z.output<typeof esquemaUbicacionTelefono>;

/** Estado de un equipo en WhatsGPS, ya normalizado (fechas ISO, coordenadas WGS84). */
export interface EquipoPlataforma {
  imei: string; car_id: string; nombre: string | null; placa: string | null; sim: string | null;
  en_linea: boolean;
  /** Último contacto del equipo con la plataforma. */
  ultima_senal_at: string | null;
  /** Hora de la última posición válida. */
  ultima_posicion_at: string | null;
  lat: number | null; lon: number | null; velocidad: number | null;
  vencimiento_plataforma: string | null; vencimiento_usuario: string | null;
}

/** Estado breve de cada equipo para las tarjetas (una sola consulta para todos). */
export interface EstadoGpsPlataforma { en_linea: boolean; ultima_senal_at: string | null }
export interface EstadosGps { consultado_at: string; estados: Record<string, EstadoGpsPlataforma> }

export type Semaforo = 'verde' | 'amarillo' | 'rojo';
export interface MotivoComprobacion { nivel: Semaforo; texto: string }

/** Resultado de comprobar en WhatsGPS un trabajo de campo antes de aprobarlo. El admin decide; nada se aprueba solo. */
export interface ComprobacionInstalacion {
  semaforo: Semaforo;
  motivos: MotivoComprobacion[];
  equipo: EquipoPlataforma | null;
  ubicacion_tecnico: UbicacionTelefono | null;
  /** Posición del GPS que se comparó: la del historial más cercana a la hora del registro o, si no hay, la actual. */
  posicion_comparada: { lat: number; lon: number; at: string | null; origen: 'historial' | 'actual' } | null;
  distancia_m: number | null;
  consultado_at: string;
}

export interface UbicacionVehiculo { vehiculo_id: number; imei: string | null; equipo: EquipoPlataforma | null; consultado_at: string }

export const HORAS_ENLACE = [1, 6, 24, 72, 168] as const;
export const esquemaEnlaceUbicacion = z.object({
  horas: z.coerce.number().int().min(1, 'Mínimo 1 hora').max(168, 'Máximo 7 días').default(24),
  motivo: textoOpcional(200),
});

export interface EnlaceUbicacionFila {
  id: number; vehiculo_id: number; motivo: string | null; creado_por_nombre: string | null; created_at: string;
  expira_at: string; revocado_at: string | null; accesos: number; ultimo_acceso_at: string | null;
}
/** Solo al crearlo se devuelve el token: en la base de datos se guarda su SHA-256. */
export interface EnlaceUbicacionCreado extends EnlaceUbicacionFila { token: string }

/** Lo que ve quien abre un enlace compartido: datos para identificar el vehículo, nunca los del dueño. */
export interface UbicacionPublica {
  vehiculo: { marca: string | null; modelo: string | null; año: number | null; color: string | null; placa: string | null; chasis: string | null; tipo: TipoVehiculo };
  posicion: { lat: number; lon: number; velocidad: number | null; en_linea: boolean; ultima_posicion_at: string | null } | null;
  aviso: string | null;
  fotos: string[];
  expira_at: string;
  consultado_at: string;
}

/** Distancia en metros entre dos puntos (fórmula del haversine). */
export function distanciaMetros(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export const formatearDistancia = (metros: number) => (metros < 1000 ? `${metros} m` : `${(metros / 1000).toFixed(metros < 10_000 ? 1 : 0)} km`);

/** Enlaces para abrir un punto en Google Maps, Waze u OpenStreetMap (incrustado). */
export function enlacesMapa(lat: number, lon: number) {
  const p = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const margen = 0.006;
  const caja = [lon - margen, lat - margen, lon + margen, lat + margen].map(n => n.toFixed(6)).join(',');
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${p}`,
    waze: `https://waze.com/ul?ll=${p}&navigate=yes`,
    incrustado: `https://www.openstreetmap.org/export/embed.html?bbox=${caja}&layer=mapnik&marker=${p}`,
  };
}
