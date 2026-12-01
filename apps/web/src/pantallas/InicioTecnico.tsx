import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ClipboardList, Satellite, Wallet, Plus, Clock } from 'lucide-react';
import type { PanelTecnico } from '@easyway/shared';
import { formatearDinero, mensajeError, solicitarApi } from '../lib/api';
import { useSesion } from '../lib/sesion';

// Primera pantalla del técnico: cuántas instalaciones lleva, cuántos GPS ha puesto y cuánto se le ha pagado.
const InicioTecnico: React.FC = () => {
  const usuario = useSesion();
  const [panel, setPanel] = useState<PanelTecnico | null>(null);

  useEffect(() => {
    solicitarApi<PanelTecnico>('/campo/panel').then(setPanel).catch(error => toast.error(mensajeError(error, 'No se pudo cargar tu resumen')));
  }, []);

  const nombre = usuario?.nombre.split(/\s+/)[0] ?? '';
  return (
    <div className="inicio-tecnico">
      <div className="cabecera-pagina">
        <h1 style={{ fontSize: '1.5rem', fontWeight: '700' }}>Hola{nombre ? `, ${nombre}` : ''}</h1>
        <div className="cabecera-acciones">
          <Link href="/field" className="btn-primary"><Plus size={18} /> Registrar trabajo</Link>
        </div>
      </div>

      <div className="stats-grid panel-tecnico">
        <Link href="/installations" className="stat-card stat-enlace">
          <div className="stat-icon"><ClipboardList size={24} /></div>
          <h3>{panel?.instalaciones ?? '—'}</h3>
          <p>Instalaciones totales</p>
          {panel && <small className="stat-detalle">{panel.instalaciones_mes} este mes</small>}
        </Link>
        <div className="stat-card">
          <div className="stat-icon"><Satellite size={24} /></div>
          <h3>{panel?.gps_asignados ?? '—'}</h3>
          <p>GPS asignados</p>
          <small className="stat-detalle">Equipos que has instalado</small>
        </div>
        <div className="stat-card stat-dinero">
          <div className="stat-icon"><Wallet size={24} /></div>
          <h3>{panel ? formatearDinero(panel.pagado) : '—'}</h3>
          <p>Dinero pagado</p>
          {panel && <small className="stat-detalle">{formatearDinero(panel.pendiente_pago)} pendiente de pago</small>}
        </div>
      </div>

      {panel && panel.pendientes_aprobacion > 0 && (
        <Link href="/field" className="aviso-campo aviso-pendientes">
          <Clock size={18} />
          <span>{panel.pendientes_aprobacion === 1 ? 'Tienes 1 trabajo esperando aprobación' : `Tienes ${panel.pendientes_aprobacion} trabajos esperando aprobación`}</span>
        </Link>
      )}
    </div>
  );
};

export default InicioTecnico;
