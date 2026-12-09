const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { Verifier } = require('@pact-foundation/pact');
const { startService } = require('../support/services.cjs');

async function writeJson(file, data) {
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

// Each provider state gets a fresh process running the unmodified inventory.js.
// The verifier keeps the same target port; only the in-memory service is replaced.
async function verifyInventory(file, selected, reportFile) {
  let inventory = await startService('inventory');
  const { port, url } = inventory;
  const states = [];
  const handlers = {};
  for (const { state } of selected) {
    handlers[state] = async () => {
      if (states.length > 0) {
        await inventory.stop();
        inventory = await startService('inventory', { port });
      }
      const res = await fetch(`${url}/rooms`, { signal: AbortSignal.timeout(4000) });
      assert.equal(res.status, 200);
      const { data } = await res.json();
      assert.equal(data.find(r => r.id === 'R101')?.available, true, 'semilla R101 libre');
      assert.equal(data.find(r => r.id === 'R103')?.available, false, 'semilla R103 ocupada');
      assert.ok(!data.some(r => r.id === 'R999'), 'semilla R999 inexistente');
      states.push(state);
    };
  }
  const report = { timestamp: new Date().toISOString(), states, result: null };
  // Pact JS 16's internal forwarder uses HTTP(S)_PROXY even for hosts in NO_PROXY.
  // Honor an explicit loopback exemption in this isolated, serial test process.
  const savedProxy = {};
  const exempt = (process.env.no_proxy || process.env.NO_PROXY || '').split(',').map(s => s.trim());
  if (exempt.includes(new URL(url).hostname) || exempt.includes('*')) {
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY']) {
      if (process.env[key] !== undefined) {
        savedProxy[key] = process.env[key];
        delete process.env[key];
      }
    }
  }
  try {
    let raw;
    try {
      raw = await new Verifier({
        provider: 'Inventory', providerBaseUrl: url, pactUrls: [file],
        stateHandlers: handlers, logLevel: 'error', failIfNoPactsFound: true,
      }).verifyProvider();
    } catch (error) {
      // Pact returns the verifier's structured mismatch report as Error.message.
      try { report.result = JSON.parse(error.message); } catch { report.executionError = error.message; }
      throw error;
    }
    report.result = JSON.parse(raw);
    assert.equal(report.result.result, true, 'Pact no confirmó la verificación');
    assert.deepEqual(report.result.interactionResults.map(i => [i.description, i.result]).sort(),
      selected.map(c => [c.description, 'OK']).sort(), 'Pact debe informar OK para cada caso');
    assert.deepEqual([...states].sort(), selected.map(c => c.state).sort(), 'debe ejecutarse cada estado una vez por intercambio');
    return report;
  } finally {
    Object.assign(process.env, savedProxy);
    try { await writeJson(reportFile, report); } finally { await inventory.stop(); }
  }
}

module.exports = { verifyInventory, writeJson };
