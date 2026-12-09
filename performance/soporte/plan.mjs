// Los tiempos y VU se leen de options.scenarios del caso; aquí solo se nombran los tramos del informe.
export const casos = {
  smoke:     { id: "P1", tramos: ["base"] },
  load:      { id: "P2", tramos: ["rampa", "meseta"] },
  stress:    { id: "P3", tramos: ["vu10", "vu20", "vu30", "vu40"] },
  spike:     { id: "P4", tramos: ["antes", "pico", "despues"] },
  endurance: { id: "P5", tramos: ["inicio", "medio", "final"] },
};

function segundos(duracion) {
  // k6 normaliza "1m" como "1m0s" al inspeccionar el escenario.
  const partes = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(duracion);
  if (!partes || !duracion) throw Error(`Duración de etapa no admitida: ${duracion}`);
  return Number(partes[1] || 0) * 3600 + Number(partes[2] || 0) * 60 + Number(partes[3] || 0);
}

export function planDe(nombre, options) {
  const { id, tramos } = casos[nombre];
  const s = options.scenarios[nombre];
  let phases;
  if (s.executor === "constant-vus") {
    phases = tramos.map(name => ({ name, target: s.vus, seconds: segundos(s.duration) / tramos.length }));
  } else {
    phases = [];
    let anterior = s.startVUs;
    for (const etapa of s.stages) {
      const seconds = segundos(etapa.duration);
      if (seconds > 0) {
        const fase = { name: tramos[phases.length], target: etapa.target, seconds };
        if (anterior !== etapa.target) fase.ramp = true;
        phases.push(fase);
      }
      anterior = etapa.target;
    }
  }
  if (phases.length !== tramos.length) throw Error(`Etapas sin etiqueta en ${nombre}`);
  return { id, start: s.vus ?? s.startVUs, phases, thresholds: options.thresholds };
}

export function sampleThresholds(nombre) {
  const thresholds = {};
  for (const op of ["consulta", "reserva"]) {
    thresholds[`http_reqs{op:${op}}`] = ["count>0"];
    for (const fase of casos[nombre].tramos) thresholds[`http_reqs{op:${op},phase:${fase}}`] = ["count>0"];
  }
  return thresholds;
}
