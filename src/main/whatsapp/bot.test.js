import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { attachBot } from './bot.js';

// Canal falso: reemplaza a Baileys y a Cloud API en las pruebas
class FakeChannel {
  events = new EventEmitter();
  sent = [];
  async sendText(to, text) { this.sent.push({ to, text }); return true; }
  customer(userId, text) { this.events.emit('message', { userId, text, pushName: 'Cliente' }); }
  advisor(userId) { this.events.emit('echo', { userId }); }
}

const tick = () => new Promise((r) => setImmediate(r));

function setup(handle) {
  const channel = new FakeChannel();
  const saved = [];
  const SesionesRepo = {
    get: (userId) => ({ userId, advisorTook: false }),
    save: (s) => saved.push(s),
  };
  attachBot({ channel, engine: { handleIncomingMessage: handle }, SesionesRepo, log: { error() {} } });
  return { channel, saved };
}

test('cada respuesta del motor sale por el canal, en orden', async () => {
  const { channel } = setup(({ text }) => [`uno:${text}`, `dos:${text}`]);
  channel.customer('u1', 'hola');
  await tick(); await tick();
  assert.deepEqual(channel.sent, [{ to: 'u1', text: 'uno:hola' }, { to: 'u1', text: 'dos:hola' }]);
});

test('un eco del asesor marca advisorTook y se guarda', async () => {
  const { channel, saved } = setup(() => []);
  channel.advisor('u1');
  await tick();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].advisorTook, true);
});

test('un error del motor no tumba al bot ni a los mensajes siguientes', async () => {
  let n = 0;
  const { channel } = setup(() => { if (n++ === 0) throw new Error('boom'); return ['ok']; });
  channel.customer('u1', 'a');
  channel.customer('u1', 'b');
  await tick(); await tick(); await tick();
  assert.deepEqual(channel.sent, [{ to: 'u1', text: 'ok' }]);
});

test('el historial guarda cliente, bot y asesor, y avisa la actividad', async () => {
  const channel = new FakeChannel();
  const rows = [];
  const activity = [];
  attachBot({
    channel,
    engine: { handleIncomingMessage: () => ['respuesta'] },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    historial: { add: (...r) => rows.push(r) },
    onActivity: (u) => activity.push(u),
    log: { error() {} },
  });
  channel.customer('u1', 'hola');
  await tick(); await tick();
  channel.events.emit('echo', { userId: 'u1', text: 'te escribo yo' });
  await tick();
  assert.deepEqual(rows, [['u1', 'cliente', 'hola'], ['u1', 'bot', 'respuesta'], ['u1', 'asesor', 'te escribo yo']]);
  assert.equal(activity.length, 3);
});

test('si falla el historial, el bot igual responde', async () => {
  const channel = new FakeChannel();
  attachBot({
    channel,
    engine: { handleIncomingMessage: () => ['ok'] },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    historial: { add() { throw new Error('db caída'); } },
    log: { error() {} },
  });
  channel.customer('u1', 'hola');
  await tick(); await tick();
  assert.deepEqual(channel.sent, [{ to: 'u1', text: 'ok' }]);
});

test('"BAJA" registra la baja, confirma una vez y no pasa por el motor', async () => {
  const channel = new FakeChannel();
  const bajas = [];
  let motor = 0;
  attachBot({
    channel, engine: { handleIncomingMessage: () => { motor++; return ['x']; } },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    onOptOut: (u) => bajas.push(u), log: { error() {} },
  });
  channel.customer('u1', 'BAJA');
  await tick(); await tick();
  assert.deepEqual(bajas, ['u1']);
  assert.equal(motor, 0);
  assert.equal(channel.sent.length, 1);
  assert.match(channel.sent[0].text, /no volverás a recibir difusiones/);
});

test('un fallo al registrar la baja no tumba al bot', async () => {
  const channel = new FakeChannel();
  attachBot({
    channel, engine: { handleIncomingMessage: () => ['ok'] },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    onOptOut: () => { throw new Error('db caída'); }, log: { error() {} },
  });
  channel.customer('u1', 'stop');
  await tick(); await tick();
  assert.equal(channel.sent.length, 1);
});

test('el tope por chat omite el resto de las respuestas de una ráfaga', async () => {
  const channel = new FakeChannel();
  const permitidas = [true, true, false];
  attachBot({
    channel, engine: { handleIncomingMessage: () => ['a', 'b', 'c', 'd'] },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    limiter: () => permitidas.shift() ?? false, log: { error() {} },
  });
  channel.customer('u1', 'hola');
  await tick(); await tick();
  assert.deepEqual(channel.sent.map((s) => s.text), ['a', 'b']);
});

test('una respuesta con foto sale como imagen con el texto de pie y queda en el historial', async () => {
  const channel = new FakeChannel();
  const imagenes = [];
  channel.sendImage = async (to, foto, pie) => { imagenes.push({ to, foto, pie }); return true; };
  const rows = [];
  attachBot({
    channel, engine: { handleIncomingMessage: () => [{ text: 'Detalle del Picanto', image: 'f.jpg' }, 'texto aparte'] },
    SesionesRepo: { get: (userId) => ({ userId }), save() {} },
    historial: { add: (...r) => rows.push(r) }, log: { error() {} },
  });
  channel.customer('u1', 'hola');
  await tick(); await tick();
  assert.deepEqual(imagenes, [{ to: 'u1', foto: 'f.jpg', pie: 'Detalle del Picanto' }]);
  assert.deepEqual(channel.sent.map((s) => s.text), ['texto aparte']);
  assert.deepEqual(rows.slice(1), [['u1', 'bot', '📷 Detalle del Picanto'], ['u1', 'bot', 'texto aparte']]);
});

test('si la foto no se puede enviar (o el canal no envía fotos), el texto sale igual', async () => {
  for (const sendImage of [async () => false, undefined]) {
    const channel = new FakeChannel();
    if (sendImage) channel.sendImage = sendImage;
    attachBot({
      channel, engine: { handleIncomingMessage: () => [{ text: 'Detalle', image: 'f.jpg' }] },
      SesionesRepo: { get: (userId) => ({ userId }), save() {} }, log: { error() {} },
    });
    channel.customer('u1', 'hola');
    await tick(); await tick();
    assert.deepEqual(channel.sent.map((s) => s.text), ['Detalle']);
  }
});
