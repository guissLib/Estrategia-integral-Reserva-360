const assert = require('node:assert/strict');
const http = require('node:http');
const { pipeline } = require('node:stream/promises');
const { PactV3 } = require('@pact-foundation/pact');
const { startService } = require('../support/services.cjs');
const { checkedAt, pacts, responseFor, errorRules, messageFor } = require('./cases.cjs');

async function relayFor(c, mockUrl) {
  const calls = [];
  const errors = [];
  const get = `/rooms/${c.room}/availability`;
  const post = `/rooms/${c.room}/reserve`;
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const call = { method: req.method, path: req.url, bodyBytes: bytes.length };
      calls.push(call);
      const beforeWrite = c.method === 'POST' && calls.length === 1 && req.method === 'GET' && req.url === get;
      const afterRead = c.id === 'C1' && calls.length === 2 && req.method === 'POST' && req.url === post;
      if (beforeWrite || afterRead) {
        Object.assign(call, { destination: 'fixture', status: 200 });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(beforeWrite
          ? { roomId: c.room, available: true, checkedAt }
          : { roomId: c.room, reserved: true, status: 'HELD' }));
      }

      // Forward exactly what arrived; never construct the target call from the pact.
      call.destination = 'Pact';
      const upstream = await new Promise((resolve, reject) => {
        const out = http.request(mockUrl, {
          method: req.method, path: req.url,
          headers: { ...req.headers, host: new URL(mockUrl).host },
          signal: AbortSignal.timeout(6000),
        }, resolve);
        out.on('error', reject);
        out.end(bytes);
      });
      call.status = upstream.statusCode;
      res.writeHead(upstream.statusCode, upstream.headers);
      await pipeline(upstream, res);
    } catch (error) {
      errors.push(error.message);
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`, calls, errors,
    stop: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }),
  };
}

function expectedCalls(c) {
  const target = { method: c.method, path: c.path, bodyBytes: 0, destination: 'Pact', status: c.status };
  if (c.id === 'C2') return [target]; // Booking stops at the failed GET.
  const fixture = { bodyBytes: 0, destination: 'fixture', status: 200 };
  if (c.method === 'POST') {
    return [{ ...fixture, method: 'GET', path: `/rooms/${c.room}/availability` }, target];
  }
  return [target, { ...fixture, method: 'POST', path: `/rooms/${c.room}/reserve` }];
}

async function exerciseConsumer(c) {
  const pact = new PactV3({ consumer: 'Booking', provider: 'Inventory', dir: pacts, logLevel: 'error' });
  const request = { method: c.method, path: c.path }; // no body, not "{}"
  pact.given(c.state).uponReceiving(c.description)
    .withRequest(request).willRespondWith(responseFor(c));
  if (c.code) pact.withResponseMatchingRules(request, errorRules(c));
  let observed;
  await pact.executeTest(async mock => {
    const relay = await relayFor(c, mock.url);
    let booking;
    try {
      booking = await startService('booking', { env: { INVENTORY_URL: relay.url } });
      const input = { customerName: 'Ana Pérez', roomId: c.room, nights: 2 };
      const res = await fetch(`${booking.url}/bookings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input), signal: AbortSignal.timeout(12000),
      });
      const body = await res.json();
      assert.deepEqual(relay.errors, []);
      assert.deepEqual(relay.calls, expectedCalls(c), 'método, URL, ausencia real de cuerpo y origen de la respuesta');
      assert.equal(res.status, c.code ? c.status : 201);
      if (c.code) {
        assert.deepEqual(body, { error: { code: c.code, message: messageFor(c) } });
      } else {
        assert.equal(body.data.status, 'CONFIRMED');
        assert.equal(body.data.roomId, c.room);
        assert.ok(body.data.id);
      }
      observed = { case: c.id, bookingStatus: res.status, calls: relay.calls };
    } finally {
      try { await booking?.stop(); } finally { await relay.stop(); }
    }
  });
  return observed;
}

module.exports = { exerciseConsumer };
