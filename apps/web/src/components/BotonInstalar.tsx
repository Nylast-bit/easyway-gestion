import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Download, MoreVertical, Share, SquarePlus } from 'lucide-react';
import Drawer from './Drawer';
import { instalarApp, useEstadoInstalacion } from '../lib/pwa';

// "Descargar app": instala el portal como aplicación (PWA). Está en la cabecera de todas las pantallas y en el login.
// Con el diálogo nativo disponible (Android/Chrome) lo abre; en iPhone y otros navegadores explica los pasos.
// variante "cabecera": compacto (en el teléfono solo el icono); "login": ancho completo.
const BotonInstalar: React.FC<{ variante?: 'normal' | 'cabecera' | 'login' }> = ({ variante = 'normal' }) => {
  const estado = useEstadoInstalacion();
  const [ayuda, setAyuda] = useState(false);
  if (estado === 'instalada') return null;

  const pulsar = async () => {
    if (estado !== 'disponible') return setAyuda(true);
    if (await instalarApp()) toast.success('App instalada: búscala en tu pantalla de inicio');
  };
  const seguro = typeof window === 'undefined' || window.isSecureContext;

  return (
    <>
      <button type="button" className={`btn-instalar btn-instalar-${variante}`} onClick={pulsar} aria-label="Descargar app" title="Instalar Easyway GPS en este dispositivo">
        <Download size={18} /> <span className="btn-instalar-texto">{variante === 'login' ? 'Descargar la app en tu teléfono' : 'Descargar app'}</span>
      </button>
      <Drawer isOpen={ayuda} onClose={() => setAyuda(false)} title="Instalar la app">
        <div className="instalar-ayuda">
          <img src="/iconos/icono-192.png" alt="" width={64} height={64} />
          <p>Instala <strong>Easyway GPS</strong> en tu teléfono para abrirla desde la pantalla de inicio, a pantalla completa, y registrar tus trabajos más rápido.</p>
          {estado === 'ios' ? (
            <ol>
              <li>Abre esta página en <strong>Safari</strong>.</li>
              <li>Toca <Share size={16} aria-label="Compartir" /> <strong>Compartir</strong> en la barra inferior.</li>
              <li>Elige <SquarePlus size={16} aria-hidden="true" /> <strong>Añadir a pantalla de inicio</strong> y luego <strong>Añadir</strong>.</li>
            </ol>
          ) : (
            <ol>
              <li>Abre esta página en <strong>Chrome</strong> (Android) o en Edge.</li>
              <li>Toca el menú <MoreVertical size={16} aria-label="Menú" /> del navegador.</li>
              <li>Elige <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.</li>
            </ol>
          )}
          {!seguro && <p className="instalar-aviso">Para instalarla, entra por la dirección segura del portal (https://…). En una dirección de red local sin https el navegador no permite instalar.</p>}
        </div>
      </Drawer>
    </>
  );
};

export default BotonInstalar;
