import {
  distanciaMetros, formatearDistancia,
  type ComprobacionInstalacion, type EquipoPlataforma, type MotivoComprobacion, type Semaforo, type UbicacionTelefono,
} from '@easyway/shared';
import type { PlataformaGps, PuntoHistorial } from './cliente';

// Comprobación de un trabajo de campo contra WhatsGPS: ¿existe el IMEI, reporta, y estaba donde el técnico
// dijo estar? Produce un semáforo con motivos legibles; el admin decide, nada se aprueba solo.

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
const gravedad: Record<Semaforo, number> = { verde: 0, amarillo: 1, rojo: 2 };

type Posicion = NonNullable<ComprobacionInstalacion['posicion_comparada']>;

export interface DatosEvaluacion {
  equipo: EquipoPlataforma | null;
  ubicacion: UbicacionTelefono | null;
  /** Fecha y hora del trabajo que indicó el técnico. */
  fechaTrabajo: Date | null;
  posicion: Posicion | null;
  ahora: Date;
}

export function describirTiempo(milisegundos: number) {
  const minutos = Math.max(1, Math.round(milisegundos / MINUTO));
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.round(milisegundos / HORA);
  return horas < 48 ? `${horas} h` : `${Math.round(milisegundos / DIA)} días`;
}

/** Regla pura del semáforo (probada sin red). */
export function evaluarInstalacion({ equipo, ubicacion, fechaTrabajo, posicion, ahora }: DatosEvaluacion) {
  const motivos: MotivoComprobacion[] = [];
  const agregar = (nivel: Semaforo, texto: string) => motivos.push({ nivel, texto });

  if (!equipo) agregar('rojo', 'El IMEI no está en la cuenta de WhatsGPS.');
  else {
    const senal = equipo.ultima_senal_at ? new Date(equipo.ultima_senal_at) : null;
    if (!senal) agregar('rojo', 'El equipo nunca ha reportado en WhatsGPS.');
    else if (equipo.en_linea) agregar('verde', 'El equipo está en línea.');
    else {
      const sinReportar = ahora.getTime() - senal.getTime();
      agregar(sinReportar > 3 * DIA ? 'rojo' : sinReportar > DIA ? 'amarillo' : 'verde', `Fuera de línea; último reporte hace ${describirTiempo(sinReportar)}.`);
    }
    if (senal && fechaTrabajo && senal.getTime() < fechaTrabajo.getTime() - 2 * HORA) agregar('amarillo', 'No ha reportado desde la fecha del trabajo.');
  }

  let distancia: number | null = null;
  if (!ubicacion) agregar('amarillo', 'El técnico no compartió la ubicación del teléfono.');
  else {
    if (ubicacion.precision > 1000) agregar('amarillo', `Ubicación del teléfono poco precisa (±${formatearDistancia(ubicacion.precision)}).`);
    const retraso = fechaTrabajo ? new Date(ubicacion.capturada_at).getTime() - fechaTrabajo.getTime() : 0;
    if (retraso > 6 * HORA) agregar('amarillo', `Se envió ${describirTiempo(retraso)} después del trabajo: la ubicación puede no ser la del lugar.`);
    if (posicion) {
      distancia = distanciaMetros(ubicacion, posicion);
      const texto = formatearDistancia(distancia);
      // Margen base de 500 m más la imprecisión del teléfono (hasta 1 km).
      if (distancia <= 500 + Math.min(ubicacion.precision, 1000)) {
        agregar('verde', posicion.origen === 'historial'
          ? `A la hora del registro el GPS estaba a ${texto} del teléfono del técnico.`
          : `El GPS está ahora a ${texto} de donde se registró el trabajo.`);
      } else if (posicion.origen === 'actual') {
        agregar('amarillo', `El GPS está ahora a ${texto} de donde se registró; el vehículo pudo moverse después.`);
      } else {
        agregar(distancia <= 5000 ? 'amarillo' : 'rojo', `A la hora del registro el GPS estaba a ${texto} del teléfono del técnico.`);
      }
    } else if (equipo) agregar('amarillo', 'WhatsGPS no tiene una posición del equipo para comparar.');
  }

  motivos.sort((a, b) => gravedad[b.nivel] - gravedad[a.nivel]);
  const semaforo = motivos[0]?.nivel ?? 'verde';
  return { semaforo, motivos, distancia_m: distancia };
}

/** Punto del historial más cercano en el tiempo a un instante, si está a menos de una hora. */
export function puntoMasCercano(puntos: PuntoHistorial[], instante: Date, margen = HORA): PuntoHistorial | null {
  let mejor: PuntoHistorial | null = null;
  let diferencia = margen;
  for (const punto of puntos) {
    const d = Math.abs(new Date(punto.at).getTime() - instante.getTime());
    if (d <= diferencia) { mejor = punto; diferencia = d; }
  }
  return mejor;
}

export async function comprobarInstalacion(
  plataforma: PlataformaGps,
  { imei, ubicacion, fechaTrabajo }: { imei: string; ubicacion: UbicacionTelefono | null; fechaTrabajo: Date | null },
  ahora: Date,
): Promise<ComprobacionInstalacion> {
  const equipo = await plataforma.equipo(imei);
  let posicion: Posicion | null = null;
  if (equipo) {
    // Se compara con dónde estaba el GPS cuando el teléfono tomó su ubicación (o a la hora del trabajo).
    const referencia = ubicacion ? new Date(ubicacion.capturada_at) : fechaTrabajo;
    if (referencia && ahora.getTime() - referencia.getTime() < 180 * DIA) {
      // Ventana amplia (±6 h) por si la plataforma interpreta las horas en otra zona; luego se elige el punto más cercano.
      const desde = new Date(referencia.getTime() - 6 * HORA);
      const hasta = new Date(Math.min(referencia.getTime() + 6 * HORA, ahora.getTime()));
      try {
        const punto = puntoMasCercano(await plataforma.historial(equipo.car_id, desde, hasta), referencia);
        if (punto) posicion = { ...punto, origen: 'historial' };
      } catch { /* Sin historial disponible: se usa la posición actual. */ }
    }
    if (!posicion && equipo.lat !== null && equipo.lon !== null) {
      posicion = { lat: equipo.lat, lon: equipo.lon, at: equipo.ultima_posicion_at, origen: 'actual' };
    }
  }
  const resultado = evaluarInstalacion({ equipo, ubicacion, fechaTrabajo, posicion, ahora });
  return { ...resultado, equipo, ubicacion_tecnico: ubicacion, posicion_comparada: posicion, consultado_at: ahora.toISOString() };
}
