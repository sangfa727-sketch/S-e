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

export function solveResistiveNetwork({ nodes = [], resistors = [], source = null, ground = 'GND' } = {}) {
  const nodeIds = [...new Set(nodes.map(String))].filter((node) => node !== ground);
  if (!nodeIds.length) return { ok: false, error: 'At least one non-ground node is required.' };

  const index = new Map(nodeIds.map((node, i) => [node, i]));
  const matrix = nodeIds.map(() => Array(nodeIds.length).fill(0));
  const rhs = Array(nodeIds.length).fill(0);
  const issues = [];

  const stampConductance = (a, b, conductance) => {
    if (index.has(a)) matrix[index.get(a)][index.get(a)] += conductance;
    if (index.has(b)) matrix[index.get(b)][index.get(b)] += conductance;
    if (index.has(a) && index.has(b)) {
      matrix[index.get(a)][index.get(b)] -= conductance;
      matrix[index.get(b)][index.get(a)] -= conductance;
    }
  };

  for (const resistor of resistors) {
    const resistance = Number(resistor.resistance);
    if (!Number.isFinite(resistance) || resistance <= 0) {
      issues.push(`Invalid resistance on ${resistor.id ?? 'resistor'}.`);
      continue;
    }
    const from = String(resistor.from);
    const to = String(resistor.to);
    if (!index.has(from) && from !== ground || !index.has(to) && to !== ground) {
      issues.push(`Unknown node on ${resistor.id ?? 'resistor'}.`);
      continue;
    }
    stampConductance(from, to, 1 / resistance);
  }

  if (source) {
    const positive = String(source.positive);
    const negative = String(source.negative ?? ground);
    const voltage = Number(source.voltage);
    if (!Number.isFinite(voltage)) issues.push('Invalid source voltage.');
    if (!index.has(positive) && positive !== ground) issues.push('Source positive terminal references an unknown node.');
    if (!index.has(negative) && negative !== ground) issues.push('Source negative terminal references an unknown node.');

    // A fixed voltage source is supported when its negative terminal is ground.
    // Floating voltage sources require MNA and are intentionally rejected here.
    if (negative === ground && index.has(positive) && Number.isFinite(voltage)) {
      const row = index.get(positive);
      for (let i = 0; i < nodeIds.length; i += 1) matrix[row][i] = i === row ? 1 : 0;
      rhs[row] = voltage;
    } else if (source) {
      issues.push('Floating voltage sources require the MNA solver and are not accepted by this resistive nodal solver.');
    }
  }

  if (issues.length) return { ok: false, issues };

  const voltages = gaussianSolve(matrix, rhs);
  if (!voltages) return { ok: false, issues: ['Circuit matrix is singular: check for open nodes or unsupported topology.'] };

  const nodeVoltages = { [ground]: 0 };
  nodeIds.forEach((node, i) => { nodeVoltages[node] = voltages[i]; });

  const resistorResults = resistors.map((resistor) => {
    const fromVoltage = nodeVoltages[String(resistor.from)];
    const toVoltage = nodeVoltages[String(resistor.to)];
    const resistance = Number(resistor.resistance);
    if (!Number.isFinite(fromVoltage) || !Number.isFinite(toVoltage) || !Number.isFinite(resistance) || resistance <= 0) {
      return { ...resistor, ok: false, error: 'Unable to solve resistor operating point.' };
    }
    const current = (fromVoltage - toVoltage) / resistance;
    return {
      ...resistor,
      ok: true,
      voltage: fromVoltage - toVoltage,
      current,
      power: Math.abs(current * (fromVoltage - toVoltage)),
    };
  });

  return { ok: true, nodeVoltages, resistors: resistorResults };
}

export function classifyCircuitFaults({ nodeVoltages = {}, resistors = [], limits = {} } = {}) {
  const faults = [];
  const finiteVoltages = Object.values(nodeVoltages).filter(Number.isFinite);
  if (!finiteVoltages.length) faults.push({ type: 'open-circuit', message: 'No solved node voltage is available.' });

  for (const resistor of resistors) {
    if (!resistor.ok) {
      faults.push({ type: 'open-circuit', component: resistor.id, message: 'Component operating point could not be solved.' });
      continue;
    }
    if (Number.isFinite(limits.maxCurrent) && Math.abs(resistor.current) > limits.maxCurrent) {
      faults.push({
        type: 'over-current',
        component: resistor.id,
        current: resistor.current,
        limit: limits.maxCurrent,
        message: `Current exceeds ${limits.maxCurrent} A.`,
      });
    }
  }

  return { ok: faults.length === 0, faults };
}
