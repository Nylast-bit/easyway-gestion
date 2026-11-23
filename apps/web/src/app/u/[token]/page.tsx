import type { Metadata } from 'next';
import UbicacionCompartida from '../../../pantallas/UbicacionCompartida';

// Enlace público para compartir la ubicación de un vehículo: fuera del portal y sin sesión (ver proxy.ts).
// oxlint-disable-next-line react/only-export-components -- exportación requerida por Next.js App Router
export const metadata: Metadata = {
  title: 'Ubicación del vehículo · Easyway GPS',
  // Que no lo indexen buscadores y que el token no viaje como referrer a los mapas externos.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Pagina({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <UbicacionCompartida token={token} />;
}
