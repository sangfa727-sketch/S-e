const EPSILON = 1e-9;

function gaussianSolve(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);

  for (let column = 0; column < n; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < n; row += 1) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    }
    if (Math.abs(a[pivot][column]) <= EPSILON) return null;
    [a[column], a[pivot]] = [a[pivot], a[column]];

    const divisor = a[column][column];
    for (let j = column; j <= n; j += 1) a[column][j] /= divisor;

    for (let row = 0; row < n; row += 1) {
      if (row === column) continue;
      const factor = a[row][column];
      for (let j = column; j <= n; j += 1) a[row][j] -= factor * a[column][j];
    }
  }
  return a.map((row) => row[n]);
}

function stampResistor(matrix, nodeIndex, from, to, conductance, ground) {
  if (from !== ground) matrix[nodeIndex.get(from)][nodeIndex.get(from)] += conductance;
  if (to !== ground) matrix[nodeIndex.get(to)][nodeIndex.get(to)] += conductance;
  if (from !== ground && to !== ground) {
    matrix[nodeIndex.get(from)][nodeIndex.get(to)] -= conductance;
    matrix[nodeIndex.get(to)][nodeIndex.get(from)] -= conductance;
  }
}

export function solveNonlinearDiodeCircuit({
  nodes = [],
  resistors = [],
  voltageSources = [],
  diodes = [],
  ground = 'GND',
  maxIterations = 50,
  tolerance = 1e-6,
} = {}) {
  const nodeIds = [...new Set(nodes.map(String))].filter((node) => node !== ground);
  const sources = voltageSources.map((source, index) => ({
    id: String(source.id ?? `V${index + 1}`),
    positive: String(source.positive),
    negative: String(source.negative ?? ground),
    voltage: Number(source.voltage),
  }));

  if (!nodeIds.length) return { ok: false, issues: ['At least one non-ground node is required.'] };

  const index = new Map(nodeIds.map((node, i) => [node, i]));
  const issues = [];
  const getVoltage = (voltages, node) => node === ground ? 0 : voltages[index.get(node)] ?? 0;

  for (const resistor of resistors) {
    if (!Number.isFinite(Number(resistor.resistance)) || Number(resistor.resistance) <= 0) {
      issues.push(`Invalid resistance on ${resistor.id ?? 'resistor'}.`);
    }
  }
  for (const diode of diodes) {
    if (!Number.isFinite(Number(diode.forwardVoltage)) || Number(diode.forwardVoltage) < 0) {
      issues.push(`Invalid forward voltage on ${diode.id ?? 'diode'}.`);
    }
    if (!Number.isFinite(Number(diode.maxCurrent)) || Number(diode.maxCurrent) <= 0) {
      issues.push(`Invalid maximum current on ${diode.id ?? 'diode'}.`);
    }
  }
  if (issues.length) return { ok: false, issues };

  let estimate = nodeIds.map(() => 0);
  let converged = false;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const matrix = nodeIds.map(() => Array(nodeIds.length).fill(0));
    const rhs = Array(nodeIds.length).fill(0);

    for (const resistor of resistors) {
      const from = String(resistor.from);
      const to = String(resistor.to);
      const resistance = Number(resistor.resistance);
      if ((from !== ground && !index.has(from)) || (to !== ground && !index.has(to))) {
        issues.push(`Unknown node on ${resistor.id ?? 'resistor'}.`);
        continue;
      }
      stampResistor(matrix, index, from, to, 1 / resistance, ground);
    }

    for (const source of sources) {
      if (source.negative !== ground) {
        issues.push(`Non-ground voltage-source negative terminal ${source.id} requires MNA; this nonlinear Newton layer currently supports grounded sources only.`);
        continue;
      }
      if (!index.has(source.positive)) {
        issues.push(`Unknown source node on ${source.id}.`);
        continue;
      }
      const row = index.get(source.positive);
      for (let column = 0; column < nodeIds.length; column += 1) matrix[row][column] = column === row ? 1 : 0;
      rhs[row] = source.voltage;
    }

    for (const diode of diodes) {
      const from = String(diode.anode);
      const to = String(diode.cathode);
      const vf = Number(diode.forwardVoltage);
      const conductanceOn = Number(diode.onConductance ?? 1e3);
      const conductanceOff = Number(diode.offConductance ?? 1e-12);
      if ((from !== ground && !index.has(from)) || (to !== ground && !index.has(to))) {
        issues.push(`Unknown diode node on ${diode.id ?? 'diode'}.`);
        continue;
      }

      const voltage = getVoltage(estimate, from) - getVoltage(estimate, to);
      const on = voltage >= vf;
      const conductance = on ? conductanceOn : conductanceOff;
      const currentAtVf = on ? -conductance * vf : 0;
      stampResistor(matrix, index, from, to, conductance, ground);
      if (on) {
        if (from !== ground) rhs[index.get(from)] -= currentAtVf;
        if (to !== ground) rhs[index.get(to)] += currentAtVf;
      }
    }

    if (issues.length) return { ok: false, issues };

    const solved = gaussianSolve(matrix, rhs);
    if (!solved) return { ok: false, issues: ['Nonlinear circuit matrix is singular.'] };

    const delta = solved.reduce((max, value, i) => Math.max(max, Math.abs(value - estimate[i])), 0);
    estimate = solved;
    if (delta <= tolerance) {
      converged = true;
      break;
    }
  }

  const nodeVoltages = { [ground]: 0 };
  nodeIds.forEach((node, i) => { nodeVoltages[node] = estimate[i]; });

  const diodeResults = diodes.map((diode) => {
    const voltage = getVoltage(estimate, String(diode.anode)) - getVoltage(estimate, String(diode.cathode));
    const forwardVoltage = Number(diode.forwardVoltage);
    const on = voltage >= forwardVoltage - tolerance;
    const conductance = Number(on ? (diode.onConductance ?? 1e3) : (diode.offConductance ?? 1e-12));
    const current = on ? conductance * (voltage - forwardVoltage) : conductance * voltage;
    return {
      ...diode,
      state: on ? 'on' : 'off',
      voltage,
      current,
      power: Math.abs(voltage * current),
      overCurrent: Math.abs(current) > Number(diode.maxCurrent),
    };
  });

  return {
    ok: converged,
    converged,
    iterations: maxIterations,
    nodeVoltages,
    diodes: diodeResults,
    issues: converged ? [] : ['Nonlinear diode circuit did not converge within the iteration limit.'],
  };
}
