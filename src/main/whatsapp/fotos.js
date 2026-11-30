// src/main/whatsapp/fotos.js
// Fotos de producto: nombres de archivo seguros, tamaño final y cómo se arma la respuesta del bot con foto. Módulo puro.

// Las fotos se guardan con un nombre generado por Emissary; nada que venga de afuera decide una ruta del disco
export const NOMBRE_FOTO = /^[0-9a-f]{32}\.jpg$/;
export const esNombreFoto = (nombre) => typeof nombre === 'string' && NOMBRE_FOTO.test(nombre);

export const LADO_MAXIMO = 1280;
export const PIE_MAXIMO = 1000; // WhatsApp admite 1.024 caracteres de pie de foto: se deja margen

/** Reduce manteniendo la proporción; si ya cabe, no se toca. */
export function tamanoFinal(ancho, alto, max = LADO_MAXIMO) {
  const lado = Math.max(ancho, alto);
  if (lado <= max) return { width: ancho, height: alto };
  const k = max / lado;
  return { width: Math.max(1, Math.round(ancho * k)), height: Math.max(1, Math.round(alto * k)) };
}

/**
 * Respuestas del bot para un producto: la foto con el detalle como pie. Si el detalle no cabe en el pie,
 * la foto va con el nombre y el detalle sale completo en un segundo mensaje.
 * Cada respuesta es un texto o { text, image }.
 */
export function respuestasConFoto(item, texto) {
  if (!esNombreFoto(item?.imagen)) return [texto];
  if (texto.length <= PIE_MAXIMO) return [{ text: texto, image: item.imagen }];
  return [{ text: `*${item.nombre}*`, image: item.imagen }, texto];
}
