import React from 'react';
import { fechaEnRD } from '@easyway/shared';
import {
  etiquetasPlataforma, etiquetasVencimiento, filtroEquiposInicial,
  type FiltroEquipos as Filtro, type FiltroPlataforma, type FiltroUbicacion, type FiltroVencimiento,
} from '../lib/filtrosEquipos';

interface Props {
  filtro: Filtro;
  onCambio: (filtro: Filtro) => void;
  estados: readonly string[];
  /** Texto del buscador ("Buscar por número, IMEI, placa o cliente…"). */
  buscar: string;
  /** Nombre en plural ("simcards", "GPS") para el contador. */
  nombre: string;
  total: number;
  totalSinFiltros: number;
  /** Conteos por vencimiento con los demás filtros aplicados. */
  vencimientos: { vencidos: number; este_mes: number; proximo_mes: number };
  /** false si WhatsGPS no está configurado: se ocultan sus filtros. */
  conPlataforma: boolean;
}

// Barra de filtros de GPS y Simcards con el contador de lo que se ve y atajos por vencimiento (presupuesto del mes).
const FiltrosEquipos: React.FC<Props> = ({ filtro, onCambio, estados, buscar, nombre, total, totalSinFiltros, vencimientos, conPlataforma }) => {
  const cambiar = (cambios: Partial<Filtro>) => onCambio({ ...filtro, ...cambios });
  const activo = JSON.stringify(filtro) !== JSON.stringify(filtroEquiposInicial);
  const cambiarVencimiento = (vencimiento: FiltroVencimiento) =>
    cambiar({ vencimiento, mes: vencimiento === 'mes' && !filtro.mes ? fechaEnRD().slice(0, 7) : filtro.mes });
  const atajo = (valor: FiltroVencimiento, texto: string, cantidad: number, clase: string) => (
    <button type="button" className={`filtro-chip ${clase}${filtro.vencimiento === valor ? ' activo' : ''}`} aria-pressed={filtro.vencimiento === valor}
      onClick={() => cambiar({ vencimiento: filtro.vencimiento === valor ? '' : valor })}>
      {texto} <b>{cantidad}</b>
    </button>
  );

  return (
    <section className="filtros-instalaciones" aria-label={`Filtros de ${nombre}`}>
      <input type="search" className="form-input filtros-buscar" placeholder={buscar} aria-label="Buscar"
        value={filtro.texto} onChange={e => cambiar({ texto: e.target.value })} />
      <div className="filtros-campos">
        <label className="filtro-completo"><span>Vencimiento</span>
          <select className="form-select" value={filtro.vencimiento} onChange={e => cambiarVencimiento(e.target.value as FiltroVencimiento)}>
            {(Object.keys(etiquetasVencimiento) as FiltroVencimiento[]).map(v => <option key={v} value={v}>{etiquetasVencimiento[v]}</option>)}
          </select>
        </label>
        {filtro.vencimiento === 'mes' && (
          <label className="filtro-completo"><span>Mes de vencimiento</span>
            <input type="month" className="form-input" value={filtro.mes} onChange={e => cambiar({ mes: e.target.value })} />
          </label>
        )}
        {conPlataforma && (
          <label className="filtro-completo"><span>WhatsGPS</span>
            <select className="form-select" value={filtro.plataforma} onChange={e => cambiar({ plataforma: e.target.value as FiltroPlataforma })}>
              {(Object.keys(etiquetasPlataforma) as FiltroPlataforma[]).map(p => <option key={p} value={p}>{etiquetasPlataforma[p]}</option>)}
            </select>
          </label>
        )}
        <label><span>Estado</span>
          <select className="form-select" value={filtro.estado} onChange={e => cambiar({ estado: e.target.value })}>
            <option value="">Todos</option>
            {estados.map(e => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
        <label><span>Vehículo</span>
          <select className="form-select" value={filtro.ubicacion} onChange={e => cambiar({ ubicacion: e.target.value as FiltroUbicacion })}>
            <option value="">Todos</option>
            <option value="en_vehiculo">En un vehículo</option>
            <option value="sin_vehiculo">Sin vehículo</option>
          </select>
        </label>
      </div>

      <div className="filtros-resumen">
        <strong aria-live="polite">{total === totalSinFiltros ? `${total} ${nombre}` : `${total} de ${totalSinFiltros} ${nombre}`}</strong>
        {activo && <button type="button" className="login-enlace" onClick={() => onCambio(filtroEquiposInicial)}>Quitar filtros</button>}
        <div className="filtros-chips" aria-label="Vencimientos">
          {atajo('vencidos', 'Vencidos', vencimientos.vencidos, 'chip-rojo')}
          {atajo('este_mes', 'Vencen este mes', vencimientos.este_mes, 'chip-amarillo')}
          {atajo('proximo_mes', 'Próximo mes', vencimientos.proximo_mes, '')}
        </div>
      </div>
    </section>
  );
};

export default FiltrosEquipos;
