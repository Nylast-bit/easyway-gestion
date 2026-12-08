import Link from 'next/link';
import { rutaGps, rutaSim } from '../lib/vehiculoEquipo';
import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Cpu, Pencil, Receipt, Satellite } from 'lucide-react';
import toast from 'react-hot-toast';
import type { VencimientoFila } from '@easyway/shared';
import Drawer from '../components/Drawer';
import Paginacion from '../components/Paginacion';
import BotonCopiar from '../components/BotonCopiar';
import { formatearDia, mensajeError, solicitarApi } from '../lib/api';
import { usePaginado } from '../lib/paginado';

const PLAZOS = [30, 60, 90, 365];
const iconos = { gps: Satellite, simcard: Cpu, servicio: Receipt };
const nombres = { gps: 'GPS', simcard: 'SIM', servicio: 'Plan por cobrar' };
const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// GPS (1 año tras instalarse), SIM y planes cuyo vencimiento llega en el plazo elegido, incluidos los vencidos.
// Editar solo cambia la fecha: si la nueva queda fuera del plazo elegido, deja de verse aquí (no se borra nada).
const Vencimientos: React.FC = () => {
  const [dias, setDias] = useState(30);
  const [filas, setFilas] = useState<VencimientoFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState<'' | VencimientoFila['tipo']>('');
  const [editando, setEditando] = useState<VencimientoFila | null>(null);
  const [fecha, setFecha] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try { setFilas(await solicitarApi<VencimientoFila[]>(`/vencimientos?dias=${dias}`)); }
    catch (error) { toast.error(mensajeError(error, 'No se pudieron cargar los vencimientos')); }
  }, [dias]);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrir = (fila: VencimientoFila) => { setEditando(fila); setFecha(fila.fecha); };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    setGuardando(true);
    try {
      await solicitarApi(`/vencimientos/${editando.tipo}/${editando.id}`, { metodo: 'PUT', cuerpo: { fecha_vencimiento: fecha } });
      toast.success(`Vencimiento actualizado al ${formatearDia(fecha)}`);
      setEditando(null);
      void cargar();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo actualizar')); }
    finally { setGuardando(false); }
  };

  // Filtro por cliente (también acepta placa, vehículo, IMEI o número de SIM) y por tipo.
  const termino = normalizar(busqueda.trim());
  const filtradas = filas.filter(f => (!tipo || f.tipo === tipo)
    && (!termino || [f.vehiculo?.cliente_nombre, f.vehiculo?.descripcion, f.identificador].some(c => c && normalizar(c).includes(termino))));
  const pagina = usePaginado(filtradas);
  const vencidos = filtradas.filter(f => f.dias_restantes < 0).length;

  return (
    <div>
      <div className="cabecera-pagina">
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>Vencimientos</h1>
        <div className="cabecera-acciones" role="group" aria-label="Plazo">
          {PLAZOS.map(p => (
            <button key={p} type="button" className={p === dias ? 'btn-primary' : 'vehicle-action-btn'} aria-pressed={p === dias} onClick={() => setDias(p)}>
              {p === 365 ? '1 año' : `${p} días`}
            </button>
          ))}
        </div>
      </div>

      <div className="filtros-lista">
        <input type="search" className="form-input" placeholder="Filtrar por cliente, placa, IMEI o SIM…" aria-label="Filtrar por cliente"
          value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        <select className="form-select" aria-label="Tipo" value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)}>
          <option value="">Todos los tipos</option>
          <option value="gps">GPS</option>
          <option value="simcard">SIM</option>
          <option value="servicio">Planes por cobrar</option>
        </select>
      </div>
      {filtradas.length > 0 && (
        <p className="cuenta-ayuda" style={{ margin: '0 0 0.75rem' }}>{filtradas.length} resultado(s){vencidos ? ` · ${vencidos} vencido(s)` : ''}</p>
      )}

      <div className="entity-list">
        {filtradas.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280' }}>
            <CalendarClock size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>{filas.length === 0 ? `Nada vence en los próximos ${dias} días.` : 'Ningún vencimiento coincide con el filtro.'}</p>
          </div>
        ) : pagina.visibles.map(fila => {
          const Icono = iconos[fila.tipo];
          const vencido = fila.dias_restantes < 0;
          return (
            <div key={`${fila.tipo}-${fila.id}`} className="entity-card">
              <div className="entity-info">
                <div className="avatar"><Icono size={18} /></div>
                <div className="entity-details">
                  <h3>{nombres[fila.tipo]} · {fila.tipo === 'gps' || fila.tipo === 'simcard'
                    ? <Link href={fila.tipo === 'gps' ? rutaGps(fila.identificador) : rutaSim(fila.identificador)} className="equipo-enlace">{fila.identificador}</Link>
                    : fila.identificador}
                    {fila.tipo !== 'servicio' && <> <BotonCopiar valor={fila.identificador} que={fila.tipo === 'gps' ? 'IMEI' : 'teléfono'} /></>}</h3>
                  <p>{fila.vehiculo ? `${fila.vehiculo.cliente_nombre} · ${fila.vehiculo.descripcion}` : 'Sin vehículo asignado'}</p>
                </div>
              </div>
              <div className="entity-actions" style={{ alignItems: 'center' }}>
                <span className={`status-tag ${vencido ? 'status-red' : fila.dias_restantes <= 15 ? 'status-yellow' : 'status-gray'}`}>
                  {vencido ? `Venció hace ${-fila.dias_restantes} d` : fila.dias_restantes === 0 ? 'Vence hoy' : `${formatearDia(fila.fecha)} · ${fila.dias_restantes} d`}
                </span>
                {fila.tipo !== 'servicio' && (
                  <button className="btn-icon" aria-label={`Cambiar vencimiento de ${fila.identificador}`} onClick={() => abrir(fila)}><Pencil size={18} /></button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Paginacion paginado={pagina} />

      <Drawer isOpen={editando !== null} onClose={() => setEditando(null)} title={editando ? `Cambiar vencimiento · ${nombres[editando.tipo]}` : ''}>
        {editando && (
          <form onSubmit={guardar}>
            <div className="cuenta-formulario">
              <p><strong>{nombres[editando.tipo]}:</strong> {editando.identificador}</p>
              <p><strong>Vehículo:</strong> {editando.vehiculo ? `${editando.vehiculo.cliente_nombre} · ${editando.vehiculo.descripcion}` : 'Sin vehículo asignado'}</p>
              <p><strong>Vence ahora:</strong> {formatearDia(editando.fecha)}</p>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="vencimiento-fecha">Nueva fecha de vencimiento *</label>
              <input id="vencimiento-fecha" type="date" className="form-input" required value={fecha} onChange={e => setFecha(e.target.value)} />
            </div>
            <p className="cuenta-ayuda">Solo cambia la fecha (queda en la auditoría). Si la nueva fecha cae fuera del plazo elegido, dejará de verse en esta lista.</p>
            <button type="submit" className="btn-submit" disabled={guardando || !fecha}>{guardando ? 'Guardando…' : 'Guardar fecha'}</button>
          </form>
        )}
      </Drawer>
    </div>
  );
};

export default Vencimientos;
