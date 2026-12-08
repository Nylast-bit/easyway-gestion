import React, { useEffect, useState } from 'react';
import type { VehiculoFila } from '@easyway/shared';
import { Plus, Pencil, Trash2, Car, Camera, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import Link from 'next/link';
import Drawer from '../components/Drawer';
import { rutaCliente } from '../lib/vehiculoEquipo';
import VehicleForm, { type DatosFormularioVehiculo } from '../components/VehicleForm';
import PanelUbicacion from '../components/PanelUbicacion';
import EstadoGps from '../components/EstadoGps';
import { useEstadosGps } from '../lib/estadosGps';
import { mensajeError, solicitarApi } from '../lib/api';
import Paginacion from '../components/Paginacion';
import { EnlaceGps, EnlaceSim } from '../components/EnlacesEquipo';
import { usePaginado } from '../lib/paginado';

const Vehicles: React.FC = () => {
  const [vehicles, setVehicles] = useState<VehiculoFila[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehiculoFila | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Vehículo pedido por enlace (?vehiculo=ID desde GPS o Simcards): se muestra solo él y se abre.
  const [soloId, setSoloId] = useState<number | null>(null);
  const [ubicacionDe, setUbicacionDe] = useState<VehiculoFila | null>(null);
  const estados = useEstadosGps();

  const fetchVehicles = async () => {
    try { setVehicles(await solicitarApi<VehiculoFila[]>('/vehiculos')); }
    catch (error) { toast.error(mensajeError(error, 'Error al cargar vehículos')); }
  };

  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('vehiculo'));
    if (Number.isInteger(id) && id > 0) setSoloId(id);
    fetchVehicles();
  }, []);

  // Al llegar la lista, el vehículo del enlace se abre una sola vez.
  const abiertoPorEnlace = React.useRef(false);
  useEffect(() => {
    if (soloId === null || abiertoPorEnlace.current) return;
    const v = vehicles.find(x => x.id === soloId);
    if (v) { abiertoPorEnlace.current = true; setUbicacionDe(v); }
  }, [soloId, vehicles]);

  const verTodos = () => {
    setSoloId(null);
    window.history.replaceState(null, '', '/vehicles');
  };

  const handleOpenAdd = () => { setEditingVehicle(null); setIsDrawerOpen(true); };
  const handleOpenEdit = (v: VehiculoFila) => { setEditingVehicle(v); setIsDrawerOpen(true); };

  // La API rechaza borrar vehículos con historial (instalaciones, GPS o fotos) para no perder trazabilidad.
  const handleDelete = async (v: VehiculoFila) => {
    if (!window.confirm(`¿Eliminar el vehículo ${v.placa || v.marca || ''}?`)) return;
    try {
      await solicitarApi(`/vehiculos/${v.id}`, { metodo: 'DELETE' });
      toast.success('Vehículo eliminado');
      fetchVehicles();
    } catch (error) { toast.error(mensajeError(error, 'Error al eliminar')); }
  };

  // Datos y cambio de GPS se guardan en una sola transacción en la API.
  const handleSubmit = async (formData: DatosFormularioVehiculo) => {
    setIsSubmitting(true);
    try {
      if (editingVehicle) await solicitarApi(`/vehiculos/${editingVehicle.id}`, { metodo: 'PUT', cuerpo: formData });
      else await solicitarApi('/vehiculos', { cuerpo: formData });
      toast.success(editingVehicle ? 'Vehículo actualizado' : 'Vehículo agregado');
      setIsDrawerOpen(false);
      fetchVehicles();
    } catch (error) {
      toast.error(mensajeError(error, 'No se pudo guardar'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Búsqueda por dueño, placa, marca/modelo, chasis o IMEI: en un robo hay que encontrar el vehículo rápido.
  const termino = searchTerm.trim().toLowerCase();
  const filteredVehicles = vehicles.filter(v => (soloId === null || v.id === soloId) &&
    [v.cliente_nombre, v.placa, v.marca, v.modelo, v.chasis, v.gps?.imei].some(campo => (campo || '').toLowerCase().includes(termino))
  );

  const pagina = usePaginado(filteredVehicles);
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>Vehículos</h1>
        <button className="btn-primary" onClick={handleOpenAdd}>
          <Plus size={18} /> Agregar
        </button>
      </div>

      <input
        type="text"
        placeholder="Buscar por dueño, placa, marca, chasis o IMEI..."
        className="form-input"
        style={{ marginBottom: '1.5rem', maxWidth: '400px' }}
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
      />

      {soloId !== null && (
        <p className="aviso-campo aviso-filtro">Mostrando solo el vehículo del enlace.{' '}
          <button type="button" className="login-enlace" onClick={verTodos}>Ver todos los vehículos</button></p>
      )}

      <div>
        {filteredVehicles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#6b7280' }}>
            <Car size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>No se encontraron vehículos.</p>
          </div>
        ) : (
          pagina.visibles.map(v => (
            <div key={v.id} className="vehicle-card">
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                {/* La lista no descarga fotos: se ven al entrar al vehículo (Ubicación y fotos). */}
                <button type="button" className="vehiculo-icono" onClick={() => setUbicacionDe(v)}
                  aria-label={v.imagenes ? `Ver ${v.imagenes} foto(s) y ubicación` : 'Ver ubicación'}>
                  <Car size={24} />
                  {v.imagenes > 0 && <span className="vehiculo-icono-fotos"><Camera size={11} /> {v.imagenes}</span>}
                </button>

                <div style={{ flex: 1 }}>
                  <div className="vehicle-header">
                    <span className="vehicle-title">{v.marca} {v.modelo}</span>
                    {v.año && <span className="vehicle-year">{v.año}</span>}
                  </div>
                  <div className="vehicle-owner">Dueño: <Link href={rutaCliente(v.cliente_id)} className="enlace-discreto">{v.cliente_nombre}</Link></div>
                  <div className="vehicle-tags">
                    {v.placa && <span className="vehicle-tag">Placa: {v.placa}</span>}
                    <span className="vehicle-tag">Color: {v.color || 'N/A'}</span>
                    {v.gps && <EnlaceGps imei={v.gps.imei} />}
                    {v.gps?.sim && <EnlaceSim numero={v.gps.sim} />}
                    <EstadoGps imei={v.gps?.imei} estados={estados} />
                  </div>
                </div>
              </div>
              <div className="entity-actions">
                <button className="btn-icon" aria-label="Ubicación y fotos" title="Ubicación y fotos" onClick={() => setUbicacionDe(v)}>
                  <MapPin size={18} />
                </button>
                <button className="btn-icon" aria-label="Editar vehículo" onClick={() => handleOpenEdit(v)}>
                  <Pencil size={18} />
                </button>
                <button className="btn-icon danger" aria-label="Eliminar vehículo" onClick={() => handleDelete(v)}>
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <Paginacion paginado={pagina} />

      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => { if (isSubmitting) return; setIsDrawerOpen(false); fetchVehicles(); }}
        title={editingVehicle ? 'Editar Vehículo' : 'Nuevo Vehículo'}
      >
        <VehicleForm
          key={editingVehicle?.id ?? 'nuevo'}
          onSubmit={handleSubmit}
          initialValues={editingVehicle || undefined}
          enviando={isSubmitting}
        />
      </Drawer>

      <Drawer ancho="amplio" isOpen={ubicacionDe !== null} onClose={() => { setUbicacionDe(null); fetchVehicles(); }}
        title={ubicacionDe ? `Ubicación y fotos · ${ubicacionDe.placa || [ubicacionDe.marca, ubicacionDe.modelo].filter(Boolean).join(' ') || 'Vehículo'}` : ''}>
        {ubicacionDe && <PanelUbicacion key={ubicacionDe.id} vehiculo={ubicacionDe} />}
      </Drawer>

    </div>
  );
};

export default Vehicles;
