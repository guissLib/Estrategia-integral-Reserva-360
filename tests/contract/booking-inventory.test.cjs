const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { before, describe, it } = require('node:test');
const { cases, reports, pacts, pactFile } = require('./cases.cjs');
const { exerciseConsumer } = require('./consumer.cjs');
const { verifyInventory, writeJson } = require('./provider.cjs');

describe('§5.3 Booking → Inventory', { concurrency: false }, () => {
  const consumerReport = path.join(reports, 'consumer.json');
  const providerReport = path.join(reports, 'provider.json');
  const observed = [];
  before(async () => {
    // Pact normally merges with old files: an omitted case must not survive.
    await fs.rm(pacts, { recursive: true, force: true });
    await fs.mkdir(pacts, { recursive: true });
    await Promise.all([consumerReport, providerReport].map(f => fs.rm(f, { force: true })));
    assert.deepEqual(cases.map(c => c.id), ['C1', 'C2', 'C3', 'C4', 'C5']);
  });
  for (const c of cases) {
    it(`consumidor ${c.description}: ${c.method} ${c.path} → ${c.status}`, async () => {
      observed.push(await exerciseConsumer(c));
      await writeJson(consumerReport, observed);
    });
  }
  it('proveedor: verifica los cinco intercambios generados contra Inventory real', async () => {
    assert.deepEqual(observed.map(o => o.case), ['C1', 'C2', 'C3', 'C4', 'C5']);
    const pact = JSON.parse(await fs.readFile(pactFile, 'utf8'));
    assert.equal(pact.consumer.name, 'Booking');
    assert.equal(pact.provider.name, 'Inventory');
    assert.deepEqual(pact.interactions.map(i => i.description).sort(), cases.map(c => c.description));
    for (const c of cases) {
      const { request, response, providerStates } = pact.interactions.find(i => i.description === c.description);
      assert.deepEqual(request, { method: c.method, path: c.path }, 'solicitud sin cuerpo ni query');
      assert.equal(response.status, c.status);
      assert.deepEqual(providerStates, [{ name: c.state }]);
    }
    await verifyInventory(pactFile, cases, providerReport);
  });
});
