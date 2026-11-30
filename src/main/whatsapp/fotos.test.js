import test from 'node:test';
import assert from 'node:assert/strict';
import { esNombreFoto, tamanoFinal, respuestasConFoto } from './fotos.js';

const FOTO = 'a'.repeat(32) + '.jpg';

test('solo valen los nombres que genera Emissary: nada de rutas ni extensiones ajenas', () => {
  assert.equal(esNombreFoto(FOTO), true);
  for (const malo of ['', null, undefined, '../../secreto.jpg', `${'a'.repeat(32)}.png`, 'a.jpg', `${'g'.repeat(32)}.jpg`, `x/${FOTO}`, `${FOTO}\0`]) {
    assert.equal(esNombreFoto(malo), false, String(malo));
  }
});

test('reduce al lado máximo conservando la proporción y no agranda', () => {
  assert.deepEqual(tamanoFinal(4000, 3000), { width: 1280, height: 960 });
  assert.deepEqual(tamanoFinal(3000, 4000), { width: 960, height: 1280 });
  assert.deepEqual(tamanoFinal(800, 600), { width: 800, height: 600 });
  assert.deepEqual(tamanoFinal(10000, 1), { width: 1280, height: 1 }, 'nunca llega a 0 px');
});

test('sin foto, la respuesta es el texto de siempre', () => {
  assert.deepEqual(respuestasConFoto({ nombre: 'Picanto', imagen: '' }, 'detalle'), ['detalle']);
  assert.deepEqual(respuestasConFoto({ nombre: 'Picanto' }, 'detalle'), ['detalle']);
  assert.deepEqual(respuestasConFoto({ nombre: 'Picanto', imagen: '../x.jpg' }, 'detalle'), ['detalle'], 'un nombre inválido se ignora');
});

test('con foto y un detalle corto, el detalle va como pie de la foto', () => {
  assert.deepEqual(respuestasConFoto({ nombre: 'Picanto', imagen: FOTO }, 'detalle'), [{ text: 'detalle', image: FOTO }]);
});

test('con un detalle más largo que el pie, la foto lleva el nombre y el detalle sale aparte', () => {
  const largo = 'x'.repeat(1500);
  assert.deepEqual(respuestasConFoto({ nombre: 'Picanto', imagen: FOTO }, largo), [{ text: '*Picanto*', image: FOTO }, largo]);
});
