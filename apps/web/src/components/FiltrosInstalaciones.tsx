import React, { useEffect, useState } from 'react';
import { estadosInstalacion, fechaEnRD, type ClienteInstalaciones, type Persona, type ResumenInstalaciones, type TipoServicioFila } from '@easyway/shared';
import { solicitarApi } from '../lib/api';
import { etiquetasPeriodo, filtroInicial, type Filtro, type PeriodoInstalaciones } from '../lib/filtrosInstalaciones';

// Barra de filtros y resumen de instalaciones: cuántas hay en el periodo y cuántas por técnico.
const FiltrosInstalaciones: React.FC<{ filtro: Filtro; onCambio: (filtro: Filtro) => void; resumen: ResumenInstalaciones | null; esTecnico: boolean }> =
  ({ filtro, onCambio, resumen, esTecnico }) => {
    const [tecnicos, setTecnicos] = useState<Persona[]>([]);
    const [tipos, setTipos] = useState<TipoServicioFila[]>([]);
    const [clientes, setClientes] = useState<ClienteInstalaciones[]>([]);

    useEffect(() => {
      solicitarApi<TipoServicioFila[]>('/tipos-servicio').then(setTipos).catch(() => setTipos([]));
      // Solo clientes con instalaciones (al técnico, los suyos): la lista no depende del periodo elegido.
      solicitarApi<ClienteInstalaciones[]>('/instalaciones/clientes').then(setClientes).catch(() => setClientes([]));
      if (!esTecnico) solicitarApi<Persona[]>('/tecnicos').then(setTecnicos).catch(() => setTecnicos([]));
    }, [esTecnico]);

    const cambiar = (cambios: Partial<Filtro>) => onCambio({ ...filtro, ...cambios });
    // Al elegir "un día" o "un mes" se propone hoy / el mes actual para que el filtro actúe enseguida.
    const cambiarPeriodo = (periodo: PeriodoInstalaciones) => {
      const hoy = fechaEnRD();
      cambiar({ periodo, dia: periodo === 'dia' && !filtro.dia ? hoy : filtro.dia, mes: periodo === 'mes_puntual' && !filtro.mes ? hoy.slice(0, 7) : filtro.mes });
    };
    const activo = JSON.stringify(filtro) !== JSON.stringify(filtroInicial);

    return (
      <section className="filtros-instalaciones" aria-label="Filtros de instalaciones">
        <div className="filtros-campos">
          <label className="filtro-completo"><span>Periodo</span>
            <select className="form-select" value={filtro.periodo} onChange={e => cambiarPeriodo(e.target.value as PeriodoInstalaciones)}>
              {(Object.keys(etiquetasPeriodo) as PeriodoInstalaciones[]).map(p => <option key={p} value={p}>{etiquetasPeriodo[p]}</option>)}
            </select>
          </label>
          {filtro.periodo === 'dia' && (
            <label className="filtro-completo"><span>Día</span><input type="date" className="form-input" value={filtro.dia} onChange={e => cambiar({ dia: e.target.value })} /></label>
          )}
          {filtro.periodo === 'mes_puntual' && (
            <label className="filtro-completo"><span>Mes</span><input type="month" className="form-input" value={filtro.mes} onChange={e => cambiar({ mes: e.target.value })} /></label>
          )}
          {filtro.periodo === 'personalizado' && <>
            <label><span>Desde</span><input type="date" className="form-input" value={filtro.desde} onChange={e => cambiar({ desde: e.target.value })} /></label>
            <label><span>Hasta</span><input type="date" className="form-input" value={filtro.hasta} onChange={e => cambiar({ hasta: e.target.value })} /></label>
          </>}
          <label className="filtro-completo"><span>Cliente</span>
            <select className="form-select" value={filtro.cliente_id} onChange={e => cambiar({ cliente_id: e.target.value })}>
              <option value="">Todos</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre} ({c.total})</option>)}
            </select>
          </label>
          {!esTecnico && (
            <label><span>Técnico</span>
              <select className="form-select" value={filtro.tecnico} onChange={e => cambiar({ tecnico: e.target.value })}>
                <option value="">Todos</option>
                <option value="sin">Sin técnico</option>
                {tecnicos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </label>
          )}
          <label><span>Tipo</span>
            <select className="form-select" value={filtro.tipo_servicio_id} onChange={e => cambiar({ tipo_servicio_id: e.target.value })}>
              <option value="">Todos</option>
              {tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
          </label>
          <label><span>Estado</span>
            <select className="form-select" value={filtro.estado} onChange={e => cambiar({ estado: e.target.value })}>
              <option value="">Todos</option>
              {estadosInstalacion.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
        </div>

        {resumen && (
          <div className="filtros-resumen">
            <strong>{resumen.total} instalacion{resumen.total === 1 ? '' : 'es'}</strong>
            {activo && <button type="button" className="login-enlace" onClick={() => onCambio(filtroInicial)}>Quitar filtros</button>}
            {!esTecnico && resumen.por_tecnico.length > 0 && (
              <div className="filtros-chips" aria-label="Instalaciones por técnico">
                {resumen.por_tecnico.map(t => {
                  const valor = t.tecnico_id === null ? 'sin' : String(t.tecnico_id);
                  return (
                    <button key={valor} type="button" className={`filtro-chip${filtro.tecnico === valor ? ' activo' : ''}`} aria-pressed={filtro.tecnico === valor}
                      onClick={() => cambiar({ tecnico: filtro.tecnico === valor ? '' : valor })}>
                      {t.nombre} <b>{t.total}</b>
                    </button>
                  );
                })}
              </div>
            )}
            {resumen.por_tipo.length > 1 && (
              <p className="filtros-tipos">{resumen.por_tipo.map(t => `${t.nombre}: ${t.total}`).join(' · ')}</p>
            )}
          </div>
        )}
      </section>
    );
  };

export default FiltrosInstalaciones;
