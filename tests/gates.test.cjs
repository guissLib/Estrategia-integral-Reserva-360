const test = require("node:test");
const assert = require("node:assert/strict");
const { checkCases, junitCases, playwrightCases, verifyProvider } = require("../scripts/quality-gate.cjs");

const junit = (ids, skip = "") => `<testsuites><testsuite>${ids.map(id =>
  `<testcase name="${id} caso">${id === skip ? "<skipped/>" : ""}</testcase>`).join("")}</testsuite></testsuites>`;
const ids = ["I1", "I2", "I3", "I4", "I5", "I6"];

test("Gate JUnit: requiere los seis IDs, sin sustituciones, omisiones ni skips", () => {
  const gate = xml => checkCases("integration", junitCases(xml));
  assert.deepEqual(gate(junit(ids)), ids);
  assert.throws(() => gate(junit(ids, "I6")), /omitido/);
  assert.throws(() => gate(junit(ids.slice(0, -1))), /exactamente una vez/);
  assert.throws(() => gate(junit([...ids.slice(0, -1), "I1"])), /exactamente una vez/);
});

test("Gate Playwright: un caso esperado pero no ejecutado no pasa", () => {
  const report = { suites: [{ specs: Array.from({ length: 5 }, (_, i) => ({
    title: `U${i + 1} caso`, tests: [{ projectName: "chromium", expectedStatus: "passed", status: "expected", results: [{ status: "passed" }] }]
  })) }] };
  const gate = () => checkCases("ui", playwrightCases(report));
  assert.equal(gate().length, 5);
  report.suites[0].specs[2].tests[0].projectName = "otro";
  assert.throws(gate, /U3/);
  report.suites[0].specs[2].tests[0].projectName = "chromium";
  report.suites[0].specs[2].tests[0].results = [];
  assert.throws(gate, /omitido/);
});

test("Gate Pact: generar cinco contratos no basta; el proveedor debe verificar los cinco", () => {
  const interactions = Array.from({ length: 5 }, (_, i) => ({ description: `C${i + 1} caso`, result: "OK" }));
  const result = { result: true, interactionResults: interactions };
  assert.equal(verifyProvider({ result }).length, 5);
  assert.throws(() => verifyProvider({}), /Inventory/);
  assert.throws(() => verifyProvider({ result: { ...result, interactionResults: interactions.slice(0, 4) } }), /exactamente/);
  interactions[4].result = "Error";
  assert.throws(() => verifyProvider({ result }), /fallido/);
});
