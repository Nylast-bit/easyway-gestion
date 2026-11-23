import React, { useCallback, useEffect, useState } from 'react';
import { HandCoins, Pencil, Trash2, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { CostoTecnicoFila, ResumenCostoTecnico } from '@easyway/shared';
import { formatearDinero, formatearFecha, mensajeError, solicitarApi } from '../lib/api';
import Paginacion from '../components/Paginacion';
import Drawer from '../components/Drawer';
import { usePaginado } from '../lib/paginado';

// Lo que se debe a cada técnico por trabajos aprobados y el registro de su pago.
const CostosTecnicos: React.FC = () => {
  const [resumen, setResumen] = useState<ResumenCostoTecnico[]>([]);
  const [filas, setFilas] = useState<CostoTecnicoFila[]>([]);
  const [editando, setEditando] = useState<CostoTecnicoFila | null>(null);
  const [monto, setMonto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [estado, setEstado] = useState<'pendientes' | 'pagados'>('pendientes');
  const [tecnico, setTecnico] = useState('');
  const [elegidos, setElegidos] = useState<number[]>([]);

  const cargar = useCallback(async () => {
    try {
      const filtro = `estado=${estado}${tecnico ? `&tecnico_id=${tecnico}` : ''}`;
      const [totales, lista] = await Promise.all([
        solicitarApi<ResumenCostoTecnico[]>('/costos-tecnicos/resumen'), solicitarApi<CostoTecnicoFila[]>(`/costos-tecnicos?${filtro}`),
      ]);
      setResumen(totales);
      setFilas(lista);
      setElegidos([]);
    } catch (error) { toast.error(mensajeError(error, 'No se pudieron cargar los costos')); }
  }, [estado, tecnico]);
  useEffect(() => { void cargar(); }, [cargar]);

  const pagar = async () => {
    const referencia = window.prompt('Referencia del pago (transferencia, recibo…):', '');
    if (referencia === null) return;
    try {
      const { total } = await solicitarApi<{ marcados: number; total: number }>('/costos-tecnicos/pagar', { cuerpo: { instalacion_ids: elegidos, referencia } });
      toast.success(`Pago registrado por ${formatearDinero(total)}`);
      void cargar();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo registrar el pago')); }
  };

  const desmarcar = async (fila: CostoTecnicoFila) => {
    const motivo = window.prompt('Motivo para desmarcar el pago (queda auditado):');
    if (motivo === null) return;
    try {
      await solicitarApi(`/costos-tecnicos/${fila.instalacion_id}/desmarcar`, { cuerpo: { motivo } });
      toast.success('Pago desmarcado');
      void cargar();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo desmarcar')); }
  };

  const guardarMonto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    setGuardando(true);
    try {
      await solicitarApi(`/costos-tecnicos/${editando.instalacion_id}`, { metodo: 'PUT', cuerpo: { costo_tecnico: monto } });
      toast.success('Costo actualizado');
      setEditando(null);
      void cargar();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo cambiar el costo')); }
    finally { setGuardando(false); }
  };

  // Quitar el costo: el trabajo sigue aprobado pero deja de figurar como pendiente de pago (queda en auditoría).
  const quitar = async (ids: number[]) => {
    const texto = ids.length === 1 ? 'este costo pendiente' : `${ids.length} costos pendientes`;
    if (!window.confirm(`¿Quitar ${texto}? Los trabajos siguen aprobados pero ya no figurarán como por pagar.`)) return;
    let quitados = 0;
    for (const id of ids) {
      try { await solicitarApi(`/costos-tecnicos/${id}`, { metodo: 'DELETE' }); quitados++; }
      catch (error) { toast.error(mensajeError(error, `No se pudo quitar el costo del trabajo ${id}`)); }
    }
    if (quitados) toast.success(quitados === 1 ? 'Costo quitado' : `${quitados} costos quitados`);
    void cargar();
  };

  const totalElegido = filas.filter(f => elegidos.includes(f.instalacion_id)).reduce((t, f) => t + Math.round(f.costo * 100), 0) / 100;
  const pagina = usePaginado(filas);
  return (
    <div>
      <div className="cabecera-pagina">
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>Costos de técnicos</h1>
        <div className="cabecera-acciones" role="group" aria-label="Estado">
          {(['pendientes', 'pagados'] as const).map(e => (
            <button key={e} type="button" className={e === estado ? 'btn-primary' : 'vehicle-action-btn'} aria-pressed={e === estado} onClick={() => setEstado(e)}>
              {e === 'pendientes' ? 'Por pagar' : 'Pagados'}
            </button>
          ))}
        </div>
      </div>

      <div className="entity-list" style={{ marginBottom: '1.5rem' }}>
        {resumen.map(r => (
          <button key={r.tecnico_id} type="button" className={`entity-card cuenta-deudor${String(r.tecnico_id) === tecnico ? ' seleccionada' : ''}`}
            onClick={() => setTecnico(String(r.tecnico_id) === tecnico ? '' : String(r.tecnico_id))} aria-pressed={String(r.tecnico_id) === tecnico}>
            <div className="entity-details"><h3>{r.tecnico_nombre}</h3><p>{r.trabajos} trabajo(s) · total {formatearDinero(r.total)} · pagado {formatearDinero(r.pagado)}</p></div>
            {r.pendiente > 0 && <span className="status-tag status-yellow">Debe {formatearDinero(r.pendiente)}</span>}
          </button>
        ))}
      </div>

      {estado === 'pendientes' && elegidos.length > 0 && (
        <div className="cuenta-acciones">
          <button className="btn-primary" onClick={pagar}><HandCoins size={16} /> Marcar pagado ({elegidos.length}) · {formatearDinero(totalElegido)}</button>
          <button className="btn-secondary boton-peligro" onClick={() => void quitar(elegidos)}><Trash2 size={16} /> Quitar ({elegidos.length})</button>
        </div>
      )}
      <div className="entity-list">
        {filas.length === 0 ? <p className="cuenta-vacio">No hay trabajos {estado === 'pendientes' ? 'por pagar' : 'pagados'}.</p> : pagina.visibles.map(f => (
          <label key={f.instalacion_id} className="entity-card costo-fila">
            {estado === 'pendientes' && (
              <input type="checkbox" checked={elegidos.includes(f.instalacion_id)} aria-label={`Elegir trabajo ${f.instalacion_id}`}
                onChange={e => setElegidos(e.target.checked ? [...elegidos, f.instalacion_id] : elegidos.filter(x => x !== f.instalacion_id))} />
            )}
            <div className="entity-details">
              <h3>{f.tecnico_nombre} · {f.tipo}</h3>
              <p>{f.cliente_nombre} · {f.vehiculo_descripcion} · {formatearFecha(f.fecha_instalacion)}{f.referencia ? ` · ${f.referencia}` : ''}</p>
            </div>
            <span className="cuenta-importe">{formatearDinero(f.costo)}</span>
            {estado === 'pendientes' && (
              <span className="costo-acciones">
                <button type="button" className="btn-icon" aria-label={`Editar costo del trabajo ${f.instalacion_id}`} onClick={e => { e.preventDefault(); setEditando(f); setMonto(String(f.costo)); }}>
                  <Pencil size={16} />
                </button>
                <button type="button" className="btn-icon danger" aria-label={`Quitar costo del trabajo ${f.instalacion_id}`} onClick={e => { e.preventDefault(); void quitar([f.instalacion_id]); }}>
                  <Trash2 size={16} />
                </button>
              </span>
            )}
            {estado === 'pagados' && (
              <button type="button" className="btn-icon" aria-label={`Desmarcar pago del trabajo ${f.instalacion_id}`} onClick={e => { e.preventDefault(); void desmarcar(f); }}>
                <Undo2 size={16} />
              </button>
            )}
          </label>
        ))}
      </div>
      <Paginacion paginado={pagina} />

      <Drawer isOpen={editando !== null} onClose={() => setEditando(null)} title="Editar costo del técnico">
        {editando && (
          <form onSubmit={guardarMonto}>
            <div className="cuenta-formulario">
              <p><strong>Técnico:</strong> {editando.tecnico_nombre} · {editando.tipo}</p>
              <p><strong>Trabajo:</strong> {editando.cliente_nombre} · {editando.vehiculo_descripcion} · {formatearFecha(editando.fecha_instalacion)}</p>
              <p><strong>Costo actual:</strong> {formatearDinero(editando.costo)}</p>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="costo-monto">Nuevo costo (RD$) *</label>
              <input id="costo-monto" className="form-input" inputMode="decimal" required value={monto} onChange={e => setMonto(e.target.value.replace(/[^\d.]/g, ''))} />
            </div>
            <button type="submit" className="btn-submit" disabled={guardando || !monto}>{guardando ? 'Guardando…' : 'Guardar costo'}</button>
          </form>
        )}
      </Drawer>
    </div>
  );
};

export default CostosTecnicos;
