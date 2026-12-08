import React, { useEffect, useState } from 'react';
import type { AsignacionHistorial, HistorialGps, PeriodoVehiculo } from '@easyway/shared';
import { formatearFecha, mensajeError, solicitarApi } from '../lib/api';
import Link from 'next/link';
import VehiculoDeEquipo from './VehiculoDeEquipo';
import BotonCopiar from './BotonCopiar';
import { rutaGps, rutaSim } from '../lib/vehiculoEquipo';

const Periodo: React.FC<{ inicio: string; fin: string | null; activo: string; cerrado: string }> = ({ inicio, fin, activo, cerrado }) => (
  <p className="historial-periodo">
    Desde {formatearFecha(inicio)}{' '}
    {fin ? <span className="status-tag status-gray">{cerrado} el {formatearFecha(fin)}</span> : <span className="status-tag status-green">{activo}</span>}
  </p>
);

const ListaVehiculos: React.FC<{ periodos: PeriodoVehiculo[]; vacio: string }> = ({ periodos, vacio }) => (
  periodos.length === 0 ? <p className="historial-vacio">{vacio}</p> : (
    <ul className="historial-lista">
      {periodos.map((p, i) => (
        <li key={`${p.vehiculo.id}-${p.fecha_inicio}-${i}`} className={p.fecha_fin ? 'historial-item cerrado' : 'historial-item'}>
          <VehiculoDeEquipo vehiculo={p.vehiculo} />
          <Periodo inicio={p.fecha_inicio} fin={p.fecha_fin} activo="Lo tiene ahora" cerrado="Retirado" />
        </li>
      ))}
    </ul>
  )
);

function useHistorial<T>(ruta: string) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    solicitarApi<T>(ruta).then(d => { if (vigente) setDatos(d); }).catch(e => { if (vigente) setError(mensajeError(e, 'No se pudo cargar el historial')); });
    return () => { vigente = false; };
  }, [ruta]);
  return { datos, error };
}

// Historial de una SIM: cada GPS en que estuvo y, en ese tiempo, en qué vehículos y de qué clientes.
export const HistorialSimcard: React.FC<{ simcardId: number }> = ({ simcardId }) => {
  const { datos, error } = useHistorial<AsignacionHistorial[]>(`/simcards/${simcardId}/historial`);
  if (error) return <p className="importacion-error">{error}</p>;
  if (!datos) return <p className="historial-vacio">Cargando historial…</p>;
  if (!datos.length) return <p className="historial-vacio">Esta simcard no tiene asignaciones registradas.</p>;
  return (
    <ol className="historial-bloques">
      {datos.map((a, i) => (
        <li key={`${a.gps.id}-${a.fecha_inicio}-${i}`} className={a.fecha_fin ? 'historial-bloque cerrado' : 'historial-bloque'}>
          <h3>GPS <Link href={rutaGps(a.gps.imei)} className="equipo-enlace">{a.gps.imei}</Link> <BotonCopiar valor={a.gps.imei} que="IMEI" />{a.gps.modelo ? ` · ${a.gps.modelo}` : ''}</h3>
          <Periodo inicio={a.fecha_inicio} fin={a.fecha_fin} activo="Asignación activa" cerrado="Retirada" />
          <h4>Vehículos y clientes en ese tiempo</h4>
          <ListaVehiculos periodos={a.vehiculos} vacio="El GPS no estuvo en ningún vehículo mientras tuvo esta SIM." />
        </li>
      ))}
    </ol>
  );
};

// Historial de un GPS: vehículos y clientes que lo tuvieron, SIM y trabajos registrados.
export const HistorialDeGps: React.FC<{ gpsId: number }> = ({ gpsId }) => {
  const { datos, error } = useHistorial<HistorialGps>(`/gps/${gpsId}/historial`);
  if (error) return <p className="importacion-error">{error}</p>;
  if (!datos) return <p className="historial-vacio">Cargando historial…</p>;
  return (
    <div className="historial-secciones">
      <section>
        <h3>Vehículos y clientes</h3>
        <ListaVehiculos periodos={datos.vehiculos} vacio="Este GPS no ha estado en ningún vehículo." />
      </section>
      <section>
        <h3>Simcards</h3>
        {datos.simcards.length === 0 ? <p className="historial-vacio">Sin simcards registradas.</p> : (
          <ul className="historial-lista">
            {datos.simcards.map((s, i) => (
              <li key={`${s.simcard.id}-${s.fecha_inicio}-${i}`} className={s.fecha_fin ? 'historial-item cerrado' : 'historial-item'}>
                <strong>SIM <Link href={rutaSim(s.simcard.numero)} className="equipo-enlace">{s.simcard.numero}</Link> <BotonCopiar valor={s.simcard.numero} que="teléfono" /></strong>
                <Periodo inicio={s.fecha_inicio} fin={s.fecha_fin} activo="Asignación activa" cerrado="Retirada" />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>Trabajos registrados</h3>
        {datos.instalaciones.length === 0 ? <p className="historial-vacio">Sin trabajos registrados con este GPS.</p> : (
          <ul className="historial-lista">
            {datos.instalaciones.map(t => (
              <li key={t.id} className="historial-item">
                <strong>{t.tipo} · {formatearFecha(t.fecha)}</strong>
                <span className="historial-detalle">{t.cliente_nombre ?? 'Sin cliente'} · Técnico: {t.tecnico_nombre ?? 'N/A'} · {t.estado}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
