import type { UbicacionTelefono } from '@easyway/shared';

export type MotivoSinUbicacion = 'permiso' | 'no-disponible';
export interface LecturaUbicacion { ubicacion: UbicacionTelefono | null; motivo: MotivoSinUbicacion | null }

const seisDecimales = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Pide la posición del teléfono. Nunca falla: si no hay permiso, GPS o se agota el tiempo devuelve
 * `ubicacion: null` y el motivo; el trabajo se envía igual y el admin lo ve señalado.
 */
export function obtenerUbicacion(espera = 15_000): Promise<LecturaUbicacion> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve({ ubicacion: null, motivo: 'no-disponible' });
  return new Promise(resolver => {
    // Algunos navegadores no llaman a ningún callback si el usuario ignora el aviso de permiso.
    const limite = setTimeout(() => resolver({ ubicacion: null, motivo: 'no-disponible' }), espera + 2000);
    navigator.geolocation.getCurrentPosition(
      posicion => {
        clearTimeout(limite);
        resolver({
          ubicacion: {
            lat: seisDecimales(posicion.coords.latitude), lon: seisDecimales(posicion.coords.longitude),
            precision: Math.round(posicion.coords.accuracy), capturada_at: new Date(posicion.timestamp || Date.now()).toISOString(),
          },
          motivo: null,
        });
      },
      error => {
        clearTimeout(limite);
        resolver({ ubicacion: null, motivo: error.code === error.PERMISSION_DENIED ? 'permiso' : 'no-disponible' });
      },
      // Se acepta una lectura de hasta 1 min: la que se tomó al abrir el formulario sirve si se envía enseguida.
      { enableHighAccuracy: true, timeout: espera, maximumAge: 60_000 },
    );
  });
}
