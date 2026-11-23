'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Clock, RefreshCw, Satellite, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { UbicacionPublica } from '@easyway/shared';
import { MapaPunto } from '../components/PanelUbicacion';
import { ErrorApi, formatearFechaHora, solicitarApi } from '../lib/api';

const SEGUNDOS_REFRESCO = 30;

function haceCuanto(iso: string | null) {
  if (!iso) return 'sin dato';
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutos < 1) return 'hace menos de 1 min';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  return horas < 48 ? `hace ${horas} h` : `hace ${Math.round(horas / 24)} días`;
}

// Página pública de un enlace compartido (p. ej. con la policía). Sin sesión: el token es la autorización.
// Se refresca sola cada 30 s; muestra el vehículo y sus fotos, nunca los datos del dueño.
const UbicacionCompartida: React.FC<{ token: string }> = ({ token }) => {
  const [datos, setDatos] = useState<UbicacionPublica | null>(null);
  const [invalido, setInvalido] = useState(false);
  const [error, setError] = useState('');
  const [ampliada, setAmpliada] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await solicitarApi<UbicacionPublica>(`/publico/ubicacion/${encodeURIComponent(token)}`));
      setError('');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 404) setInvalido(true);
      else setError('No se pudo actualizar; se reintentará en unos segundos.');
    }
  }, [token]);

  useEffect(() => {
    void cargar();
    const intervalo = setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, SEGUNDOS_REFRESCO * 1000);
    return () => clearInterval(intervalo);
  }, [cargar]);
  useEffect(() => { if (invalido) setDatos(null); }, [invalido]);

  const v = datos?.vehiculo;
  const descripcion = v ? [v.marca, v.modelo, v.año].filter(Boolean).join(' ') || 'Vehículo' : '';
  return (
    <main className="compartida">
      <header className="compartida-marca">
        <img src="/iconos/icono.svg" alt="" width={32} height={32} />
        <span>Easyway GPS</span>
      </header>

      {invalido ? (
        <section className="compartida-tarjeta compartida-invalida">
          <ShieldAlert size={40} />
          <h1>Enlace no disponible</h1>
          <p>Este enlace caducó o fue revocado. Pide uno nuevo a Easyway GPS.</p>
        </section>
      ) : !datos || !v ? (
        <section className="compartida-tarjeta"><p>Cargando ubicación…</p></section>
      ) : (
        <>
          <section className="compartida-tarjeta">
            <h1>Ubicación del vehículo</h1>
            <div className="ficha-policia">
              <span className="ficha-placa">{v.placa || 'SIN PLACA'}</span>
              <div className="ficha-datos">
                <strong>{descripcion}</strong>
                <span>{[v.color && `Color: ${v.color}`, `Tipo: ${v.tipo}`].filter(Boolean).join(' · ')}</span>
                {v.chasis && <span>Chasis: {v.chasis}</span>}
              </div>
            </div>
          </section>

          <section className="compartida-tarjeta">
            {datos.posicion ? (
              <>
                <div className="vehicle-tags">
                  <span className={`status-tag ${datos.posicion.en_linea ? 'status-green' : 'status-gray'}`}>
                    <Satellite size={13} /> {datos.posicion.en_linea ? 'En línea' : 'Sin señal ahora'}
                  </span>
                  {datos.posicion.velocidad !== null && <span className="vehicle-tag">{datos.posicion.velocidad} km/h</span>}
                  <span className="vehicle-tag"><Clock size={13} /> Posición {haceCuanto(datos.posicion.ultima_posicion_at)} ({formatearFechaHora(datos.posicion.ultima_posicion_at)})</span>
                </div>
                <MapaPunto lat={datos.posicion.lat} lon={datos.posicion.lon} titulo={`Ubicación del vehículo ${v.placa || descripcion}`} />
              </>
            ) : (
              <p className="aviso-campo"><TriangleAlert size={16} /> {datos.aviso ?? 'La posición no está disponible en este momento.'}</p>
            )}
            {error && <p className="aviso-campo aviso-error"><TriangleAlert size={16} /> {error}</p>}
            <p className="compartida-pie">
              <RefreshCw size={13} /> Se actualiza cada {SEGUNDOS_REFRESCO} s · Consultado {formatearFechaHora(datos.consultado_at)} · Válido hasta {formatearFechaHora(datos.expira_at)}
            </p>
          </section>

          {datos.fotos.length > 0 && (
            <section className="compartida-tarjeta">
              <h2>Fotos del vehículo</h2>
              <div className="compartida-fotos">
                {datos.fotos.map((url, i) => (
                  <button key={`${i}-${url}`} type="button" onClick={() => setAmpliada(url)} aria-label={`Ampliar foto ${i + 1}`}>
                    <img src={url} alt={`Foto ${i + 1} del vehículo`} />
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {ampliada && (
        <div className="modal-overlay" onClick={() => setAmpliada(null)} style={{ padding: '1rem' }}>
          <img src={ampliada} alt="Foto ampliada" className="image-lightbox" />
        </div>
      )}
    </main>
  );
};

export default UbicacionCompartida;
