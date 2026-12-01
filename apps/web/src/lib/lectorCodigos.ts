'use client';

// Lectura de códigos de barras en el navegador: el detector nativo (Android/Chrome) cuando lee Code 128
// y, si no, ZXing cargado bajo demanda (iPhone y el resto). Las etiquetas de los GPS usan Code 128;
// se excluyen ITF y EAN porque daban lecturas falsas (p. ej. «123456789012») con la imagen borrosa.

/** API BarcodeDetector del navegador (aún sin tipos en lib.dom). */
interface ClaseDetector {
  new (opciones: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
}
export interface Detector { detect: (fuente: CanvasImageSource) => Promise<{ rawValue: string }[]> }

const FORMATOS = ['code_128', 'code_39', 'code_93', 'qr_code', 'data_matrix'];

/** Detector nativo si el navegador lee Code 128; null en iPhone y navegadores sin la API. */
export async function detectorNativo(): Promise<Detector | null> {
  const Clase = (globalThis as unknown as { BarcodeDetector?: ClaseDetector }).BarcodeDetector;
  if (!Clase) return null;
  const formatos = (await Clase.getSupportedFormats().catch(() => [] as string[])).filter(f => FORMATOS.includes(f));
  return formatos.includes('code_128') ? new Clase({ formats: formatos }) : null;
}

/** Lector ZXing con los mismos formatos. */
export async function lectorZxing() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
  const pistas = new Map<import('@zxing/library').DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX]],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  return new BrowserMultiFormatReader(pistas, { delayBetweenScanAttempts: 100 });
}

// ZXing solo lee códigos casi horizontales: se prueban varios giros de la imagen.
const GIROS_FOTO = [0, -6, 6, -12, 12, -18, 18, -25, 25];
export const GIROS_VIDEO = [0, -10, 10];

type LectorZxing = Awaited<ReturnType<typeof lectorZxing>>;

/** Texto del primer código que ZXing encuentra en la fuente reducida a `lado` px y girada; null si ninguno. */
export function leerConGiros(lector: LectorZxing, fuente: CanvasImageSource, ancho: number, alto: number, lado: number, giros: number[], lienzo = document.createElement('canvas')): string | null {
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  const w = Math.round(ancho * escala);
  const h = Math.round(alto * escala);
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  if (!ctx || !w || !h) return null;
  for (const giro of giros) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((giro * Math.PI) / 180);
    ctx.drawImage(fuente, -w / 2, -h / 2, w, h);
    try { return lector.decodeFromCanvas(lienzo).getText(); } catch { /* sigue con otro giro */ }
  }
  return null;
}

/**
 * Textos de los códigos encontrados en una foto (tomada con la cámara del teléfono o elegida de la galería).
 * Devuelve [] si no se encontró ninguno.
 */
export async function leerFoto(archivo: Blob): Promise<string[]> {
  const imagen = await createImageBitmap(archivo);
  try {
    const nativo = await detectorNativo();
    if (nativo) {
      const codigos = await nativo.detect(imagen).catch(() => []);
      if (codigos.length) return codigos.map(c => c.rawValue);
    }
    const lector = await lectorZxing();
    for (const lado of [1600, 1000]) {
      const texto = leerConGiros(lector, imagen, imagen.width, imagen.height, lado, GIROS_FOTO);
      if (texto) return [texto];
    }
    return [];
  } finally {
    imagen.close();
  }
}

/** Capacidades extra de la cámara (Chrome/Android): zoom y linterna. */
export interface CapacidadesCamara { zoom?: { min: number; max: number; step: number }; torch?: boolean }

export function capacidadesDe(pista: MediaStreamTrack): CapacidadesCamara {
  const caps = (pista.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step?: number }; torch?: boolean };
  return {
    zoom: caps.zoom && caps.zoom.max > caps.zoom.min ? { min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1 } : undefined,
    torch: caps.torch === true,
  };
}

/** Aplica ajustes avanzados sin fallar si el teléfono no los admite. */
export async function ajustarCamara(pista: MediaStreamTrack, ajustes: { zoom?: number; torch?: boolean; focusMode?: string }) {
  await pista.applyConstraints({ advanced: [ajustes as MediaTrackConstraintSet] }).catch(() => undefined);
}
