const EPSILON = 1e-9;

export function createWiringRuntime({ components = [], wires = [] } = {}) {
  return {
    components: components.map((component) => ({
      id: String(component.id),
      terminals: (component.terminals ?? []).map((terminal) => ({
        id: String(terminal.id),
        componentId: String(component.id),
        node: terminal.node == null ? null : String(terminal.node),
        kind: terminal.kind ?? 'electrical',
        polarity: terminal.polarity ?? null,
      })),
    })),
    wires: wires.map((wire) => ({
      id: String(wire.id),
      from: String(wire.from),
      to: String(wire.to),
    })),
  };
}

export function validateWireConnection(runtime, { from, to } = {}) {
  const source = runtime.components.flatMap((component) => component.terminals)
    .find((terminal) => terminal.id === String(from));
  const target = runtime.components.flatMap((component) => component.terminals)
    .find((terminal) => terminal.id === String(to));

  const issues = [];
  if (!source) issues.push(`Unknown source terminal: ${from}.`);
  if (!target) issues.push(`Unknown target terminal: ${to}.`);
  if (source && target && source.id === target.id) issues.push('A terminal cannot connect to itself.');
  if (source && target && source.kind !== target.kind) {
    issues.push(`Incompatible terminal kinds: ${source.kind} and ${target.kind}.`);
  }

  return { ok: issues.length === 0, issues, from: source ?? null, to: target ?? null };
}

export function connectTerminals(runtime, { id, from, to } = {}) {
  const validation = validateWireConnection(runtime, { from, to });
  if (!validation.ok) return { ok: false, runtime, issues: validation.issues };

  const wireId = String(id ?? `wire-${runtime.wires.length + 1}`);
  if (runtime.wires.some((wire) => wire.id === wireId)) {
    return { ok: false, runtime, issues: [`Wire already exists: ${wireId}.`] };
  }

  const wires = [...runtime.wires, { id: wireId, from: String(from), to: String(to) }];
  return { ok: true, runtime: { ...runtime, wires }, wire: wires[wires.length - 1] };
}

export function disconnectWire(runtime, wireId) {
  const id = String(wireId);
  const exists = runtime.wires.some((wire) => wire.id === id);
  if (!exists) return { ok: false, runtime, issues: [`Unknown wire: ${id}.`] };
  return { ok: true, runtime: { ...runtime, wires: runtime.wires.filter((wire) => wire.id !== id) } };
}

export function assignElectricalNodes(runtime) {
  const terminals = runtime.components.flatMap((component) => component.terminals);
  const parent = new Map(terminals.map((terminal) => [terminal.id, terminal.id]));

  const find = (id) => {
    let root = parent.get(id);
    while (root !== parent.get(root)) root = parent.get(root);
    parent.set(id, root);
    return root;
  };

  const union = (a, b) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  runtime.wires.forEach((wire) => union(wire.from, wire.to));

  let nextNode = 1;
  const roots = new Map();
  const terminalNodes = {};
  for (const terminal of terminals) {
    const root = find(terminal.id);
    if (!roots.has(root)) roots.set(root, `N${nextNode++}`);
    terminalNodes[terminal.id] = roots.get(root);
  }

  const components = runtime.components.map((component) => ({
    ...component,
    terminals: component.terminals.map((terminal) => ({
      ...terminal,
      node: terminalNodes[terminal.id] ?? null,
    })),
  }));

  return { ...runtime, components };
}

export function detectElectricalConnectionIssues(runtime) {
  const issues = [];
  const terminals = runtime.components.flatMap((component) => component.terminals);
  const terminalIds = new Set(terminals.map((terminal) => terminal.id));

  for (const wire of runtime.wires) {
    if (!terminalIds.has(wire.from)) issues.push({ type: 'dangling-wire', wire: wire.id, terminal: wire.from });
    if (!terminalIds.has(wire.to)) issues.push({ type: 'dangling-wire', wire: wire.id, terminal: wire.to });
    if (wire.from === wire.to) issues.push({ type: 'self-connection', wire: wire.id });
  }

  const duplicateConnections = new Set();
  for (const wire of runtime.wires) {
    const key = [wire.from, wire.to].sort().join('::');
    if (duplicateConnections.has(key)) issues.push({ type: 'duplicate-wire', wire: wire.id });
    duplicateConnections.add(key);
  }

  return { ok: issues.length === 0, issues };
}

export { EPSILON };
