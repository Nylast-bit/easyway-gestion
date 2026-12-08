import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import toast from 'react-hot-toast';

/** Qué se copia: cambia el texto del botón y del aviso. */
export type QueCopiar = 'IMEI' | 'teléfono';

// Botón pequeño para copiar UN valor (un IMEI o un teléfono). Cada valor lleva su propio botón.
// No dispara el clic de la tarjeta o el enlace que lo rodea.
const BotonCopiar: React.FC<{ valor: string; que: QueCopiar }> = ({ valor, que }) => {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 1500);
    return () => clearTimeout(t);
  }, [copiado]);

  const copiar = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      toast.success(que === 'IMEI' ? 'IMEI copiado' : 'Teléfono copiado');
    } catch {
      window.prompt(`Copia el ${que}:`, valor);
    }
  };

  return (
    <button type="button" className={`boton-copiar${copiado ? ' copiado' : ''}`} onClick={e => void copiar(e)}
      aria-label={`Copiar ${que} ${valor}`} title={`Copiar ${que}`}>
      {copiado ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
};

export default BotonCopiar;
