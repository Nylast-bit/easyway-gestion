// Dibujo sobre fotos (resaltar una parte): lápiz, flecha, círculo y cuadrado sin relleno, en un color.
// Los trazos se guardan en coordenadas de la imagen, así se ven igual en pantalla y en la foto final.

export type Herramienta = 'lapiz' | 'flecha' | 'circulo' | 'cuadrado';
export type Punto = [number, number];

export type Trazo =
  | { tipo: 'lapiz'; color: string; grosor: number; puntos: Punto[] }
  | { tipo: 'flecha' | 'circulo' | 'cuadrado'; color: string; grosor: number; desde: Punto; hasta: Punto };

/** Colores rápidos, como en el editor de WhatsApp. */
export const COLORES = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#f97316', '#ffffff', '#111827'];

/** Grosores relativos al lado mayor de la foto: fino, medio y grueso. */
export const GROSORES = { fino: 0.004, medio: 0.008, grueso: 0.014 } as const;
export type Grosor = keyof typeof GROSORES;

/** Grosor en píxeles de la imagen (mínimo 2 px). */
export const grosorEnImagen = (grosor: Grosor, ancho: number, alto: number) => Math.max(2, Math.round(Math.max(ancho, alto) * GROSORES[grosor]));

/** Los dos extremos de la punta de una flecha que va de `desde` a `hasta`. */
export function puntasFlecha(desde: Punto, hasta: Punto, grosor: number): [Punto, Punto] {
  const angulo = Math.atan2(hasta[1] - desde[1], hasta[0] - desde[0]);
  const largo = Math.max(grosor * 4, 14);
  const abertura = Math.PI / 7;
  return [
    [hasta[0] - largo * Math.cos(angulo - abertura), hasta[1] - largo * Math.sin(angulo - abertura)],
    [hasta[0] - largo * Math.cos(angulo + abertura), hasta[1] - largo * Math.sin(angulo + abertura)],
  ];
}

/** Dibuja los trazos en un contexto cuyo sistema está en coordenadas de la imagen multiplicadas por `escala`. */
export function dibujarTrazos(ctx: CanvasRenderingContext2D, trazos: Trazo[], escala: number) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const t of trazos) {
    ctx.strokeStyle = t.color;
    ctx.lineWidth = t.grosor * escala;
    ctx.beginPath();
    if (t.tipo === 'lapiz') {
      const [primero, ...resto] = t.puntos;
      if (!primero) continue;
      ctx.moveTo(primero[0] * escala, primero[1] * escala);
      // Un toque sin movimiento deja un punto.
      if (!resto.length) ctx.lineTo(primero[0] * escala + 0.01, primero[1] * escala);
      for (const [x, y] of resto) ctx.lineTo(x * escala, y * escala);
    } else {
      const [x1, y1] = [t.desde[0] * escala, t.desde[1] * escala];
      const [x2, y2] = [t.hasta[0] * escala, t.hasta[1] * escala];
      if (t.tipo === 'cuadrado') ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      else if (t.tipo === 'circulo') ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
      else {
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        for (const [px, py] of puntasFlecha(t.desde, t.hasta, t.grosor)) {
          ctx.moveTo(x2, y2);
          ctx.lineTo(px * escala, py * escala);
        }
      }
    }
    ctx.stroke();
  }
}
