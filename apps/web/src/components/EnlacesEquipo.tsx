import React from 'react';
import Link from 'next/link';
import { useSesion } from '../lib/sesion';
import { rutaGps, rutaSim } from '../lib/vehiculoEquipo';

// Etiquetas de GPS y SIM que llevan a su pantalla (solo admin: el técnico no tiene acceso a GPS ni Simcards).
interface Props { etiqueta?: string; className?: string }

export const EnlaceGps: React.FC<Props & { imei: string }> = ({ imei, etiqueta = 'GPS: ', className = 'vehicle-tag' }) => {
  const esTecnico = useSesion()?.rol === 'tecnico';
  if (esTecnico) return <span className={className}>{etiqueta}{imei}</span>;
  return <Link href={rutaGps(imei)} className={`${className} etiqueta-enlace`} title="Ver este GPS">{etiqueta}{imei}</Link>;
};

export const EnlaceSim: React.FC<Props & { numero: string }> = ({ numero, etiqueta = 'SIM: ', className = 'vehicle-tag' }) => {
  const esTecnico = useSesion()?.rol === 'tecnico';
  if (esTecnico) return <span className={className}>{etiqueta}{numero}</span>;
  return <Link href={rutaSim(numero)} className={`${className} etiqueta-enlace`} title="Ver esta simcard">{etiqueta}{numero}</Link>;
};
