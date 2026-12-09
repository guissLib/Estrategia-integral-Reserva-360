const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { verifyProvider: projectGate } = require('../../scripts/quality-gate.cjs');
const { cases, pactFile, reports } = require('./cases.cjs');
const { verifyInventory, writeJson } = require('./provider.cjs');

async function main() {
  const check = process.argv[2] === '--expect-rejection';
  assert.ok(process.argv.length === (check ? 3 : 2), 'opción válida: --expect-rejection');
  const dir = path.join(reports, 'incompatible');
  await fs.mkdir(dir, { recursive: true });
  const copied = path.join(dir, 'Booking-Inventory.json');
  const resultFile = path.join(dir, 'provider.json');
  const gateFile = path.join(dir, 'gate.json');
  await Promise.all([copied, resultFile, gateFile].map(f => fs.rm(f, { force: true })));
  const baseline = JSON.parse(await fs.readFile(path.join(reports, 'provider.json'), 'utf8'));
  assert.deepEqual(projectGate(baseline), cases.map(c => c.id), 'se necesita una verificación normal aprobada');
  const original = JSON.parse(await fs.readFile(pactFile, 'utf8'));
  const c4 = cases.find(c => c.id === 'C4');
  const retained = original.interactions.find(i => i.description === c4.description);
  assert.equal(retained.response.body.status, 'HELD', 'primero genere el pacto real');
  retained.response.body.status = 'ALLOCATED'; // new consumer expectation, not a production change
  await writeJson(copied, original);
  await assert.rejects(verifyInventory(copied, cases, resultFile), error => {
    // A missing file, unavailable service or arbitrary nonzero exit is not evidence.
    const report = JSON.parse(error.message);
    assert.equal(report.result, false);
    assert.deepEqual(report.interactionResults.map(i => [i.description, i.result]).sort(),
      cases.map(c => [c.description, c.id === 'C4' ? 'Error' : 'OK']).sort());
    assert.equal(report.errors.length, 1);
    const [failure] = report.errors;
    assert.ok(failure.interaction.endsWith(c4.description));
    const differences = failure.mismatch.mismatches;
    assert.equal(differences.length, 1);
    const [diff] = differences;
    assert.equal(diff.type, 'BodyMismatch');
    assert.equal(diff.path, '$.status');
    assert.equal(JSON.parse(diff.expected), 'ALLOCATED');
    assert.equal(JSON.parse(diff.actual), 'HELD');
    return true;
  });
  const failed = JSON.parse(await fs.readFile(resultFile, 'utf8'));
  assert.deepEqual(failed.states.sort(), cases.map(c => c.state).sort());
  assert.throws(() => projectGate(failed), { code: 'ERR_ASSERTION' }, 'el gate del proyecto debe rechazar este informe');
  await writeJson(gateFile, {
    timestamp: new Date().toISOString(), scope: 'local', status: 'FAIL', case: 'C4',
    path: '$.status', expected: 'ALLOCATED', actual: 'HELD', otherInteractions: '4/4 OK',
  });
  console.log('Gate local bloqueado: C4 $.status esperaba ALLOCATED, recibió HELD. Otras cuatro interacciones: OK.');
  process.exitCode = check ? 0 : 1;
}

main().catch(error => {
  console.error('Demostración inválida (no es el fallo controlado):', error);
  process.exitCode = 2;
});
