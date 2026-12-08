import React from 'react';
import type { MapaEstados } from '../lib/estadosGps';

const DIA = 86_400_000;

function hace(iso: string) {
  const minutos = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.round(minutos / 60);
  return horas < 48 ? `${horas} h` : `${Math.round(horas / 24)} días`;
}

// Etiqueta con el estado en WhatsGPS de un IMEI: en línea, sin señal (amarillo < 3 días, rojo después) o plataforma anterior (gris).
// No muestra nada mientras carga o si WhatsGPS no está disponible.
const EstadoGps: React.FC<{ imei: string | null | undefined; estados: MapaEstados | null | undefined; prefijo?: string }> = ({ imei, estados, prefijo }) => {
  if (!imei || !estados) return null;
  const antes = prefijo ? `${prefijo}: ` : '';
  const estado = estados[imei];
  // Si no está en WhatsGPS es un equipo de la plataforma anterior: no se puede validar si está en línea.
  let clase = 'status-gray';
  let texto = 'Plataforma anterior · sin estado';
  let explicacion = 'Equipo de la plataforma anterior: no está en WhatsGPS, por eso no se puede validar si está en línea';
  if (estado) explicacion = 'Estado en WhatsGPS';
  if (estado?.en_linea) { clase = 'status-green'; texto = 'En línea'; }
  else if (estado && !estado.ultima_senal_at) texto = 'Nunca ha reportado';
  else if (estado?.ultima_senal_at) {
    clase = Date.now() - new Date(estado.ultima_senal_at).getTime() < 3 * DIA ? 'status-yellow' : 'status-red';
    texto = `Sin señal · hace ${hace(estado.ultima_senal_at)}`;
  }
  return <span className={`status-tag estado-gps ${clase}`} title={explicacion}>{antes}{texto}</span>;
};

export default EstadoGps;
