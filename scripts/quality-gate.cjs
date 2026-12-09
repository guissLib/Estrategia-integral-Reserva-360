const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { XMLParser, XMLValidator } = require("fast-xml-parser");

const suites = { integration: ["I", 6], contract: ["C", 5], ui: ["U", 5] };
const array = v => v == null ? [] : Array.isArray(v) ? v : [v];

function junitCases(xml) {
  assert.equal(XMLValidator.validate(xml), true, "Reporte JUnit inválido");
  const tree = new XMLParser({ ignoreAttributes: false }).parse(xml);
  function walk(suite) {
    return [...array(suite.testcase).map(c => ({
      name: c["@_name"],
      passed: !["skipped", "failure", "error"].some(k => k in c) &&
        !["skipped", "disabled", "notrun"].includes(c["@_status"])
    })), ...array(suite.testsuite).flatMap(walk)];
  }
  return walk(tree.testsuites || tree);
}

function playwrightCases(report) {
  assert.equal(report.errors?.length ?? 0, 0, "Error global en Playwright");
  function walk(suite) {
    return [...array(suite.specs).flatMap(s => s.tests.map(t => ({
      name: s.title,
      passed: t.projectName === "chromium" && t.expectedStatus === "passed" && t.status === "expected" &&
        t.results.length === 1 && t.results[0].status === "passed"
    }))), ...array(suite.suites).flatMap(walk)];
  }
  return walk(report);
}

function checkCases(level, cases) {
  const [prefix, count] = suites[level];
  const ids = [];
  for (const c of cases) {
    assert.ok(c.passed, `Caso fallido, omitido o incompleto: ${c.name}`);
    const match = c.name?.match(new RegExp(`^(?:consumidor )?(${prefix}\\d+)\\b`));
    if (match) ids.push(match[1]);
  }
  const required = Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
  assert.deepEqual(ids.sort(), required, `Se requieren los IDs ${required.join(", ")} exactamente una vez`);
  return required;
}

function verifyReport(level, file) {
  const text = readFileSync(file, "utf8");
  return checkCases(level, level === "ui" ? playwrightCases(JSON.parse(text)) : junitCases(text));
}
function verifyProvider(report) {
  assert.equal(report.result?.result, true, "Falta la verificación exitosa de Inventory");
  return checkCases("contract", report.result.interactionResults.map(i => ({
    name: i.description, passed: i.result === "OK"
  })));
}
module.exports = { verifyReport, verifyProvider, checkCases, junitCases, playwrightCases };
