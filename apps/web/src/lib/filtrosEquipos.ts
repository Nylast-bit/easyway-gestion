import { fechaEnRD, sumarMeses } from '@easyway/shared';
import type { MapaEstados } from './estadosGps';

// Filtros de las pantallas GPS y Simcards. Se aplican en el navegador sobre la lista completa
// (cientos de equipos), así el contador refleja exactamente lo que se ve.

export type FiltroVencimiento = '' | 'vencidos' | 'este_mes' | 'proximo_mes' | 'mes' | '30_dias' | 'sin_fecha';
export type FiltroPlataforma = '' | 'en_whatsgps' | 'en_linea' | 'sin_senal' | 'fuera' | 'sin_gps';
export type FiltroUbicacion = '' | 'en_vehiculo' | 'sin_vehiculo';

export interface FiltroEquipos {
  texto: string; estado: string; vencimiento: FiltroVencimiento; mes: string; plataforma: FiltroPlataforma; ubicacion: FiltroUbicacion;
}
export const filtroEquiposInicial: FiltroEquipos = { texto: '', estado: '', vencimiento: '', mes: '', plataforma: '', ubicacion: '' };

export const etiquetasVencimiento: Record<FiltroVencimiento, string> = {
  '': 'Todos', vencidos: 'Vencidos', este_mes: 'Vencen este mes', proximo_mes: 'Vencen el próximo mes',
  mes: 'Vencen en un mes concreto', '30_dias': 'Vencen en 30 días', sin_fecha: 'Sin fecha de vencimiento',
};
export const etiquetasPlataforma: Record<FiltroPlataforma, string> = {
  '': 'Todos', en_whatsgps: 'En WhatsGPS', en_linea: 'En línea', sin_senal: 'Sin señal', fuera: 'Plataforma anterior (no está en WhatsGPS)', sin_gps: 'Sin GPS',
};

/** Suma días a una fecha YYYY-MM-DD. */
const sumarDias = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/** ¿La fecha de vencimiento cumple el filtro? `hoy` en hora de Santo Domingo. */
export function cumpleVencimiento(fecha: string | null, filtro: FiltroVencimiento, mes: string, hoy = fechaEnRD()) {
  if (!filtro) return true;
  if (filtro === 'sin_fecha') return !fecha;
  if (!fecha) return false;
  switch (filtro) {
    case 'vencidos': return fecha < hoy;
    case 'este_mes': return fecha.slice(0, 7) === hoy.slice(0, 7);
    case 'proximo_mes': return fecha.slice(0, 7) === sumarMeses(`${hoy.slice(0, 7)}-01`, 1).slice(0, 7);
    case 'mes': return !mes || fecha.slice(0, 7) === mes;
    case '30_dias': return fecha >= hoy && fecha <= sumarDias(hoy, 30);
  }
}

/** Estado en WhatsGPS de un IMEI: null si no hay datos de la plataforma (no configurada o cargando). */
export function estadoPlataforma(imei: string | null | undefined, estados: MapaEstados | null | undefined): Exclude<FiltroPlataforma, '' | 'en_whatsgps'> | null {
  if (!imei) return 'sin_gps';
  if (!estados) return null;
  const estado = estados[imei];
  if (!estado) return 'fuera';
  return estado.en_linea ? 'en_linea' : 'sin_senal';
}

export function cumplePlataforma(imei: string | null | undefined, filtro: FiltroPlataforma, estados: MapaEstados | null | undefined) {
  if (!filtro) return true;
  const estado = estadoPlataforma(imei, estados);
  if (estado === null) return filtro === 'sin_gps' ? !imei : false;
  if (filtro === 'en_whatsgps') return estado === 'en_linea' || estado === 'sin_senal';
  return estado === filtro;
}

/** Datos mínimos de un equipo para filtrarlo (GPS o SIM). */
export interface EquipoFiltrable {
  estado: string; fecha_vencimiento: string | null; imei: string | null; en_vehiculo: boolean; textos: (string | null | undefined)[];
}

export function cumpleFiltro(e: EquipoFiltrable, f: FiltroEquipos, estados: MapaEstados | null | undefined, sinVencimiento = false) {
  const texto = f.texto.trim().toLowerCase().replace(/[\s-]+/g, '');
  return (!texto || e.textos.some(t => (t ?? '').toLowerCase().replace(/[\s-]+/g, '').includes(texto)))
    && (!f.estado || e.estado === f.estado)
    && (sinVencimiento || cumpleVencimiento(e.fecha_vencimiento, f.vencimiento, f.mes))
    && cumplePlataforma(e.imei, f.plataforma, estados)
    && (!f.ubicacion || (f.ubicacion === 'en_vehiculo') === e.en_vehiculo);
}

/** Conteos por vencimiento sobre la lista ya filtrada por lo demás: para presupuestar renovaciones. */
export function resumenVencimientos(fechas: (string | null)[], hoy = fechaEnRD()) {
  const contar = (filtro: FiltroVencimiento) => fechas.filter(f => cumpleVencimiento(f, filtro, '', hoy)).length;
  return { vencidos: contar('vencidos'), este_mes: contar('este_mes'), proximo_mes: contar('proximo_mes') };
}
