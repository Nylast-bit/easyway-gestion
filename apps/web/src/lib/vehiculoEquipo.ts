import type { VehiculoDeEquipo } from '@easyway/shared';

export const describirVehiculo = (v: Pick<VehiculoDeEquipo, 'marca' | 'modelo' | 'placa'>) =>
  `${[v.marca, v.modelo].filter(Boolean).join(' ') || 'Vehículo'} (${v.placa || 'S/P'})`;

/** Enlace que abre el vehículo en su pantalla (con ubicación y fotos). */
export const rutaVehiculo = (id: number) => `/vehicles?vehiculo=${id}`;

/** Enlace que abre la ficha del cliente (vehículos, GPS y SIM). */
export const rutaCliente = (id: number) => `/clients?cliente=${id}`;
