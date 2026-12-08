import React from 'react';
import Link from 'next/link';
import { Car, User } from 'lucide-react';
import type { VehiculoDeEquipo as Vehiculo } from '@easyway/shared';
import { describirVehiculo, rutaCliente, rutaVehiculo } from '../lib/vehiculoEquipo';
import BotonCopiar from './BotonCopiar';

// Dónde está un equipo y quién lo tiene: vehículo (enlace) y cliente con su teléfono.
const VehiculoDeEquipo: React.FC<{ vehiculo: Vehiculo | null; compacto?: boolean }> = ({ vehiculo, compacto }) => {
  if (!vehiculo) return compacto ? null : <span className="equipo-sin-vehiculo">Sin vehículo</span>;
  return (
    <span className="equipo-vehiculo">
      <Link href={rutaVehiculo(vehiculo.id)} className="equipo-enlace" title="Abrir el vehículo">
        <Car size={14} aria-hidden="true" /> {describirVehiculo(vehiculo)}
      </Link>
      <Link href={rutaCliente(vehiculo.cliente_id)} className="equipo-cliente" title="Abrir la ficha del cliente">
        <User size={14} aria-hidden="true" /> {vehiculo.cliente_nombre}{vehiculo.cliente_telefono ? ` · ${vehiculo.cliente_telefono}` : ''}
      </Link>
      {vehiculo.cliente_telefono && <BotonCopiar valor={vehiculo.cliente_telefono} que="teléfono" />}
    </span>
  );
};

export default VehiculoDeEquipo;
