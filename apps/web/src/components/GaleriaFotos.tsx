import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { FOTOS_MAXIMAS_POR_TRABAJO, FOTOS_MAXIMAS_POR_VEHICULO, TAMANO_MAXIMO_FOTO, type FotoVehiculo } from '@easyway/shared';
import { mensajeError, solicitarApi } from '../lib/api';
import { ErrorFoto, prepararFoto } from '../lib/imagenes';

// Fotos de un vehículo o de un trabajo de campo, en almacenamiento privado. Cada operación se guarda al momento;
// las URL son temporales (10 min) y se renuevan al volver a abrir la galería.
// En la galería del vehículo, las fotos tomadas con un trabajo se muestran pero no cuentan en su límite.
const GaleriaFotos: React.FC<{ vehiculoId?: number; trabajoId?: number; titulo?: string }> = ({ vehiculoId, trabajoId, titulo }) => {
  const [fotos, setFotos] = useState<FotoVehiculo[]>([]);
  // null mientras llega la lista; así no se muestra «0 fotos» antes de tiempo.
  const [cargada, setCargada] = useState(false);
  // Fotos cuya imagen ya se descargó (antes se ve un recuadro de carga).
  const [descargadas, setDescargadas] = useState<Set<number>>(() => new Set());
  const [subiendo, setSubiendo] = useState(0);
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const archivoRef = useRef<HTMLInputElement>(null);
  const camaraRef = useRef<HTMLInputElement>(null);
  const deTrabajo = trabajoId !== undefined;
  const ruta = deTrabajo ? `/fotos/trabajo/${trabajoId}` : `/fotos?vehiculo_id=${vehiculoId}`;
  const maximo = deTrabajo ? FOTOS_MAXIMAS_POR_TRABAJO : FOTOS_MAXIMAS_POR_VEHICULO;

  const cargar = useCallback(async () => {
    try { setFotos(await solicitarApi<FotoVehiculo[]>(ruta)); }
    catch (error) { toast.error(mensajeError(error, 'No se pudieron cargar las fotos')); }
    finally { setCargada(true); }
  }, [ruta]);

  useEffect(() => { void cargar(); }, [cargar]);

  // En la galería del vehículo solo cuentan para el límite las fotos subidas aquí, no las de trabajos de campo.
  const ocupadas = deTrabajo ? fotos.length : fotos.filter(f => !f.trabajo_id).length;
  const deTrabajos = fotos.length - ocupadas;

  const subir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const elegidos = Array.from(e.target.files ?? []);
    e.target.value = '';
    const disponibles = maximo - ocupadas - subiendo;
    if (elegidos.length > disponibles) toast.error(`Solo puedes agregar ${Math.max(disponibles, 0)} foto(s) más (máximo ${maximo}).`);
    let guardadas = 0;
    // En serie: el servidor bloquea el vehículo o el trabajo durante cada subida para respetar el límite.
    for (const original of elegidos.slice(0, Math.max(disponibles, 0))) {
      setSubiendo(n => n + 1);
      try {
        const archivo = await prepararFoto(original);
        const formulario = new FormData();
        if (!deTrabajo) formulario.set('vehiculo_id', String(vehiculoId));
        formulario.set('archivo', archivo);
        const nueva = await solicitarApi<FotoVehiculo>(deTrabajo ? ruta : '/fotos', { cuerpo: formulario });
        setFotos(actuales => [...actuales, nueva]);
        guardadas++;
      } catch (error) {
        toast.error(error instanceof ErrorFoto ? error.message : mensajeError(error, `No se pudo subir ${original.name}`));
      } finally {
        setSubiendo(n => n - 1);
      }
    }
    if (guardadas) toast.success(guardadas === 1 ? 'Foto guardada' : `${guardadas} fotos guardadas`);
  };

  const borrar = async (foto: FotoVehiculo) => {
    if (!window.confirm('¿Eliminar esta foto?')) return;
    try {
      await solicitarApi(`/fotos/${foto.id}`, { metodo: 'DELETE' });
      setFotos(actuales => actuales.filter(f => f.id !== foto.id));
      toast.success('Foto eliminada');
    } catch (error) { toast.error(mensajeError(error, 'No se pudo eliminar la foto')); }
  };

  const puedeAgregar = ocupadas + subiendo < maximo;

  return (
    <div className="form-group">
      <label className="form-label">
        {titulo ?? (deTrabajo ? 'Fotos del trabajo' : 'Fotos del vehículo')} — {cargada ? `${ocupadas}/${maximo}` : 'cargando…'}
      </label>
      {cargada && deTrabajos > 0 && (
        <p className="galeria-nota">{deTrabajos === 1 ? '1 foto viene' : `${deTrabajos} fotos vienen`} de trabajos de campo y no cuentan en el límite de {maximo}.</p>
      )}

      <div className="vehicle-images-grid">
        {!cargada && [0, 1, 2].map(i => <div key={`cargando-${i}`} className="vehicle-image-preview foto-cargando" aria-hidden="true" />)}
        {fotos.map(foto => (
          <div key={foto.id} className={`vehicle-image-preview${descargadas.has(foto.id) ? '' : ' foto-cargando'}`} onClick={() => setAmpliada(foto.url)}>
            <img src={foto.url} loading="lazy" decoding="async"
              onLoad={() => setDescargadas(previas => new Set(previas).add(foto.id))}
              onError={() => setDescargadas(previas => new Set(previas).add(foto.id))}
              alt={`${deTrabajo ? 'Foto del trabajo' : 'Foto del vehículo'}${foto.autor ? ` subida por ${foto.autor}` : ''}${foto.trabajo_id ? ' (trabajo de campo)' : ''}`} />
            {!deTrabajo && foto.trabajo_id && <span className="foto-origen">Trabajo</span>}
            {foto.propia && (
              <button type="button" className="vehicle-image-remove" aria-label="Eliminar foto"
                onClick={e => { e.stopPropagation(); void borrar(foto); }}>
                <X size={14} />
              </button>
            )}
          </div>
        ))}
        {Array.from({ length: subiendo }, (_, i) => (
          <div key={`subiendo-${i}`} className="vehicle-image-preview" style={{ display: 'grid', placeItems: 'center' }}>
            <Loader2 size={20} className="girando" aria-label="Subiendo foto" />
          </div>
        ))}
      </div>

      {cargada && puedeAgregar && (
        <div className="vehicle-image-actions">
          <button type="button" className="vehicle-action-btn" onClick={() => camaraRef.current?.click()}>
            <Camera size={16} /> Tomar foto
          </button>
          <button type="button" className="vehicle-action-btn" onClick={() => archivoRef.current?.click()}>
            <Upload size={16} /> Adjuntar
          </button>
        </div>
      )}
      <input ref={archivoRef} type="file" accept="image/*" multiple hidden onChange={subir} data-testid="subir-fotos" />
      <input ref={camaraRef} type="file" accept="image/*" capture="environment" hidden onChange={subir} />

      {cargada && fotos.length === 0 && !subiendo && (
        <p style={{ fontSize: '0.8rem', color: '#9ca3af', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          <ImageIcon size={12} /> Sin fotos todavía. JPG, PNG o WebP de hasta {TAMANO_MAXIMO_FOTO / 1024 / 1024} MB.
        </p>
      )}

      {ampliada && createPortal(
        <div className="modal-overlay" onClick={() => setAmpliada(null)} style={{ padding: '1rem', zIndex: 9999 }}>
          <img src={ampliada} alt="Vista completa" className="image-lightbox" onClick={e => e.stopPropagation()} />
          <button className="btn-icon danger" aria-label="Cerrar vista"
            style={{ position: 'absolute', top: '1.5rem', right: '1.5rem', background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '0.5rem', borderRadius: '50%' }}
            onClick={() => setAmpliada(null)}>
            <X size={24} />
          </button>
        </div>,
        document.body
      )}
    </div>
  );
};

export default GaleriaFotos;
