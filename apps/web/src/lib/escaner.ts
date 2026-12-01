/** Dígito de control Luhn de un IMEI de 15 dígitos (el último). */
export function imeiValido(imei: string) {
  if (!/^\d{15}$/.test(imei)) return false;
  let suma = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(imei[i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    suma += d;
  }
  return suma % 10 === 0;
}

/**
 * IMEI contenido en el texto de un código de barras ("354778346665717", "IMEI:354778346665717", "IMEI 1: …").
 * Prefiere una secuencia de 15 dígitos con control Luhn correcto; si no la hay, acepta 15 dígitos exactos
 * (algunas etiquetas traen IMEI sin control válido). Devuelve null si no hay ninguno.
 */
export function imeiDeCodigo(texto: string): string | null {
  const grupos = Array.from(texto.matchAll(/\d+/g), m => m[0]);
  const candidatos = grupos.filter(g => g.length === 15);
  return candidatos.find(imeiValido) ?? candidatos[0] ?? null;
}
