import React, { useEffect, useMemo, useState } from 'react';
import { estadosSimcard, type SimcardFila } from '@easyway/shared';
import { Plus, Pencil, Trash2, Cpu, Clock } from 'lucide-react';
import toast from 'react-hot-toast';
import Drawer from '../components/Drawer';
import SimcardForm, { type DatosFormularioSimcard } from '../components/SimcardForm';
import EstadoGps from '../components/EstadoGps';
import FiltrosEquipos from '../components/FiltrosEquipos';
import VehiculoDeEquipo from '../components/VehiculoDeEquipo';
import { HistorialSimcard } from '../components/HistorialEquipo';
import { useEstadosGps } from '../lib/estadosGps';
import { cumpleFiltro, filtroEquiposInicial, resumenVencimientos, type EquipoFiltrable, type FiltroEquipos } from '../lib/filtrosEquipos';
import { formatearVencimiento, mensajeError, solicitarApi } from '../lib/api';
import Paginacion from '../components/Paginacion';
import BotonCopiar from '../components/BotonCopiar';
import { EnlaceGps } from '../components/EnlacesEquipo';
import { parametroDeEnlace } from '../lib/vehiculoEquipo';
import { usePaginado } from '../lib/paginado';

const getStatusClass = (status: string) => {
  switch (status) {
    case 'Disponible': return 'status-green';
    case 'Asignada': return 'status-yellow';
    case 'Suspendida':
    case 'Vencida': return 'status-red';
    default: return 'status-gray';
  }
};

const aFiltrable = (s: SimcardFila): EquipoFiltrable => ({
  estado: s.estado, fecha_vencimiento: s.fecha_vencimiento, imei: s.gps?.imei ?? null, en_vehiculo: s.vehiculo !== null,
  textos: [s.numero, s.gps?.imei, s.vehiculo?.placa, s.vehiculo?.cliente_nombre],
});

const Simcards: React.FC = () => {
  const [simcards, setSimcards] = useState<SimcardFila[]>([]);
  const estados = useEstadosGps();
  const [filtro, setFiltro] = useState<FiltroEquipos>(filtroEquiposInicial);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SimcardFila | null>(null);
  const [historial, setHistorial] = useState<SimcardFila | null>(null);

  const fetchSimcards = async () => {
    try { setSimcards(await solicitarApi<SimcardFila[]>('/simcards')); }
    catch (error) { toast.error(mensajeError(error, 'Error al cargar simcards')); }
  };

  // Llegada por enlace (?sim=…) desde otra pantalla: se muestra solo esa SIM.
  const [porEnlace, setPorEnlace] = useState<string | null>(null);
  useEffect(() => {
    const sim = parametroDeEnlace('sim');
    if (sim) { setPorEnlace(sim); setFiltro({ ...filtroEquiposInicial, texto: sim }); }
    fetchSimcards();
  }, []);
  const verTodas = () => { setPorEnlace(null); setFiltro(filtroEquiposInicial); window.history.replaceState(null, '', '/simcards'); };

  const handleOpenAdd = () => { setEditingItem(null); setIsDrawerOpen(true); };
  const handleOpenEdit = (s: SimcardFila) => { setEditingItem(s); setIsDrawerOpen(true); };

  const handleDelete = async (id: number) => {
    if (!window.confirm('¿Eliminar Simcard?')) return;
    try {
      await solicitarApi(`/simcards/${id}`, { metodo: 'DELETE' });
      toast.success('Simcard eliminada');
      fetchSimcards();
    } catch (error) { toast.error(mensajeError(error, 'Error al eliminar')); }
  };

  // El estado no se envía: lo gobiernan las asignaciones a GPS en la API.
  const handleSubmit = async (formData: DatosFormularioSimcard) => {
    try {
      if (editingItem) await solicitarApi(`/simcards/${editingItem.id}`, { metodo: 'PUT', cuerpo: formData });
      else await solicitarApi('/simcards', { cuerpo: formData });
      toast.success(editingItem ? 'Simcard actualizada' : 'Simcard agregada');
      setIsDrawerOpen(false);
      fetchSimcards();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo guardar')); }
  };

  const { filtered, vencimientos } = useMemo(() => {
    const filtrables = simcards.map(s => ({ s, f: aFiltrable(s) }));
    // Los atajos de vencimiento cuentan con los demás filtros aplicados (no con el de vencimiento).
    const sinVencer = filtrables.filter(x => cumpleFiltro(x.f, filtro, estados, true));
    return {
      filtered: sinVencer.filter(x => cumpleFiltro(x.f, filtro, estados)).map(x => x.s),
      vencimientos: resumenVencimientos(sinVencer.map(x => x.s.fecha_vencimiento)),
    };
  }, [simcards, filtro, estados]);

  const pagina = usePaginado(filtered);
  return (
    <div>
      <div className="cabecera-pagina">
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>Simcards</h1>
        <button className="btn-primary" onClick={handleOpenAdd}><Plus size={18} /> Agregar</button>
      </div>

      <FiltrosEquipos filtro={filtro} onCambio={setFiltro} estados={estadosSimcard} nombre="simcards"
        buscar="Buscar por número, IMEI, placa o cliente..." total={filtered.length} totalSinFiltros={simcards.length}
        vencimientos={vencimientos} conPlataforma={estados !== null} />

      {porEnlace && (
        <p className="aviso-campo aviso-filtro">Mostrando la simcard {porEnlace}.{' '}
          <button type="button" className="login-enlace" onClick={verTodas}>Ver todas las simcards</button></p>
      )}

      <div className="entity-list">
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280' }}>
            <Cpu size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>No se encontraron simcards.</p>
          </div>
        ) : (
          pagina.visibles.map(s => (
            <div key={s.id} className="entity-card equipo-card">
              <div className="entity-info">
                <div className="avatar"><Cpu size={18} /></div>
                <div className="entity-details">
                  <h3>{s.numero} <BotonCopiar valor={s.numero} que="teléfono" /></h3>
                  <p>Vence: {formatearVencimiento(s.fecha_vencimiento)}</p>
                  <div className="vehicle-tags" style={{ marginTop: '0.4rem' }}>
                    {s.gps && <EnlaceGps imei={s.gps.imei} />}
                    <span className={`status-tag ${getStatusClass(s.estado)}`}>{s.estado}</span>
                    {s.gps && <EstadoGps imei={s.gps.imei} estados={estados} prefijo="GPS" />}
                  </div>
                  <VehiculoDeEquipo vehiculo={s.vehiculo} compacto />
                </div>
              </div>
              <div className="entity-actions" style={{ alignItems: 'center' }}>
                <button className="btn-icon" title="Ver historial" aria-label="Ver historial" onClick={() => setHistorial(s)}><Clock size={18} /></button>
                <button className="btn-icon" aria-label="Editar simcard" onClick={() => handleOpenEdit(s)}><Pencil size={18} /></button>
                <button className="btn-icon danger" aria-label="Eliminar simcard" onClick={() => handleDelete(s.id)}><Trash2 size={18} /></button>
              </div>
            </div>
          ))
        )}
      </div>
      <Paginacion paginado={pagina} />

      <Drawer isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} title={editingItem ? 'Editar Simcard' : 'Nueva Simcard'}>
        <SimcardForm key={editingItem?.id ?? 'nueva'} onSubmit={handleSubmit} initialValues={editingItem || undefined} />
      </Drawer>

      <Drawer isOpen={historial !== null} onClose={() => setHistorial(null)} title={historial ? `Historial de ${historial.numero}` : ''}>
        {historial && <HistorialSimcard key={historial.id} simcardId={historial.id} />}
      </Drawer>
    </div>
  );
};

export default Simcards;
