import { useState } from 'react';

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
  // Ajuste durante el render (no en un efecto): un efecto podía ejecutarse tarde y devolver a la página 1
  // justo después de que el usuario pulsara "Siguiente".
  const [cantidadAnterior, setCantidadAnterior] = useState(lista.length);
  let pedida = pagina;
  if (cantidadAnterior !== lista.length) {
    setCantidadAnterior(lista.length);
    setPagina(1);
    pedida = 1;
  }
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pedida, paginas);
  return {
    visibles: lista.slice((actual - 1) * porPagina, actual * porPagina),
    pagina: actual, paginas, cantidad: lista.length, porPagina,
    irA: p => setPagina(Math.min(Math.max(1, p), paginas)),
  };
}
