import React, { useEffect, useMemo, useState } from 'react';
import { estadosGps, type GpsFila } from '@easyway/shared';
import { Plus, Pencil, Trash2, Satellite, Clock } from 'lucide-react';
import toast from 'react-hot-toast';
import Drawer from '../components/Drawer';
import GpsForm, { type DatosFormularioGps } from '../components/GpsForm';
import EstadoGps from '../components/EstadoGps';
import FiltrosEquipos from '../components/FiltrosEquipos';
import VehiculoDeEquipo from '../components/VehiculoDeEquipo';
import { HistorialDeGps } from '../components/HistorialEquipo';
import { useEstadosGps } from '../lib/estadosGps';
import { cumpleFiltro, filtroEquiposInicial, resumenVencimientos, type EquipoFiltrable, type FiltroEquipos } from '../lib/filtrosEquipos';
import { formatearVencimiento, mensajeError, solicitarApi } from '../lib/api';
import Paginacion from '../components/Paginacion';
import BotonCopiar from '../components/BotonCopiar';
import { EnlaceSim } from '../components/EnlacesEquipo';
import { parametroDeEnlace } from '../lib/vehiculoEquipo';
import { usePaginado } from '../lib/paginado';

const getStatusClass = (status: string) => {
  switch (status) {
    case 'Disponible': return 'status-green';
    case 'Instalado': return 'status-yellow';
    case 'Retirado':
    case 'Dañado': return 'status-red';
    default: return 'status-gray';
  }
};

const aFiltrable = (g: GpsFila): EquipoFiltrable => ({
  estado: g.estado, fecha_vencimiento: g.fecha_vencimiento, imei: g.imei, en_vehiculo: g.vehiculo !== null,
  textos: [g.imei, g.modelo, g.simcard?.numero, g.vehiculo?.placa, g.vehiculo?.cliente_nombre],
});

const Gps: React.FC = () => {
  const [gpsList, setGpsList] = useState<GpsFila[]>([]);
  const estados = useEstadosGps();
  const [filtro, setFiltro] = useState<FiltroEquipos>(filtroEquiposInicial);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GpsFila | null>(null);
  const [historial, setHistorial] = useState<GpsFila | null>(null);

  // La API devuelve cada GPS con su simcard y vehículo (con cliente) activos.
  const fetchGps = async () => {
    try { setGpsList(await solicitarApi<GpsFila[]>('/gps')); }
    catch (error) { toast.error(mensajeError(error, 'Error al cargar GPS')); }
  };

  // Llegada por enlace (?imei=…) desde otra pantalla: se muestra solo ese GPS.
  const [porEnlace, setPorEnlace] = useState<string | null>(null);
  useEffect(() => {
    const imei = parametroDeEnlace('imei');
    if (imei) { setPorEnlace(imei); setFiltro({ ...filtroEquiposInicial, texto: imei }); }
    fetchGps();
  }, []);
  const verTodos = () => { setPorEnlace(null); setFiltro(filtroEquiposInicial); window.history.replaceState(null, '', '/gps'); };

  const handleOpenAdd = () => { setEditingItem(null); setIsDrawerOpen(true); };
  const handleOpenEdit = (g: GpsFila) => { setEditingItem(g); setIsDrawerOpen(true); };

  const handleDelete = async (id: number) => {
    if (!window.confirm('¿Eliminar GPS?')) return;
    try {
      await solicitarApi(`/gps/${id}`, { metodo: 'DELETE' });
      toast.success('GPS eliminado');
      fetchGps();
    } catch (error) { toast.error(mensajeError(error, 'Error al eliminar')); }
  };

  // La API cambia la simcard y, si el GPS deja de estar "Instalado", lo retira del vehículo, todo en una transacción.
  const handleSubmit = async (formData: DatosFormularioGps) => {
    try {
      if (editingItem) await solicitarApi(`/gps/${editingItem.id}`, { metodo: 'PUT', cuerpo: formData });
      else await solicitarApi('/gps', { cuerpo: formData });
      toast.success(editingItem ? 'GPS actualizado' : 'GPS agregado');
      setIsDrawerOpen(false);
      fetchGps();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo guardar')); }
  };

  const { filtered, vencimientos } = useMemo(() => {
    const filtrables = gpsList.map(g => ({ g, f: aFiltrable(g) }));
    const sinVencer = filtrables.filter(x => cumpleFiltro(x.f, filtro, estados, true));
    return {
      filtered: sinVencer.filter(x => cumpleFiltro(x.f, filtro, estados)).map(x => x.g),
      vencimientos: resumenVencimientos(sinVencer.map(x => x.g.fecha_vencimiento)),
    };
  }, [gpsList, filtro, estados]);

  const pagina = usePaginado(filtered);
  return (
    <div>
      <div className="cabecera-pagina">
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>GPS</h1>
        <button className="btn-primary" onClick={handleOpenAdd}><Plus size={18} /> Agregar</button>
      </div>

      <FiltrosEquipos filtro={filtro} onCambio={setFiltro} estados={estadosGps} nombre="GPS"
        buscar="Buscar por IMEI, modelo, SIM, placa o cliente..." total={filtered.length} totalSinFiltros={gpsList.length}
        vencimientos={vencimientos} conPlataforma={estados !== null} />

      {porEnlace && (
        <p className="aviso-campo aviso-filtro">Mostrando el GPS {porEnlace}.{' '}
          <button type="button" className="login-enlace" onClick={verTodos}>Ver todos los GPS</button></p>
      )}

      <div className="entity-list">
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280' }}>
            <Satellite size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>No se encontraron GPS.</p>
          </div>
        ) : (
          pagina.visibles.map(g => (
            <div key={g.id} className="entity-card equipo-card">
              <div className="entity-info">
                <div className="avatar"><Satellite size={18} /></div>
                <div className="entity-details">
                  <h3>IMEI: {g.imei} <BotonCopiar valor={g.imei} que="IMEI" /></h3>
                  <p>Modelo: {g.modelo || 'N/A'} | Vence: {formatearVencimiento(g.fecha_vencimiento)}</p>
                  <div className="vehicle-tags" style={{ marginTop: '0.4rem' }}>
                    {g.simcard && <EnlaceSim numero={g.simcard.numero} />}
                    <span className={`status-tag ${getStatusClass(g.estado)}`}>{g.estado}</span>
                    <EstadoGps imei={g.imei} estados={estados} />
                  </div>
                  <VehiculoDeEquipo vehiculo={g.vehiculo} compacto />
                </div>
              </div>

              <div className="entity-actions" style={{ alignItems: 'center' }}>
                <button className="btn-icon" title="Ver historial" aria-label="Ver historial" onClick={() => setHistorial(g)}><Clock size={18} /></button>
                <button className="btn-icon" aria-label="Editar GPS" onClick={() => handleOpenEdit(g)}><Pencil size={18} /></button>
                <button className="btn-icon danger" aria-label="Eliminar GPS" onClick={() => handleDelete(g.id)}><Trash2 size={18} /></button>
              </div>
            </div>
          ))
        )}
      </div>
      <Paginacion paginado={pagina} />

      <Drawer isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} title={editingItem ? 'Editar GPS' : 'Nuevo GPS'}>
        <GpsForm key={editingItem?.id ?? 'nuevo'} onSubmit={handleSubmit} initialValues={editingItem || undefined} />
      </Drawer>

      <Drawer isOpen={historial !== null} onClose={() => setHistorial(null)} title={historial ? `Historial del GPS ${historial.imei}` : ''}>
        {historial && <HistorialDeGps key={historial.id} gpsId={historial.id} />}
      </Drawer>
    </div>
  );
};

export default Gps;
