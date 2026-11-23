import { useEffect, useState } from 'react';

export const POR_PAGINA = 20;

export interface Paginado<T> {
  visibles: T[];
  pagina: number;
  paginas: number;
  cantidad: number;
  porPagina: number;
  irA: (pagina: number) => void;
}

/**
 * Paginado en pantalla: los datos se cargan una vez y se muestran de 20 en 20; búsquedas y filtros
 * siguen trabajando sobre la lista completa. Al cambiar la cantidad (p. ej. al filtrar) vuelve a la página 1.
 */
export function usePaginado<T>(lista: T[], porPagina = POR_PAGINA): Paginado<T> {
  const [pagina, setPagina] = useState(1);
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pagina, paginas);
  useEffect(() => { setPagina(1); }, [lista.length]);
  return {
    visibles: lista.slice((actual - 1) * porPagina, actual * porPagina),
    pagina: actual, paginas, cantidad: lista.length, porPagina,
    irA: p => setPagina(Math.min(Math.max(1, p), paginas)),
  };
}
