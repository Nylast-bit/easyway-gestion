import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, MapPin, Satellite, ShieldAlert, TriangleAlert } from 'lucide-react';
import { enlacesMapa, formatearDistancia, type ComprobacionInstalacion, type Semaforo, type UbicacionTelefono } from '@easyway/shared';
import { formatearFechaHora, formatearVencimiento, mensajeError, solicitarApi } from '../lib/api';

const titulos: Record<Semaforo, string> = { verde: 'Todo cuadra', amarillo: 'Revisar antes de aprobar', rojo: 'No cuadra' };
const iconos: Record<Semaforo, React.ReactNode> = {
  verde: <CheckCircle2 size={18} />, amarillo: <TriangleAlert size={18} />, rojo: <ShieldAlert size={18} />,
};

export const UbicacionTecnico: React.FC<{ ubicacion: UbicacionTelefono | null }> = ({ ubicacion }) => (ubicacion ? (
  <p className="comprobacion-linea">
    <MapPin size={15} /> Teléfono del técnico: ±{formatearDistancia(ubicacion.precision)} · {formatearFechaHora(ubicacion.capturada_at)}{' '}
    <a href={enlacesMapa(ubicacion.lat, ubicacion.lon).google} target="_blank" rel="noopener noreferrer" className="login-enlace">Ver en el mapa <ExternalLink size={13} /></a>
  </p>
) : (
  <p className="aviso-campo aviso-error"><MapPin size={16} /> El técnico envió el trabajo sin la ubicación del teléfono.</p>
));

// Semáforo de WhatsGPS para un trabajo pendiente: el admin decide; nunca se aprueba solo.
const ComprobacionWhatsGps: React.FC<{ trabajoId: number }> = ({ trabajoId }) => {
  const [resultado, setResultado] = useState<ComprobacionInstalacion | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const comprobar = async () => {
    setCargando(true);
    setError('');
    try { setResultado(await solicitarApi<ComprobacionInstalacion>(`/aprobaciones/${trabajoId}/comprobar`)); }
    catch (e) { setError(mensajeError(e, 'No se pudo comprobar en WhatsGPS')); }
    finally { setCargando(false); }
  };

  const equipo = resultado?.equipo;
  const posicion = resultado?.posicion_comparada;
  return (
    <section className="comprobacion" aria-label="Comprobación en WhatsGPS">
      <div className="comprobacion-cabecera">
        <h4><Satellite size={16} /> WhatsGPS</h4>
        <button type="button" className="btn-secondary" onClick={() => void comprobar()} disabled={cargando}>
          {cargando ? <><Loader2 size={16} className="girando" /> Consultando…</> : resultado ? 'Volver a comprobar' : 'Comprobar en WhatsGPS'}
        </button>
      </div>
      {!resultado && !error && <p className="cuenta-ayuda">Verifica que el IMEI esté en la cuenta, que reporte y que estuviera donde el técnico registró el trabajo.</p>}
      {error && <p className="aviso-campo aviso-error"><TriangleAlert size={16} /> {error}</p>}
      {resultado && (
        <>
          <p className={`comprobacion-semaforo semaforo-${resultado.semaforo}`}>{iconos[resultado.semaforo]} {titulos[resultado.semaforo]}</p>
          <ul className="comprobacion-motivos">
            {resultado.motivos.map(m => <li key={m.texto} className={`motivo-${m.nivel}`}>{m.texto}</li>)}
          </ul>
          {equipo && (
            <div className="vehicle-tags">
              <span className={`status-tag ${equipo.en_linea ? 'status-green' : 'status-gray'}`}>{equipo.en_linea ? 'En línea' : 'Fuera de línea'}</span>
              <span className="vehicle-tag">Último reporte: {formatearFechaHora(equipo.ultima_senal_at)}</span>
              <span className="vehicle-tag">Plataforma: {formatearVencimiento(equipo.vencimiento_plataforma)}</span>
              <span className="vehicle-tag">Usuario: {formatearVencimiento(equipo.vencimiento_usuario)}</span>
            </div>
          )}
          {posicion && (
            <p className="comprobacion-linea">
              <Satellite size={15} /> {posicion.origen === 'historial' ? 'GPS a la hora del registro' : 'GPS ahora'}{posicion.at ? ` (${formatearFechaHora(posicion.at)})` : ''}{' '}
              <a href={enlacesMapa(posicion.lat, posicion.lon).google} target="_blank" rel="noopener noreferrer" className="login-enlace">Ver en el mapa <ExternalLink size={13} /></a>
            </p>
          )}
        </>
      )}
    </section>
  );
};

export default ComprobacionWhatsGps;
