// src/main/util/fotos.js
// Guarda las fotos de producto: las reduce a JPEG ligero en la carpeta de datos y devuelve un nombre generado por Emissary.
import { nativeImage } from 'electron';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { UPLOADS_DIR } from './paths.js';
import { esNombreFoto, tamanoFinal } from '../whatsapp/fotos.js';

const MAX_ORIGEN = 25 * 1024 * 1024;
const carpeta = () => path.join(UPLOADS_DIR(), 'productos');

/** Ruta en disco de una foto, o null si el nombre no es uno de los que genera Emissary. */
export const rutaFoto = (nombre) => (esNombreFoto(nombre) ? path.join(carpeta(), nombre) : null);

// Un PNG con transparencia pasaría a JPEG con fondo negro: se pone sobre blanco
function sobreBlanco(img) {
  const { width, height } = img.getSize();
  const px = img.toBitmap(); // BGRA
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a === 255) continue;
    for (let c = 0; c < 3; c++) px[i + c] = Math.round((px[i + c] * a + 255 * (255 - a)) / 255);
    px[i + 3] = 255;
  }
  return nativeImage.createFromBitmap(px, { width, height });
}

export function guardarFoto(origen) {
  if (statSync(origen).size > MAX_ORIGEN) throw new Error('La foto pesa demasiado (máximo 25 MB)');
  const img = nativeImage.createFromPath(origen);
  if (img.isEmpty()) throw new Error('No se pudo leer la foto. Usa un archivo JPG o PNG.');
  const { width, height } = img.getSize();
  const destino = tamanoFinal(width, height);
  const reducida = destino.width === width ? img : img.resize({ ...destino, quality: 'best' });
  const nombre = `${randomBytes(16).toString('hex')}.jpg`;
  mkdirSync(carpeta(), { recursive: true });
  writeFileSync(path.join(carpeta(), nombre), sobreBlanco(reducida).toJPEG(82));
  return nombre;
}

export function borrarFoto(nombre) {
  const ruta = rutaFoto(nombre);
  if (ruta) rmSync(ruta, { force: true });
}

const miniaturas = new Map();
/** Imagen pequeña (data URL) para mostrar en la lista del catálogo. */
export function miniatura(nombre) {
  const ruta = rutaFoto(nombre);
  if (!ruta) return '';
  if (!miniaturas.has(nombre)) {
    const img = nativeImage.createFromPath(ruta);
    miniaturas.set(nombre, img.isEmpty() ? '' : `data:image/jpeg;base64,${img.resize({ width: 240 }).toJPEG(70).toString('base64')}`);
  }
  return miniaturas.get(nombre);
}

/** Borra las fotos que ningún producto usa (quedan al cambiar de foto sin guardar o al reemplazar el catálogo). */
export function limpiarFotosSinUso(enUso) {
  let archivos = [];
  try { archivos = readdirSync(carpeta()); } catch { return 0; }
  const usadas = new Set(enUso);
  const sobran = archivos.filter((f) => esNombreFoto(f) && !usadas.has(f));
  for (const f of sobran) rmSync(path.join(carpeta(), f), { force: true });
  return sobran.length;
}
