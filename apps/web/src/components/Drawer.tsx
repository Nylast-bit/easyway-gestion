import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** "amplio" para paneles con mapa o mucha información (ubicación, aprobaciones). */
  ancho?: 'normal' | 'amplio';
}

// Modal centrado (antes panel lateral): aprovecha el ancho de la pantalla. En el teléfono ocupa toda la pantalla.
// Se conserva el nombre y las clases drawer-* porque lo usan todas las pantallas.
const Drawer: React.FC<DrawerProps> = ({ isOpen, onClose, title, children, ancho = 'normal' }) => {
  // Estado local para la animación de salida sin que parpadee el fondo.
  const [isVisible, setIsVisible] = useState(isOpen);

  useEffect(() => {
    if (isOpen) setIsVisible(true);
  }, [isOpen]);

  // Escape cierra; mientras está abierto la página de fondo no se desplaza.
  useEffect(() => {
    if (!isOpen) return;
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const desplazamiento = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', alPulsar);
    return () => { window.removeEventListener('keydown', alPulsar); document.body.style.overflow = desplazamiento; };
  }, [isOpen, onClose]);

  const handleTransitionEnd = (e: React.TransitionEvent) => {
    if (e.target === e.currentTarget && !isOpen) setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div className={`drawer-overlay ${isOpen ? 'open' : ''}`} onClick={onClose}>
      <div
        className={`drawer-panel ${ancho === 'amplio' ? 'drawer-amplio' : ''} ${isOpen ? 'open' : ''}`}
        role="dialog" aria-modal="true" aria-label={title}
        onClick={e => e.stopPropagation()}
        onTransitionEnd={handleTransitionEnd}
      >
        <div className="drawer-header">
          <h2 style={{ fontSize: '1.25rem', fontWeight: '700' }}>{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="drawer-content">
          {children}
        </div>
      </div>
    </div>
  );
};

export default Drawer;
