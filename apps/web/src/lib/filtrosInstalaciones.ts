import { fechaEnRD, rangoPeriodo, type PeriodoFiltro } from '@easyway/shared';

// Periodos del filtro: los relativos de shared más un día concreto ("hoy" / "dia") y un mes puntual.
export type PeriodoInstalaciones = PeriodoFiltro | 'hoy' | 'dia' | 'mes_puntual';

export const etiquetasPeriodo: Record<PeriodoInstalaciones, string> = {
  todo: 'Todo el historial', hoy: 'Hoy', dia: 'Un día específico', semana: 'Esta semana', mes: 'Este mes',
  mes_anterior: 'Mes anterior', mes_puntual: 'Un mes en concreto', anio: 'Este año', personalizado: 'Rango de fechas',
};

export interface Filtro {
  periodo: PeriodoInstalaciones; desde: string; hasta: string; dia: string; mes: string;
  tecnico: string; tipo_servicio_id: string; estado: string; cliente_id: string;
}
export const filtroInicial: Filtro = {
  periodo: 'todo', desde: '', hasta: '', dia: '', mes: '', tecnico: '', tipo_servicio_id: '', estado: '', cliente_id: '',
};

/** Último día (YYYY-MM-DD) de un mes "YYYY-MM". */
const finDeMes = (mes: string) => {
  const [anio, numero] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(anio, numero, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** Rango de fechas (en hora de Santo Domingo) que cubre el periodo elegido. */
export function rangoDe(filtro: Filtro, hoy = fechaEnRD()): { desde: string | null; hasta: string | null } {
  switch (filtro.periodo) {
    case 'personalizado': return { desde: filtro.desde || null, hasta: filtro.hasta || null };
    case 'hoy': return { desde: hoy, hasta: hoy };
    case 'dia': return filtro.dia ? { desde: filtro.dia, hasta: filtro.dia } : { desde: null, hasta: null };
    case 'mes_puntual': return /^\d{4}-\d{2}$/.test(filtro.mes) ? { desde: `${filtro.mes}-01`, hasta: finDeMes(filtro.mes) } : { desde: null, hasta: null };
    default: return rangoPeriodo(filtro.periodo, hoy);
  }
}

/** Parámetros de consulta para la API a partir del filtro. */
export function consultaDe(filtro: Filtro) {
  const rango = rangoDe(filtro);
  const parametros = new URLSearchParams();
  if (rango.desde) parametros.set('desde', rango.desde);
  if (rango.hasta) parametros.set('hasta', rango.hasta);
  if (filtro.tecnico) parametros.set('tecnico', filtro.tecnico);
  if (filtro.tipo_servicio_id) parametros.set('tipo_servicio_id', filtro.tipo_servicio_id);
  if (filtro.estado) parametros.set('estado', filtro.estado);
  if (filtro.cliente_id) parametros.set('cliente_id', filtro.cliente_id);
  return parametros.toString();
}
