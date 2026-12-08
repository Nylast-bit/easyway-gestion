import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera, Car, Cpu, Mail, Pencil, Phone, Satellite, StickyNote, Wrench, IdCard } from 'lucide-react';
import { fechaEnRD, type FichaCliente as Ficha } from '@easyway/shared';
import EstadoGps from './EstadoGps';
import BotonCopiar from './BotonCopiar';
import { useEstadosGps } from '../lib/estadosGps';
import { cumpleVencimiento } from '../lib/filtrosEquipos';
import { describirVehiculo, rutaGps, rutaSim, rutaVehiculo } from '../lib/vehiculoEquipo';
import { formatearFecha, formatearVencimiento, mensajeError, solicitarApi } from '../lib/api';

/** Clase de color para una fecha de vencimiento: rojo vencido, amarillo este mes. */
function claseVencimiento(fecha: string | null, hoy: string) {
  if (cumpleVencimiento(fecha, 'vencidos', '', hoy)) return 'status-red';
  if (cumpleVencimiento(fecha, 'este_mes', '', hoy)) return 'status-yellow';
  return 'status-gray';
}

// Todo lo de un cliente en un solo lugar: contacto, vehículos y, de cada uno, el GPS, la SIM y su último trabajo.
const FichaCliente: React.FC<{ clienteId: number; onEditar?: () => void }> = ({ clienteId, onEditar }) => {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [error, setError] = useState('');
  const estados = useEstadosGps();

  useEffect(() => {
    let vigente = true;
    solicitarApi<Ficha>(`/clientes/${clienteId}/ficha`)
      .then(f => { if (vigente) setFicha(f); })
      .catch(e => { if (vigente) setError(mensajeError(e, 'No se pudo cargar la ficha')); });
    return () => { vigente = false; };
  }, [clienteId]);

  if (error) return <p className="importacion-error">{error}</p>;
  if (!ficha) return <p className="historial-vacio">Cargando ficha…</p>;

  const { cliente, vehiculos } = ficha;
  const hoy = fechaEnRD();
  const fechas = vehiculos.flatMap(v => [v.gps?.fecha_vencimiento ?? null, v.simcard?.fecha_vencimiento ?? null].filter((f): f is string => f !== null));
  const conGps = vehiculos.filter(v => v.gps).length;
  const conSim = vehiculos.filter(v => v.simcard).length;
  const vencidos = fechas.filter(f => cumpleVencimiento(f, 'vencidos', '', hoy)).length;
  const esteMes = fechas.filter(f => cumpleVencimiento(f, 'este_mes', '', hoy)).length;

  return (
    <div className="ficha-cliente">
      {onEditar && (
        <div className="ficha-acciones">
          <button type="button" className="btn-secondary" onClick={onEditar}><Pencil size={16} /> Editar datos del cliente</button>
        </div>
      )}
      <section className="ficha-contacto">
        <div className="ficha-contacto-datos">
          {cliente.tipo === 'Empresa' && <span className="status-tag status-gray">Empresa</span>}
          <span><Phone size={15} aria-hidden="true" /> {cliente.telefono ? <><a href={`tel:${cliente.telefono}`}>{cliente.telefono}</a> <BotonCopiar valor={cliente.telefono} que="teléfono" /></> : 'Sin teléfono'}</span>
          <span><Mail size={15} aria-hidden="true" /> {cliente.correo ? <a href={`mailto:${cliente.correo}`}>{cliente.correo}</a> : 'Sin correo'}</span>
          {cliente.documento && <span><IdCard size={15} aria-hidden="true" /> Cédula/RNC: {cliente.documento}</span>}
        </div>
        {cliente.notas && <p className="ficha-notas"><StickyNote size={15} aria-hidden="true" /> {cliente.notas}</p>}
      </section>

      <div className="ficha-resumen" aria-label="Resumen del cliente">
        <div><strong>{vehiculos.length}</strong><small>Vehículos</small></div>
        <div><strong>{conGps}</strong><small>GPS</small></div>
        <div><strong>{conSim}</strong><small>Simcards</small></div>
        <div className={vencidos ? 'ficha-alerta-roja' : ''}><strong>{vencidos}</strong><small>Vencidos</small></div>
        <div className={esteMes ? 'ficha-alerta-amarilla' : ''}><strong>{esteMes}</strong><small>Vencen este mes</small></div>
      </div>

      {vehiculos.length === 0 ? <p className="historial-vacio">Este cliente no tiene vehículos registrados.</p> : (
        <ul className="ficha-vehiculos">
          {vehiculos.map(v => (
            <li key={v.id} className="ficha-vehiculo">
              <div className="ficha-vehiculo-cabecera">
                <Link href={rutaVehiculo(v.id)} className="equipo-enlace"><Car size={16} aria-hidden="true" /> {describirVehiculo(v)}</Link>
                <span className="ficha-vehiculo-extra">
                  {[v.tipo, v.año, v.color].filter(Boolean).join(' · ')}
                  {v.imagenes > 0 && <> · <Camera size={13} aria-hidden="true" /> {v.imagenes}</>}
                </span>
              </div>
              <div className="ficha-equipos">
                <div className="ficha-equipo">
                  <span className="ficha-equipo-titulo"><Satellite size={15} aria-hidden="true" /> GPS</span>
                  {v.gps ? (
                    <>
                      <span className="ficha-equipo-numero"><Link href={rutaGps(v.gps.imei)} className="equipo-enlace">{v.gps.imei}</Link> <BotonCopiar valor={v.gps.imei} que="IMEI" />{v.gps.modelo ? ` · ${v.gps.modelo}` : ''}</span>
                      <span className="vehicle-tags">
                        <span className={`status-tag ${claseVencimiento(v.gps.fecha_vencimiento, hoy)}`}>Vence: {formatearVencimiento(v.gps.fecha_vencimiento)}</span>
                        <EstadoGps imei={v.gps.imei} estados={estados} />
                      </span>
                    </>
                  ) : <span className="historial-vacio">Sin GPS</span>}
                </div>
                <div className="ficha-equipo">
                  <span className="ficha-equipo-titulo"><Cpu size={15} aria-hidden="true" /> Simcard</span>
                  {v.simcard ? (
                    <>
                      <span className="ficha-equipo-numero"><Link href={rutaSim(v.simcard.numero)} className="equipo-enlace">{v.simcard.numero}</Link> <BotonCopiar valor={v.simcard.numero} que="teléfono" /></span>
                      <span className="vehicle-tags">
                        <span className={`status-tag ${claseVencimiento(v.simcard.fecha_vencimiento, hoy)}`}>Vence: {formatearVencimiento(v.simcard.fecha_vencimiento)}</span>
                      </span>
                    </>
                  ) : <span className="historial-vacio">Sin simcard</span>}
                </div>
              </div>
              {v.ultimo_trabajo && (
                <p className="historial-detalle ficha-trabajo">
                  <Wrench size={14} aria-hidden="true" /> Último trabajo: {v.ultimo_trabajo.tipo} · {formatearFecha(v.ultimo_trabajo.fecha)}
                  {v.ultimo_trabajo.tecnico_nombre ? ` · ${v.ultimo_trabajo.tecnico_nombre}` : ''}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default FichaCliente;
