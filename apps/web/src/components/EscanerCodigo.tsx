'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { DecodeHintType } from '@zxing/library';
import { imeiDeCodigo } from '../lib/escaner';

interface Props {
  titulo?: string;
  onLeido: (valor: string) => void;
  onCerrar: () => void;
}

// API BarcodeDetector del navegador (aún sin tipos en lib.dom).
interface DetectorNativo {
  new (opciones: { formats: string[] }): { detect: (fuente: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
  getSupportedFormats: () => Promise<string[]>;
}
const FORMATOS_NATIVOS = ['code_128', 'code_39', 'code_93', 'ean_13', 'itf', 'qr_code', 'data_matrix'];

type Estado = { tipo: 'iniciando' } | { tipo: 'escaneando' } | { tipo: 'error'; mensaje: string };

// Lector de códigos de barras con la cámara trasera (ZXing: funciona en Android y iPhone, sin BarcodeDetector).
// Se abre sobre el formulario; Esc lo cierra sin cerrar el modal de debajo.
const EscanerCodigo: React.FC<Props> = ({ titulo = 'Escanear IMEI', onLeido, onCerrar }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: 'iniciando' });
  const [ultimo, setUltimo] = useState('');
  const leido = useRef(onLeido);
  leido.current = onLeido;

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    document.addEventListener('keydown', alPulsar, true);
    return () => document.removeEventListener('keydown', alPulsar, true);
  }, [onCerrar]);

  useEffect(() => {
    let activo = true;
    let detener: (() => void) | null = null;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    // Devuelve true si el texto traía un IMEI (y cierra el escáner); si no, avisa de lo leído y sigue buscando.
    const procesar = (texto: string) => {
      const imei = imeiDeCodigo(texto);
      if (!imei) { setUltimo(texto); return false; }
      activo = false;
      detener?.();
      navigator.vibrate?.(120);
      leido.current(imei);
      return true;
    };
    const restricciones: MediaStreamConstraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado({ tipo: 'error', mensaje: 'Este navegador no permite usar la cámara aquí. Escribe el número a mano.' });
        return;
      }
      try {
        // Detector nativo (Android/Chrome): rápido y lee códigos inclinados. iPhone y el resto usan ZXing.
        const Nativo = (window as unknown as { BarcodeDetector?: DetectorNativo }).BarcodeDetector;
        const formatos = Nativo ? (await Nativo.getSupportedFormats().catch(() => [] as string[])).filter(f => FORMATOS_NATIVOS.includes(f)) : [];
        if (Nativo && formatos.includes('code_128')) {
          const flujo = await navigator.mediaDevices.getUserMedia(restricciones);
          detener = () => flujo.getTracks().forEach(pista => pista.stop());
          if (!activo || !video.current) { detener(); return; }
          video.current.srcObject = flujo;
          await video.current.play().catch(() => undefined);
          const detector = new Nativo({ formats: formatos });
          setEstado({ tipo: 'escaneando' });
          const ciclo = async () => {
            if (!activo || !video.current) return;
            try {
              for (const codigo of await detector.detect(video.current)) if (procesar(codigo.rawValue)) return;
            } catch { /* fotograma sin datos todavía */ }
            if (activo) temporizador = setTimeout(() => void ciclo(), 150);
          };
          void ciclo();
          return;
        }

        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType: Pista }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        if (!activo || !video.current) return;
        const pistas = new Map<DecodeHintType, unknown>([
          [Pista.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.EAN_13, BarcodeFormat.ITF, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX]],
          [Pista.TRY_HARDER, true],
        ]);
        const lector = new BrowserMultiFormatReader(pistas, { delayBetweenScanAttempts: 120 });
        const controles = await lector.decodeFromConstraints(restricciones, video.current, resultado => {
          if (resultado && activo) procesar(resultado.getText());
        });
        detener = () => controles.stop();
        if (!activo) { detener(); return; }
        setEstado({ tipo: 'escaneando' });
      } catch (error) {
        if (!activo) return;
        const nombre = error instanceof DOMException ? error.name : '';
        setEstado({
          tipo: 'error',
          mensaje: nombre === 'NotAllowedError'
            ? 'El teléfono no dio permiso para la cámara. Actívalo en los ajustes del navegador o escribe el número a mano.'
            : nombre === 'NotFoundError' ? 'No se encontró ninguna cámara.' : 'No se pudo abrir la cámara. Escribe el número a mano.',
        });
      }
    })();
    return () => { activo = false; clearTimeout(temporizador); detener?.(); };
  }, []);

  return createPortal(
    <div className="drawer-overlay open escaner-overlay" onClick={onCerrar}>
      <div className="drawer-panel open" role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <h2 style={{ fontSize: '1.25rem', fontWeight: '700' }}>{titulo}</h2>
          <button type="button" className="btn-icon" onClick={onCerrar} aria-label="Cerrar escáner"><X size={20} /></button>
        </div>
        <div className="drawer-content">
          {estado.tipo === 'error' ? (
            <p className="aviso-campo aviso-error">{estado.mensaje}</p>
          ) : (
            <>
              <div className="escaner-video">
                <video ref={video} muted playsInline autoPlay />
                <div className="escaner-guia" aria-hidden="true" />
              </div>
              <p className="escaner-ayuda">
                {estado.tipo === 'iniciando' ? 'Abriendo la cámara… Si el teléfono pregunta, toca «Permitir».' : 'Pon el código de barras derecho (horizontal) dentro del recuadro verde y acerca el teléfono hasta que se vea nítido.'}
              </p>
              {ultimo && <p className="escaner-ayuda">Se leyó «{ultimo.slice(0, 40)}», pero no es un IMEI de 15 dígitos. Prueba con el otro código.</p>}
            </>
          )}
          <button type="button" className="btn-cancel" style={{ marginTop: '1rem', width: '100%' }} onClick={onCerrar}>Escribir a mano</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default EscanerCodigo;
