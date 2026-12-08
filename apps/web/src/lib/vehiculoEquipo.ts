import type { VehiculoDeEquipo } from '@easyway/shared';

export const describirVehiculo = (v: Pick<VehiculoDeEquipo, 'marca' | 'modelo' | 'placa'>) =>
  `${[v.marca, v.modelo].filter(Boolean).join(' ') || 'Vehículo'} (${v.placa || 'S/P'})`;

/** Enlace que abre el vehículo en su pantalla (con ubicación y fotos). */
export const rutaVehiculo = (id: number) => `/vehicles?vehiculo=${id}`;

/** Enlace que abre la ficha del cliente (vehículos, GPS y SIM). */
export const rutaCliente = (id: number) => `/clients?cliente=${id}`;

/** Enlace que abre la pantalla GPS mostrando solo ese equipo. */
export const rutaGps = (imei: string) => `/gps?imei=${encodeURIComponent(imei)}`;

/** Enlace que abre la pantalla Simcards mostrando solo esa SIM. */
export const rutaSim = (numero: string) => `/simcards?sim=${encodeURIComponent(numero)}`;

/** Texto que llega por enlace (?imei=… en GPS, ?sim=… en Simcards); null si no hay. */
export function parametroDeEnlace(nombre: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(nombre)?.trim() || null;
}
