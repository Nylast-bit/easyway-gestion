import React from 'react';
import Link from 'next/link';
import BotonCopiar from './BotonCopiar';
import { useSesion } from '../lib/sesion';
import { rutaGps, rutaSim } from '../lib/vehiculoEquipo';

// Etiquetas de GPS y SIM que llevan a su pantalla (solo admin: el técnico no tiene acceso a GPS ni Simcards),
// cada una con su botón para copiar el IMEI o el teléfono.
interface Props { etiqueta?: string; className?: string }

export const EnlaceGps: React.FC<Props & { imei: string }> = ({ imei, etiqueta = 'GPS: ', className = 'vehicle-tag' }) => {
  const esTecnico = useSesion()?.rol === 'tecnico';
  return (
    <span className="etiqueta-copiable">
      {esTecnico ? <span className={className}>{etiqueta}{imei}</span>
        : <Link href={rutaGps(imei)} className={`${className} etiqueta-enlace`} title="Ver este GPS">{etiqueta}{imei}</Link>}
      <BotonCopiar valor={imei} que="IMEI" />
    </span>
  );
};

export const EnlaceSim: React.FC<Props & { numero: string }> = ({ numero, etiqueta = 'SIM: ', className = 'vehicle-tag' }) => {
  const esTecnico = useSesion()?.rol === 'tecnico';
  return (
    <span className="etiqueta-copiable">
      {esTecnico ? <span className={className}>{etiqueta}{numero}</span>
        : <Link href={rutaSim(numero)} className={`${className} etiqueta-enlace`} title="Ver esta simcard">{etiqueta}{numero}</Link>}
      <BotonCopiar valor={numero} que="teléfono" />
    </span>
  );
};
