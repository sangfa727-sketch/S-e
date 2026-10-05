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

export function solveMNA({ nodes = [], resistors = [], voltageSources = [], ground = 'GND' } = {}) {
  const nodeIds = [...new Set(nodes.map(String))].filter((node) => node !== ground);
  const sources = voltageSources.map((source, index) => ({
    id: String(source.id ?? `V${index + 1}`),
    positive: String(source.positive),
    negative: String(source.negative ?? ground),
    voltage: Number(source.voltage),
  }));

  const n = nodeIds.length;
  const m = sources.length;
  if (!n) return { ok: false, issues: ['At least one non-ground node is required.'] };

  const index = new Map(nodeIds.map((node, i) => [node, i]));
  const sourceIndex = new Map(sources.map((source, i) => [source.id, n + i]));
  const size = n + m;
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  const rhs = Array(size).fill(0);
  const issues = [];

  const addNode = (node, row, value) => {
    if (node === ground) return;
    if (!index.has(node)) {
      issues.push(`Unknown node: ${node}.`);
      return;
    }
    matrix[index.get(node)][row] += value;
  };

  for (const resistor of resistors) {
    const resistance = Number(resistor.resistance);
    const from = String(resistor.from);
    const to = String(resistor.to);
    if (!Number.isFinite(resistance) || resistance <= 0) {
      issues.push(`Invalid resistance on ${resistor.id ?? 'resistor'}.`);
      continue;
    }
    const conductance = 1 / resistance;
    if (from !== ground && !index.has(from) || to !== ground && !index.has(to)) {
      issues.push(`Unknown node on ${resistor.id ?? 'resistor'}.`);
      continue;
    }
    addNode(from, index.get(from), conductance);
    addNode(to, index.get(to), conductance);
    if (from !== ground && to !== ground) {
      matrix[index.get(from)][index.get(to)] -= conductance;
      matrix[index.get(to)][index.get(from)] -= conductance;
    }
  }

  sources.forEach((source, sourceNumber) => {
    const branch = n + sourceNumber;
    if (!Number.isFinite(source.voltage)) {
      issues.push(`Invalid voltage on ${source.id}.`);
      return;
    }
    if (source.positive !== ground && !index.has(source.positive)) issues.push(`Unknown positive node on ${source.id}.`);
    if (source.negative !== ground && !index.has(source.negative)) issues.push(`Unknown negative node on ${source.id}.`);
    if (source.positive !== ground) {
      const row = index.get(source.positive);
      matrix[row][branch] += 1;
      matrix[branch][row] += 1;
    }
    if (source.negative !== ground) {
      const row = index.get(source.negative);
      matrix[row][branch] -= 1;
      matrix[branch][row] -= 1;
    }
    rhs[branch] = source.voltage;
  });

  if (issues.length) return { ok: false, issues };

  const solution = gaussianSolve(matrix, rhs);
  if (!solution) return { ok: false, issues: ['MNA matrix is singular: circuit may be floating, open, or contain unsupported ideal constraints.'] };

  const nodeVoltages = { [ground]: 0 };
  nodeIds.forEach((node, i) => { nodeVoltages[node] = solution[i]; });

  const sourceCurrents = Object.fromEntries(sources.map((source, i) => [source.id, solution[n + i]]));

  const resistorResults = resistors.map((resistor) => {
    const fromVoltage = nodeVoltages[String(resistor.from)];
    const toVoltage = nodeVoltages[String(resistor.to)];
    const resistance = Number(resistor.resistance);
    if (!Number.isFinite(fromVoltage) || !Number.isFinite(toVoltage) || !Number.isFinite(resistance) || resistance <= 0) {
      return { ...resistor, ok: false };
    }
    const voltage = fromVoltage - toVoltage;
    const current = voltage / resistance;
    return { ...resistor, ok: true, voltage, current, power: Math.abs(voltage * current) };
  });

  return { ok: true, nodeVoltages, sourceCurrents, resistors: resistorResults };
}

export function validateMNAResult(result, { maxCurrent = null, maxVoltage = null } = {}) {
  if (!result?.ok) return { ok: false, faults: [{ type: 'solver-failure', message: result?.issues?.join(' ') ?? 'MNA failed.' }] };
  const faults = [];
  for (const [id, current] of Object.entries(result.sourceCurrents ?? {})) {
    if (Number.isFinite(maxCurrent) && Math.abs(current) > maxCurrent) {
      faults.push({ type: 'over-current', source: id, current, limit: maxCurrent });
    }
  }
  for (const [node, voltage] of Object.entries(result.nodeVoltages ?? {})) {
    if (Number.isFinite(maxVoltage) && Math.abs(voltage) > maxVoltage) {
      faults.push({ type: 'over-voltage', node, voltage, limit: maxVoltage });
    }
  }
  return { ok: faults.length === 0, faults };
}
