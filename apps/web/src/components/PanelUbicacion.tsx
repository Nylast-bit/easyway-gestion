import React, { useCallback, useEffect, useState } from 'react';
import { Copy, ExternalLink, Link2, Loader2, MapPin, MessageCircle, Navigation, RefreshCw, Satellite, TriangleAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  enlacesMapa, HORAS_ENLACE, type EnlaceUbicacionCreado, type EnlaceUbicacionFila, type UbicacionVehiculo, type VehiculoFila,
} from '@easyway/shared';
import Link from 'next/link';
import GaleriaFotos from './GaleriaFotos';
import BotonCopiar from './BotonCopiar';
import { rutaCliente, rutaGps, rutaSim } from '../lib/vehiculoEquipo';
import { formatearFechaHora, formatearVencimiento, mensajeError, solicitarApi } from '../lib/api';

const etiquetaHoras = (h: number) => (h < 24 ? `${h} hora${h === 1 ? '' : 's'}` : `${h / 24} día${h === 24 ? '' : 's'}`);
const urlEnlace = (token: string) => `${window.location.origin}/u/${token}`;

function estadoEnlace(e: EnlaceUbicacionFila) {
  if (e.revocado_at) return { texto: 'Revocado', clase: 'status-gray' };
  if (new Date(e.expira_at) <= new Date()) return { texto: 'Caducado', clase: 'status-gray' };
  return { texto: 'Activo', clase: 'status-green' };
}

/** Mapa incrustado de OpenStreetMap (sin claves) y botones para abrir el punto en Google Maps o Waze. */
export const MapaPunto: React.FC<{ lat: number; lon: number; titulo: string }> = ({ lat, lon, titulo }) => {
  const enlaces = enlacesMapa(lat, lon);
  return (
    <>
      <iframe className="mapa-ubicacion" title={titulo} src={enlaces.incrustado} loading="lazy" referrerPolicy="no-referrer" />
      <div className="ubicacion-botones">
        <a className="btn-secondary" href={enlaces.google} target="_blank" rel="noopener noreferrer"><MapPin size={16} /> Google Maps</a>
        <a className="btn-secondary" href={enlaces.waze} target="_blank" rel="noopener noreferrer"><Navigation size={16} /> Waze</a>
      </div>
    </>
  );
};

// Todo lo necesario en un robo: dónde está ahora, fotos de la placa y del vehículo, sus datos y un enlace para la policía.
const PanelUbicacion: React.FC<{ vehiculo: VehiculoFila }> = ({ vehiculo }) => {
  const [ubicacion, setUbicacion] = useState<UbicacionVehiculo | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [enlaces, setEnlaces] = useState<EnlaceUbicacionFila[]>([]);
  const [nuevo, setNuevo] = useState<EnlaceUbicacionCreado | null>(null);
  const [form, setForm] = useState({ horas: '24', motivo: '' });
  const [creando, setCreando] = useState(false);

  const consultar = useCallback(async () => {
    setCargando(true);
    setError('');
    try { setUbicacion(await solicitarApi<UbicacionVehiculo>(`/vehiculos/${vehiculo.id}/ubicacion`)); }
    catch (e) { setError(mensajeError(e, 'No se pudo consultar WhatsGPS')); }
    finally { setCargando(false); }
  }, [vehiculo.id]);

  const cargarEnlaces = useCallback(async () => {
    try { setEnlaces(await solicitarApi<EnlaceUbicacionFila[]>(`/vehiculos/${vehiculo.id}/enlaces`)); }
    catch { setEnlaces([]); }
  }, [vehiculo.id]);

  useEffect(() => {
    if (vehiculo.gps) void consultar();
    void cargarEnlaces();
  }, [vehiculo.gps, consultar, cargarEnlaces]);

  const crearEnlace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreando(true);
    try {
      setNuevo(await solicitarApi<EnlaceUbicacionCreado>(`/vehiculos/${vehiculo.id}/enlaces`, { cuerpo: { horas: Number(form.horas), motivo: form.motivo } }));
      setForm({ ...form, motivo: '' });
      void cargarEnlaces();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo crear el enlace')); }
    finally { setCreando(false); }
  };

  const revocar = async (enlace: EnlaceUbicacionFila) => {
    if (!window.confirm('¿Revocar este enlace? Quien lo tenga dejará de ver la ubicación.')) return;
    try {
      await solicitarApi(`/vehiculos/${vehiculo.id}/enlaces/${enlace.id}/revocar`, { cuerpo: {} });
      if (nuevo?.id === enlace.id) setNuevo(null);
      toast.success('Enlace revocado');
      void cargarEnlaces();
    } catch (error) { toast.error(mensajeError(error, 'No se pudo revocar')); }
  };

  const copiar = async (texto: string) => {
    try { await navigator.clipboard.writeText(texto); toast.success('Enlace copiado'); }
    catch { window.prompt('Copia el enlace:', texto); }
  };

  const descripcion = [vehiculo.marca, vehiculo.modelo, vehiculo.año, vehiculo.color].filter(Boolean).join(' · ') || 'Vehículo';
  const equipo = ubicacion?.equipo;
  const mensajeWhatsApp = nuevo
    ? `Ubicación en tiempo real del vehículo ${vehiculo.placa ? `placa ${vehiculo.placa}` : descripcion} (${descripcion}). Válido hasta ${formatearFechaHora(nuevo.expira_at)}: ${urlEnlace(nuevo.token)}`
    : '';

  return (
    <div className="panel-ubicacion">
      <div className="ficha-policia">
        <span className="ficha-placa">{vehiculo.placa || 'SIN PLACA'}</span>
        <div className="ficha-datos">
          <strong>{descripcion}</strong>
          <span>Dueño: <Link href={rutaCliente(vehiculo.cliente_id)} className="equipo-enlace" title="Abrir la ficha del cliente">{vehiculo.cliente_nombre}</Link></span>
          {vehiculo.chasis && <span>Chasis: {vehiculo.chasis}</span>}
          {vehiculo.gps && <span>GPS: <Link href={rutaGps(vehiculo.gps.imei)} className="equipo-enlace">{vehiculo.gps.imei}</Link> <BotonCopiar valor={vehiculo.gps.imei} que="IMEI" /></span>}
          {vehiculo.gps && <span>SIM: {vehiculo.gps.sim ? <><Link href={rutaSim(vehiculo.gps.sim)} className="equipo-enlace">{vehiculo.gps.sim}</Link> <BotonCopiar valor={vehiculo.gps.sim} que="teléfono" /></> : 'sin simcard'}</span>}
        </div>
      </div>

      <section className="panel-seccion panel-mapa" aria-label="Ubicación actual">
        <div className="comprobacion-cabecera">
          <h4><Satellite size={16} /> Dónde está ahora</h4>
          {vehiculo.gps && (
            <button type="button" className="btn-secondary" onClick={() => void consultar()} disabled={cargando}>
              {cargando ? <Loader2 size={16} className="girando" /> : <RefreshCw size={16} />} Actualizar
            </button>
          )}
        </div>
        {!vehiculo.gps ? <p className="cuenta-ayuda">Este vehículo no tiene un GPS instalado.</p>
          : error ? <p className="aviso-campo aviso-error"><TriangleAlert size={16} /> {error}</p>
          : !ubicacion ? <p className="cuenta-ayuda">Consultando WhatsGPS…</p>
          : !equipo ? <p className="aviso-campo"><TriangleAlert size={16} /> El GPS {ubicacion.imei} es de la plataforma anterior: no está en WhatsGPS, por eso no se puede ver su ubicación ni validar si está en línea.</p>
          : (
            <>
              <div className="vehicle-tags">
                <span className={`status-tag ${equipo.en_linea ? 'status-green' : 'status-gray'}`}>{equipo.en_linea ? 'En línea' : 'Fuera de línea'}</span>
                {equipo.velocidad !== null && <span className="vehicle-tag">{equipo.velocidad} km/h</span>}
                <span className="vehicle-tag">Posición: {formatearFechaHora(equipo.ultima_posicion_at)}</span>
                <span className="vehicle-tag">Vence plataforma: {formatearVencimiento(equipo.vencimiento_plataforma)}</span>
              </div>
              {equipo.lat !== null && equipo.lon !== null
                ? <MapaPunto lat={equipo.lat} lon={equipo.lon} titulo={`Ubicación de ${vehiculo.placa || descripcion}`} />
                : <p className="aviso-campo"><TriangleAlert size={16} /> El equipo todavía no ha reportado una posición.</p>}
            </>
          )}
      </section>

      <div className="panel-lateral">
      <section className="panel-seccion" aria-label="Compartir ubicación">
        <h4><Link2 size={16} /> Compartir ubicación en tiempo real</h4>
        <p className="cuenta-ayuda">Crea un enlace temporal (p. ej. para la policía). Muestra el mapa, la placa y las fotos; nunca los datos del dueño.</p>
        {vehiculo.gps && (
          <form onSubmit={crearEnlace} className="enlace-formulario">
            <div className="form-group">
              <label className="form-label" htmlFor="enlace-horas">Válido por</label>
              <select id="enlace-horas" className="form-select" value={form.horas} onChange={e => setForm({ ...form, horas: e.target.value })}>
                {HORAS_ENLACE.map(h => <option key={h} value={h}>{etiquetaHoras(h)}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="enlace-motivo">Motivo</label>
              <input id="enlace-motivo" className="form-input" maxLength={200} placeholder="Ej.: Robo · denuncia 1188" value={form.motivo} onChange={e => setForm({ ...form, motivo: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary enlace-crear" disabled={creando}>{creando ? 'Creando…' : 'Crear enlace'}</button>
          </form>
        )}
        {nuevo && (
          <div className="enlace-nuevo">
            <p><strong>Enlace listo.</strong> Cópialo ahora: por seguridad no se vuelve a mostrar.</p>
            <code>{urlEnlace(nuevo.token)}</code>
            <div className="ubicacion-botones">
              <button type="button" className="btn-secondary" onClick={() => void copiar(urlEnlace(nuevo.token))}><Copy size={16} /> Copiar</button>
              <a className="btn-secondary" href={`https://wa.me/?text=${encodeURIComponent(mensajeWhatsApp)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> WhatsApp</a>
              <a className="btn-secondary" href={urlEnlace(nuevo.token)} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Abrir</a>
            </div>
          </div>
        )}
        {enlaces.length > 0 && (
          <ul className="lista-enlaces">
            {enlaces.map(e => {
              const estado = estadoEnlace(e);
              return (
                <li key={e.id}>
                  <div>
                    <span className={`status-tag ${estado.clase}`}>{estado.texto}</span>{' '}
                    <span>{e.motivo || 'Sin motivo'}</span>
                    <small>Hasta {formatearFechaHora(e.expira_at)} · {e.accesos} visita(s){e.creado_por_nombre ? ` · ${e.creado_por_nombre}` : ''}</small>
                  </div>
                  {estado.texto === 'Activo' && <button type="button" className="login-enlace borrador-descartar" onClick={() => void revocar(e)}>Revocar</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <GaleriaFotos vehiculoId={vehiculo.id} titulo="Fotos de la placa y del vehículo" />
      </div>
    </div>
  );
};

export default PanelUbicacion;
