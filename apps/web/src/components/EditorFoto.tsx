'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Circle, Pencil, Square, Undo2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { COLORES, dibujarTrazos, grosorEnImagen, type Grosor, type Herramienta, type Punto, type Trazo } from '../lib/editorFoto';

interface Props {
  archivo: File;
  onGuardar: (editada: File) => void;
  onCerrar: () => void;
}

const LADO_MAXIMO = 1920;
const herramientas: { id: Herramienta; nombre: string; icono: typeof Pencil }[] = [
  { id: 'lapiz', nombre: 'Lápiz', icono: Pencil },
  { id: 'flecha', nombre: 'Flecha', icono: ArrowUpRight },
  { id: 'circulo', nombre: 'Círculo', icono: Circle },
  { id: 'cuadrado', nombre: 'Cuadrado', icono: Square },
];
const nombresColor: Record<string, string> = {
  '#ef4444': 'Rojo', '#facc15': 'Amarillo', '#22c55e': 'Verde', '#3b82f6': 'Azul', '#a855f7': 'Morado', '#f97316': 'Naranja', '#ffffff': 'Blanco', '#111827': 'Negro',
};

// Editor sencillo para resaltar algo en una foto antes de enviarla (como el de WhatsApp):
// lápiz, flecha, círculo y cuadrado sin relleno, con color y grosor; deshacer y guardar.
const EditorFoto: React.FC<Props> = ({ archivo, onGuardar, onCerrar }) => {
  const zona = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [imagen, setImagen] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState('');
  const [herramienta, setHerramienta] = useState<Herramienta>('lapiz');
  const [color, setColor] = useState(COLORES[0]);
  const [grosor, setGrosor] = useState<Grosor>('medio');
  const [trazos, setTrazos] = useState<Trazo[]>([]);
  const [actual, setActual] = useState<Trazo | null>(null);
  const [escala, setEscala] = useState(1);
  const [guardando, setGuardando] = useState(false);

  // La foto se decodifica respetando la orientación de la cámara y reducida a 1920 px (igual que al subirla).
  useEffect(() => {
    let vigente = true;
    let abierta: ImageBitmap | null = null;
    (async () => {
      try {
        const original = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
        const factor = Math.min(1, LADO_MAXIMO / Math.max(original.width, original.height));
        abierta = factor < 1
          ? await createImageBitmap(original, { resizeWidth: Math.round(original.width * factor), resizeHeight: Math.round(original.height * factor), resizeQuality: 'high' })
          : original;
        if (abierta !== original) original.close();
        if (vigente) setImagen(abierta);
      } catch {
        if (vigente) setError('No se pudo abrir esta foto para editarla. Prueba con otra o envíala sin editar.');
      }
    })();
    return () => { vigente = false; abierta?.close(); };
  }, [archivo]);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); setTrazos(t => t.slice(0, -1)); }
    };
    document.addEventListener('keydown', alPulsar, true);
    return () => document.removeEventListener('keydown', alPulsar, true);
  }, [onCerrar]);

  // La foto ocupa todo el espacio disponible sin deformarse.
  useLayoutEffect(() => {
    const caja = zona.current;
    if (!caja || !imagen) return;
    const ajustar = () => setEscala(Math.min(caja.clientWidth / imagen.width, caja.clientHeight / imagen.height) || 1);
    ajustar();
    const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(ajustar) : null;
    observador?.observe(caja);
    window.addEventListener('resize', ajustar);
    return () => { observador?.disconnect(); window.removeEventListener('resize', ajustar); };
  }, [imagen]);

  const pintar = useCallback(() => {
    const c = lienzo.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !imagen) return;
    const dpr = window.devicePixelRatio || 1;
    const ancho = Math.round(imagen.width * escala);
    const alto = Math.round(imagen.height * escala);
    if (c.width !== Math.round(ancho * dpr)) { c.width = Math.round(ancho * dpr); c.height = Math.round(alto * dpr); }
    c.style.width = `${ancho}px`;
    c.style.height = `${alto}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    dibujarTrazos(ctx, actual ? [...trazos, actual] : trazos, escala);
  }, [imagen, escala, trazos, actual]);

  useEffect(() => { pintar(); }, [pintar]);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>): Punto => {
    const caja = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - caja.left) / escala, (e.clientY - caja.top) / escala];
  };

  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imagen) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = punto(e);
    const g = grosorEnImagen(grosor, imagen.width, imagen.height);
    setActual(herramienta === 'lapiz' ? { tipo: 'lapiz', color, grosor: g, puntos: [p] } : { tipo: herramienta, color, grosor: g, desde: p, hasta: p });
  };

  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!actual) return;
    const p = punto(e);
    setActual(t => (!t ? t : t.tipo === 'lapiz' ? { ...t, puntos: [...t.puntos, p] } : { ...t, hasta: p }));
  };

  const terminar = () => {
    if (!actual) return;
    // Una figura sin arrastre (un toque) no se guarda; un toque con el lápiz deja un punto.
    const vacia = actual.tipo !== 'lapiz' && Math.hypot(actual.hasta[0] - actual.desde[0], actual.hasta[1] - actual.desde[1]) < 4;
    if (!vacia) setTrazos(t => [...t, actual]);
    setActual(null);
  };

  const guardar = async () => {
    if (!imagen) return;
    if (!trazos.length) { onCerrar(); return; }
    setGuardando(true);
    try {
      const final = document.createElement('canvas');
      final.width = imagen.width;
      final.height = imagen.height;
      const ctx = final.getContext('2d');
      if (!ctx) throw new Error('sin lienzo');
      ctx.drawImage(imagen, 0, 0);
      dibujarTrazos(ctx, trazos, 1);
      const blob = await new Promise<Blob | null>(resolver => final.toBlob(resolver, 'image/jpeg', 0.88));
      if (!blob) throw new Error('sin datos');
      onGuardar(new File([blob], archivo.name.replace(/\.[^.]+$/, '') + '-editada.jpg', { type: 'image/jpeg', lastModified: Date.now() }));
    } catch {
      toast.error('No se pudo guardar la foto editada');
      setGuardando(false);
    }
  };

  return createPortal(
    <div className="editor-foto" role="dialog" aria-modal="true" aria-label="Editar foto">
      <div className="editor-barra">
        <button type="button" className="editor-boton-redondo" onClick={onCerrar} aria-label="Cancelar edición"><X size={22} /></button>
        <h2>Editar foto</h2>
        <button type="button" className="editor-boton-redondo" onClick={() => setTrazos(t => t.slice(0, -1))} disabled={!trazos.length} aria-label="Deshacer"><Undo2 size={22} /></button>
        <button type="button" className="editor-guardar" onClick={() => void guardar()} disabled={!imagen || guardando}>
          <Check size={20} /> {guardando ? 'Guardando…' : 'Listo'}
        </button>
      </div>

      <div ref={zona} className="editor-zona">
        {error ? <p className="editor-error">{error}</p> : !imagen ? <p className="editor-error">Abriendo la foto…</p> : (
          <canvas ref={lienzo} className="editor-lienzo" aria-label="Foto: arrastra para dibujar"
            onPointerDown={empezar} onPointerMove={mover} onPointerUp={terminar} onPointerCancel={terminar} onPointerLeave={terminar} />
        )}
      </div>

      <div className="editor-controles">
        <div className="editor-herramientas" role="radiogroup" aria-label="Herramienta">
          {herramientas.map(h => (
            <button key={h.id} type="button" role="radio" aria-checked={herramienta === h.id} className={herramienta === h.id ? 'activa' : ''}
              onClick={() => setHerramienta(h.id)}>
              <h.icono size={20} /> <span>{h.nombre}</span>
            </button>
          ))}
        </div>
        <div className="editor-colores" role="radiogroup" aria-label="Color">
          {COLORES.map(c => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={nombresColor[c] ?? c}
              className={color === c ? 'activo' : ''} style={{ background: c }} onClick={() => setColor(c)} />
          ))}
          <label className={`editor-color-propio${COLORES.includes(color) ? '' : ' activo'}`} title="Otro color">
            <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="Elegir otro color" />
          </label>
          <span className="editor-separador" aria-hidden="true" />
          {(['fino', 'medio', 'grueso'] as Grosor[]).map(g => (
            <button key={g} type="button" className={`editor-grosor grosor-${g}${grosor === g ? ' activo' : ''}`} aria-pressed={grosor === g}
              aria-label={`Trazo ${g}`} onClick={() => setGrosor(g)}><span style={{ background: color }} /></button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default EditorFoto;
