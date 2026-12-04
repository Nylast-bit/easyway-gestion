'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Flashlight, FlashlightOff, ImageUp, Keyboard, SwitchCamera, X } from 'lucide-react';
import { imeiDeCodigo } from '../lib/escaner';
import { GIROS_VIDEO, ajustarCamara, capacidadesDe, detectorNativo, leerConGiros, leerFoto, lectorZxing, type CapacidadesCamara } from '../lib/lectorCodigos';

interface Props {
  titulo?: string;
  onLeido: (valor: string) => void;
  onCerrar: () => void;
}

type Estado = { tipo: 'iniciando' } | { tipo: 'escaneando' } | { tipo: 'leyendo_foto' } | { tipo: 'error'; mensaje: string };

const mensajeCamara = (error: unknown) => {
  const nombre = error instanceof DOMException ? error.name : '';
  if (nombre === 'NotAllowedError') return 'El teléfono no dio permiso para la cámara. Usa «Tomar foto» o «Subir foto», o actívalo en los ajustes del navegador.';
  if (nombre === 'NotFoundError') return 'No se encontró ninguna cámara. Usa «Subir foto» o escribe el número.';
  return 'No se pudo abrir la cámara aquí. Usa «Tomar foto», «Subir foto» o escribe el número.';
};

// Escáner a pantalla completa, como la cámara del teléfono: vídeo en alta resolución con enfoque continuo,
// zoom y linterna si el teléfono los ofrece, y «Tomar foto» que abre la cámara nativa (mejor enfoque) y lee
// el código de la foto. Se abre sobre el formulario; Esc lo cierra sin cerrar el modal de debajo.
const EscanerCodigo: React.FC<Props> = ({ titulo = 'Escanear IMEI', onLeido, onCerrar }) => {
  const video = useRef<HTMLVideoElement>(null);
  const foto = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const pista = useRef<MediaStreamTrack | null>(null);
  const terminado = useRef(false);
  const [estado, setEstado] = useState<Estado>({ tipo: 'iniciando' });
  const [aviso, setAviso] = useState('');
  const [capacidades, setCapacidades] = useState<CapacidadesCamara>({});
  const [zoom, setZoom] = useState(1);
  const [linterna, setLinterna] = useState(false);
  const [camaras, setCamaras] = useState<MediaDeviceInfo[]>([]);
  const [camara, setCamara] = useState<string | null>(null);
  const leido = useRef(onLeido);
  leido.current = onLeido;

  // Devuelve true si el texto traía un IMEI (y lo entrega); si no, avisa de lo leído y sigue buscando.
  const procesar = useCallback((texto: string) => {
    if (terminado.current) return true;
    const imei = imeiDeCodigo(texto);
    if (!imei) { setAviso(`Se leyó «${texto.slice(0, 40)}», que no es un IMEI de 15 dígitos. Apunta al código que está junto a «IMEI».`); return false; }
    terminado.current = true;
    navigator.vibrate?.(120);
    leido.current(imei);
    return true;
  }, []);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    document.addEventListener('keydown', alPulsar, true);
    return () => document.removeEventListener('keydown', alPulsar, true);
  }, [onCerrar]);

  // Cámara en vivo; se reinicia al cambiar de cámara.
  useEffect(() => {
    let activo = true;
    let flujo: MediaStream | null = null;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setEstado({ tipo: 'error', mensaje: mensajeCamara(null) }); return; }
      try {
        setEstado({ tipo: 'iniciando' });
        flujo = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(camara ? { deviceId: { exact: camara } } : { facingMode: { ideal: 'environment' } }),
            width: { ideal: 1920 }, height: { ideal: 1080 },
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          },
        });
        if (!activo || !video.current) { flujo.getTracks().forEach(p => p.stop()); return; }
        const actual = flujo.getVideoTracks()[0];
        pista.current = actual;
        const caps = capacidadesDe(actual);
        setCapacidades(caps);
        setLinterna(false);
        // Un poco de zoom permite alejar el teléfono y que la etiqueta quede enfocada.
        const zoomInicial = caps.zoom ? Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.5)) : 1;
        setZoom(zoomInicial);
        if (caps.zoom) void ajustarCamara(actual, { zoom: zoomInicial });
        // Tras el permiso ya se conocen las cámaras traseras (para el botón de cambiar).
        void navigator.mediaDevices.enumerateDevices().then(lista => {
          if (activo) setCamaras(lista.filter(d => d.kind === 'videoinput' && !/front|frontal|user/i.test(d.label)));
        }).catch(() => undefined);

        const nativo = await detectorNativo();
        if (!activo) return;
        if (nativo) {
          video.current.srcObject = flujo;
          await video.current.play().catch(() => undefined);
          setEstado({ tipo: 'escaneando' });
          const ciclo = async () => {
            if (!activo || !video.current || terminado.current) return;
            try {
              if (video.current.readyState >= 2) for (const codigo of await nativo.detect(video.current)) if (procesar(codigo.rawValue)) return;
            } catch { /* fotograma sin datos todavía */ }
            if (activo) temporizador = setTimeout(() => void ciclo(), 120);
          };
          void ciclo();
          return;
        }
        // iPhone y demás: ZXing sobre fotogramas del vídeo, con giros para tolerar la inclinación.
        const lector = await lectorZxing();
        if (!activo) return;
        video.current.srcObject = flujo;
        await video.current.play().catch(() => undefined);
        setEstado({ tipo: 'escaneando' });
        const lienzo = document.createElement('canvas');
        const cicloZxing = () => {
          const v = video.current;
          if (!activo || !v || terminado.current) return;
          if (v.readyState >= 2 && v.videoWidth) {
            const texto = leerConGiros(lector, v, v.videoWidth, v.videoHeight, 1280, GIROS_VIDEO, lienzo);
            if (texto && procesar(texto)) return;
          }
          temporizador = setTimeout(cicloZxing, 150);
        };
        cicloZxing();
      } catch (error) {
        if (activo) setEstado({ tipo: 'error', mensaje: mensajeCamara(error) });
      }
    })();

    return () => {
      activo = false;
      clearTimeout(temporizador);
      flujo?.getTracks().forEach(p => p.stop());
      pista.current = null;
    };
  }, [camara, procesar]);

  const cambiarZoom = (valor: number) => {
    setZoom(valor);
    if (pista.current) void ajustarCamara(pista.current, { zoom: valor });
  };

  const alternarLinterna = () => {
    const siguiente = !linterna;
    setLinterna(siguiente);
    if (pista.current) void ajustarCamara(pista.current, { torch: siguiente });
  };

  const cambiarCamara = () => {
    if (camaras.length < 2) return;
    const actual = pista.current?.getSettings().deviceId ?? camara;
    const indice = camaras.findIndex(c => c.deviceId === actual);
    setCamara(camaras[(indice + 1) % camaras.length].deviceId);
  };

  // Tocar la imagen vuelve a enfocar (en los teléfonos que lo permiten).
  const enfocar = () => {
    const actual = pista.current;
    if (!actual) return;
    void ajustarCamara(actual, { focusMode: 'single-shot' }).then(() => ajustarCamara(actual, { focusMode: 'continuous' }));
  };

  const alElegirFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    const anterior = estado;
    setEstado({ tipo: 'leyendo_foto' });
    setAviso('');
    try {
      const textos = await leerFoto(archivo);
      if (textos.some(procesar)) return;
      if (!textos.length) setAviso('No se encontró el código en la foto. Usa una foto más cerca, con buena luz y con el código derecho.');
    } catch {
      setAviso('No se pudo leer la foto. Prueba otra vez o escribe el número.');
    }
    setEstado(anterior.tipo === 'leyendo_foto' ? { tipo: 'escaneando' } : anterior);
  };

  const ayuda = estado.tipo === 'iniciando' ? 'Abriendo la cámara… Si el teléfono pregunta, toca «Permitir».'
    : estado.tipo === 'leyendo_foto' ? 'Buscando el código en la foto…'
    : estado.tipo === 'error' ? estado.mensaje
    : 'Pon el código de barras dentro del recuadro. Si se ve borroso, aleja un poco el teléfono o toca la imagen para enfocar.';

  return createPortal(
    <div className="escaner-pantalla" role="dialog" aria-modal="true" aria-label={titulo}>
      <video ref={video} className="escaner-camara" muted playsInline autoPlay onClick={enfocar} />
      {estado.tipo !== 'error' && <div className="escaner-guia" aria-hidden="true" />}

      <div className="escaner-superior">
        <h2>{titulo}</h2>
        <button type="button" className="escaner-boton-redondo" onClick={onCerrar} aria-label="Cerrar escáner"><X size={22} /></button>
      </div>

      <div className="escaner-inferior">
        <p className={estado.tipo === 'error' ? 'escaner-texto escaner-error' : 'escaner-texto'} role="status">{ayuda}</p>
        {aviso && <p className="escaner-texto escaner-aviso">{aviso}</p>}

        {capacidades.zoom && estado.tipo === 'escaneando' && (
          <label className="escaner-zoom">
            <span>Zoom {zoom.toFixed(1)}×</span>
            <input type="range" min={capacidades.zoom.min} max={Math.min(capacidades.zoom.max, 8)} step={capacidades.zoom.step}
              value={zoom} onChange={e => cambiarZoom(Number(e.target.value))} />
          </label>
        )}

        <div className="escaner-acciones">
          {capacidades.torch && (
            <button type="button" className="escaner-boton" onClick={alternarLinterna} aria-pressed={linterna}>
              {linterna ? <FlashlightOff size={20} /> : <Flashlight size={20} />} Linterna
            </button>
          )}
          {camaras.length > 1 && (
            <button type="button" className="escaner-boton" onClick={cambiarCamara}><SwitchCamera size={20} /> Cambiar cámara</button>
          )}
          <button type="button" className="escaner-boton escaner-principal escaner-mitad" onClick={() => foto.current?.click()} disabled={estado.tipo === 'leyendo_foto'}>
            <Camera size={20} /> Tomar foto
          </button>
          <button type="button" className="escaner-boton escaner-principal escaner-mitad" onClick={() => galeria.current?.click()} disabled={estado.tipo === 'leyendo_foto'}>
            <ImageUp size={20} /> Subir foto
          </button>
          <button type="button" className="escaner-boton escaner-ancho" onClick={onCerrar}><Keyboard size={20} /> Escribir a mano</button>
        </div>
        <input ref={foto} type="file" accept="image/*" capture="environment" hidden onChange={e => void alElegirFoto(e)} data-testid="foto-escaner" />
        {/* Sin capture: abre la galería (o los archivos en la PC) para leer el código de una foto ya tomada. */}
        <input ref={galeria} type="file" accept="image/*" hidden onChange={e => void alElegirFoto(e)} data-testid="galeria-escaner" />
      </div>
    </div>,
    document.body,
  );
};

export default EscanerCodigo;
