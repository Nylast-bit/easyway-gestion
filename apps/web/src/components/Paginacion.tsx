import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Paginado } from '../lib/paginado';

// Controles de página bajo cada lista; no se muestran si todo cabe en una página.
const Paginacion = <T,>({ paginado }: { paginado: Paginado<T> }) => {
  const { pagina, paginas, cantidad, porPagina, irA } = paginado;
  const ref = useRef<HTMLElement>(null);
  if (paginas <= 1) return null;
  // Al cambiar de página se vuelve al inicio de la pantalla para leer desde la primera fila.
  const ir = (p: number) => {
    irA(p);
    requestAnimationFrame(() => ref.current?.parentElement?.scrollIntoView?.({ block: 'start' }));
  };
  const desde = (pagina - 1) * porPagina + 1;
  const hasta = Math.min(pagina * porPagina, cantidad);
  return (
    <nav ref={ref} className="paginacion" aria-label="Paginación">
      <button type="button" className="btn-secondary" onClick={() => ir(pagina - 1)} disabled={pagina === 1} aria-label="Página anterior">
        <ChevronLeft size={16} /> Anterior
      </button>
      <span>{desde}–{hasta} de {cantidad} · Página {pagina} de {paginas}</span>
      <button type="button" className="btn-secondary" onClick={() => ir(pagina + 1)} disabled={pagina === paginas} aria-label="Página siguiente">
        Siguiente <ChevronRight size={16} />
      </button>
    </nav>
  );
};

export default Paginacion;
