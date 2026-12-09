const path = require('node:path');
const { MatchersV3: m } = require('@pact-foundation/pact');

const reports = path.resolve(__dirname, '../../reports/contract');
const pacts = path.join(reports, 'pacts');
const pactFile = path.join(pacts, 'Booking-Inventory.json');
const checkedAt = '2025-01-17T13:14:15.123Z';
const cases = [
  { id: 'C1', name: 'consulta disponible', room: 'R101', method: 'GET', status: 200 },
  { id: 'C2', name: 'consulta inexistente', room: 'R999', method: 'GET', status: 404, code: 'ROOM_NOT_FOUND' },
  { id: 'C3', name: 'conflicto al reservar', room: 'R103', method: 'POST', status: 409, code: 'ROOM_UNAVAILABLE' },
  { id: 'C4', name: 'retención confirmada', room: 'R101', method: 'POST', status: 200 },
  { id: 'C5', name: 'reserva inexistente', room: 'R999', method: 'POST', status: 404, code: 'ROOM_NOT_FOUND' },
].map(c => ({
  ...c,
  description: `${c.id} ${c.name}`,
  path: `/rooms/${c.room}/${c.method === 'GET' ? 'availability' : 'reserve'}`,
  state: { R101: 'R101 está disponible', R103: 'R103 está ocupada', R999: 'R999 no existe' }[c.room],
}));

const messageFor = c => `Mensaje de Inventory: ${c.id}`;

function responseFor(c) {
  let body;
  if (c.code) {
    // Distinguish the provider's error from Booking's own early 409.
    body = { error: { code: c.code, message: messageFor(c) } };
  } else if (c.method === 'GET') {
    body = { roomId: c.room, available: true, checkedAt: m.timestamp("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", checkedAt) };
  } else {
    body = { roomId: c.room, reserved: true, status: 'HELD' };
  }
  return {
    status: c.status,
    headers: { 'Content-Type': m.regex('(?i)^application/json(?:\\s*;.*)?$', 'application/json') },
    body,
  };
}

function errorRules(c) {
  // Regex alone coerces JSON numbers to text. Pact must check both type and length.
  return { body: { path: '$.error.message', rules: [m.string(messageFor(c)), m.regex('^[\\s\\S]+$', messageFor(c))] } };
}

module.exports = { cases, checkedAt, reports, pacts, pactFile, responseFor, errorRules, messageFor };
