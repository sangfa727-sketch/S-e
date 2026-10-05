const EPSILON = 1e-9;

export function createCircuit({ nodes = [], connections = [], components = [] } = {}) {
  return {
    nodes: nodes.map((id) => String(id)),
    connections: connections.map((connection) => ({
      from: String(connection.from),
      to: String(connection.to),
    })),
    components: components.map((component) => ({
      id: String(component.id),
      type: component.type ?? 'unknown',
      terminals: (component.terminals ?? []).map(String),
      resistance: Number.isFinite(Number(component.resistance)) ? Number(component.resistance) : null,
      voltage: Number.isFinite(Number(component.voltage)) ? Number(component.voltage) : null,
    })),
  };
}

export function findConnectedNodes(circuit) {
  const parent = new Map(circuit.nodes.map((node) => [node, node]));
  const find = (node) => {
    let root = parent.get(node);
    while (root !== parent.get(root)) root = parent.get(root);
    parent.set(node, root);
    return root;
  };
  const union = (a, b) => {
    if (!parent.has(a)) parent.set(a, a);
    if (!parent.has(b)) parent.set(b, b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  circuit.connections.forEach(({ from, to }) => union(from, to));

  return Object.fromEntries(circuit.nodes.map((node) => [node, find(node)]));
}

export function validateCircuitTopology(circuit) {
  const issues = [];
  const connected = findConnectedNodes(circuit);
  const componentsByNode = new Map();

  for (const component of circuit.components) {
    if (component.terminals.length < 2) {
      issues.push(`Component ${component.id} must expose at least two terminals.`);
      continue;
    }
    for (const terminal of component.terminals) {
      if (!circuit.nodes.includes(terminal)) {
        issues.push(`Component ${component.id} references unknown node ${terminal}.`);
        continue;
      }
      const root = connected[terminal];
      componentsByNode.set(root, (componentsByNode.get(root) ?? 0) + 1);
    }
  }

  const isolatedNodes = circuit.nodes.filter((node) => !componentsByNode.has(connected[node]));
  if (isolatedNodes.length) issues.push(`Isolated circuit node(s): ${isolatedNodes.join(', ')}.`);

  return { ok: issues.length === 0, issues, connected };
}

export function detectShortCircuit({ sourceNode, returnNode, resistance = 0 } = {}) {
  if (sourceNode !== returnNode) return { shortCircuit: false, resistance: Number(resistance) };
  return { shortCircuit: Math.abs(Number(resistance)) <= EPSILON, resistance: Number(resistance) };
}

export function solveSeriesResistors({ voltage, resistances = [] } = {}) {
  const v = Number(voltage);
  const values = resistances.map(Number);
  if (!Number.isFinite(v) || !values.length || values.some((value) => !Number.isFinite(value) || value <= 0)) {
    return { ok: false, error: 'A positive source voltage and positive resistor values are required.' };
  }
  const totalResistance = values.reduce((sum, value) => sum + value, 0);
  const current = v / totalResistance;
  return {
    ok: true,
    voltage: v,
    resistances: values,
    totalResistance,
    current,
    power: v * current,
    resistorVoltages: values.map((resistance) => current * resistance),
  };
}
