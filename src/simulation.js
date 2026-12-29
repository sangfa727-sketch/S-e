// Circuit validation + simulation core for Stailla Electronic Lab.
// Pure logic, no UI: given components and pin-to-pin connections it builds
// electrical nets, reports real wiring problems, and computes which
// components are energised when the simulation runs.
//
// Pin naming comes from the catalog in App.jsx:
//   esp32      3V3 GND GPIO18 GPIO23 GPIO25
//   arduino    5V GND D13 D9 A0
//   breadboard POWER+ POWER- ROW-A ROW-B
//   led        ANODE CATHODE
//   resistor   A B
//   servo      VCC GND SIGNAL
//   ultrasonic VCC TRIG ECHO GND
//   motor      + -

const POWER_PINS = new Set(['3V3', '5V', 'VCC', 'POWER+']);
const GROUND_PINS = new Set(['GND', 'POWER-']);
const MCU_TYPES = new Set(['esp32', 'arduino']);

export function pinRole(componentType, pin) {
  if (POWER_PINS.has(pin)) return 'power';
  if (GROUND_PINS.has(pin)) return 'ground';
  if ((componentType === 'motor' || componentType === 'buzzer') && pin === '+') return 'motor-plus';
  if ((componentType === 'motor' || componentType === 'buzzer') && pin === '-') return 'motor-minus';
  if (componentType === 'button') return 'passive';
  if (componentType === 'led') return pin === 'ANODE' ? 'anode' : 'cathode';
  if (componentType === 'resistor') return 'passive';
  if (componentType === 'breadboard') return 'rail';
  return 'signal';
}

const pinKey = (componentId, pin) => `${componentId}:${pin}`;
const splitKey = (key) => {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
};

// Union-find over pins. Wires union directly; a resistor unions its two pins
// through a resistive link, tracked separately so we can tell a current-
// limited path from a direct short.
function buildNets(components, connections) {
  const parent = new Map();
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k);
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(k) !== root) { const next = parent.get(k); parent.set(k, root); k = next; }
    return root;
  };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };

  components.forEach((c) => (c.pins || []).forEach((p) => find(pinKey(c.id, p))));
  connections.forEach((conn) => union(conn.a, conn.b));
  // A pressed push button is a closed switch: its two pins become one net.
  components.filter((c) => c.type === 'button' && c.pressed)
    .forEach((c) => union(pinKey(c.id, 'A'), pinKey(c.id, 'B')));

  // Resistive bridges: pairs of nets joined only through a resistor.
  const resistiveLinks = [];
  components.filter((c) => c.type === 'resistor').forEach((r) => {
    const a = find(pinKey(r.id, 'A'));
    const b = find(pinKey(r.id, 'B'));
    if (a !== b) resistiveLinks.push({ resistorId: r.id, nets: [a, b] });
  });

  const netPins = new Map();
  parent.forEach((_, key) => {
    const root = find(key);
    if (!netPins.has(root)) netPins.set(root, []);
    netPins.get(root).push(key);
  });

  return { find, netPins, resistiveLinks };
}

function netRoles(netPins, root, byId) {
  const roles = new Set();
  (netPins.get(root) || []).forEach((key) => {
    const [id, pin] = splitKey(key);
    const comp = byId.get(id);
    if (comp) roles.add(pinRole(comp.type, pin));
  });
  return roles;
}

// Can `root` reach a net with `role`, directly or through one resistor?
// Returns 'direct' | 'resistor' | null.
function reach(nets, byId, root, role) {
  if (netRoles(nets.netPins, root, byId).has(role)) return 'direct';
  for (const link of nets.resistiveLinks) {
    const other = link.nets[0] === root ? link.nets[1] : link.nets[1] === root ? link.nets[0] : null;
    if (other && netRoles(nets.netPins, other, byId).has(role)) return 'resistor';
  }
  return null;
}

function pinNetHas(nets, byId, component, pin, role) {
  return reach(nets, byId, nets.find(pinKey(component.id, pin)), role);
}

function connectedPins(connections) {
  const set = new Set();
  connections.forEach((c) => { set.add(c.a); set.add(c.b); });
  return set;
}

export function validateCircuit(components, connections) {
  const issues = []; // { level: 'error'|'warning', code, componentId? }
  const byId = new Map(components.map((c) => [c.id, c]));
  const wired = connectedPins(connections);
  const nets = buildNets(components, connections);
  const state = {}; // componentId -> { on, direction? }

  const real = components.filter((c) => c.type !== 'housing');
  if (real.length === 0) {
    issues.push({ level: 'error', code: 'empty' });
    return { issues, state };
  }
  if (connections.length === 0) {
    issues.push({ level: 'error', code: 'noConnections' });
    return { issues, state };
  }

  // Short circuit: one net holds both power and ground.
  nets.netPins.forEach((pins, root) => {
    const roles = netRoles(nets.netPins, root, byId);
    if (roles.has('power') && roles.has('ground')) {
      issues.push({ level: 'error', code: 'short' });
    }
  });

  real.forEach((c) => {
    const anyWired = (c.pins || []).some((p) => wired.has(pinKey(c.id, p)));
    if (!anyWired) {
      issues.push({ level: 'warning', code: 'unconnected', componentId: c.id });
      return;
    }

    if (c.type === 'led') {
      const anodePower = pinNetHas(nets, byId, c, 'ANODE', 'power');
      const anodeSignal = pinNetHas(nets, byId, c, 'ANODE', 'signal');
      const anodeGround = pinNetHas(nets, byId, c, 'ANODE', 'ground');
      const cathodeGround = pinNetHas(nets, byId, c, 'CATHODE', 'ground');
      const cathodePower = pinNetHas(nets, byId, c, 'CATHODE', 'power');
      if (anodeGround && cathodePower) {
        issues.push({ level: 'error', code: 'ledReversed', componentId: c.id });
      } else if ((anodePower || anodeSignal) && cathodeGround) {
        const feed = anodePower || anodeSignal;
        if (feed === 'direct' && anodePower === 'direct') {
          issues.push({ level: 'warning', code: 'ledNoResistor', componentId: c.id });
        }
        state[c.id] = { on: true };
      } else {
        issues.push({ level: 'warning', code: 'ledIncomplete', componentId: c.id });
      }
    }

    if (c.type === 'servo') {
      const vcc = pinNetHas(nets, byId, c, 'VCC', 'power');
      const gnd = pinNetHas(nets, byId, c, 'GND', 'ground');
      const signalNet = nets.find(pinKey(c.id, 'SIGNAL'));
      const signalFromMcu = (nets.netPins.get(signalNet) || []).some((key) => {
        const [id, pin] = splitKey(key);
        return MCU_TYPES.has(byId.get(id)?.type) && pinRole(byId.get(id).type, pin) === 'signal';
      });
      if (!vcc || !gnd) issues.push({ level: 'warning', code: 'servoPower', componentId: c.id });
      else if (!signalFromMcu) issues.push({ level: 'warning', code: 'servoSignal', componentId: c.id });
      else state[c.id] = { on: true };
    }

    if (c.type === 'ultrasonic') {
      const vcc = pinNetHas(nets, byId, c, 'VCC', 'power');
      const gnd = pinNetHas(nets, byId, c, 'GND', 'ground');
      const trig = wired.has(pinKey(c.id, 'TRIG'));
      const echo = wired.has(pinKey(c.id, 'ECHO'));
      if (!vcc || !gnd) issues.push({ level: 'warning', code: 'ultraPower', componentId: c.id });
      else if (!trig || !echo) issues.push({ level: 'warning', code: 'ultraSignal', componentId: c.id });
      else state[c.id] = { on: true };
    }

    if (c.type === 'motor') {
      const plusPower = pinNetHas(nets, byId, c, '+', 'power') || pinNetHas(nets, byId, c, '+', 'signal');
      const plusGround = pinNetHas(nets, byId, c, '+', 'ground');
      const minusPower = pinNetHas(nets, byId, c, '-', 'power') || pinNetHas(nets, byId, c, '-', 'signal');
      const minusGround = pinNetHas(nets, byId, c, '-', 'ground');
      if (plusPower && minusGround) state[c.id] = { on: true, direction: 1 };
      else if (minusPower && plusGround) state[c.id] = { on: true, direction: -1 };
      else issues.push({ level: 'warning', code: 'motorIncomplete', componentId: c.id });
    }

    if (c.type === 'buzzer') {
      const plus = pinNetHas(nets, byId, c, '+', 'power') || pinNetHas(nets, byId, c, '+', 'signal');
      const minus = pinNetHas(nets, byId, c, '-', 'ground');
      if (plus && minus) state[c.id] = { on: true };
      else if (wired.has(pinKey(c.id, '+')) && wired.has(pinKey(c.id, '-'))) {
        // Fed through an open push button is a valid circuit waiting for a press.
        const plusNet = nets.netPins.get(nets.find(pinKey(c.id, '+'))) || [];
        const viaButton = plusNet.some((key) => byId.get(key.slice(0, key.indexOf(':')))?.type === 'button');
        if (!viaButton) issues.push({ level: 'warning', code: 'buzzerIncomplete', componentId: c.id });
      }
    }

    if (c.type === 'potentiometer' || c.type === 'dht11' || c.type === 'relay') {
      const vcc = pinNetHas(nets, byId, c, 'VCC', 'power');
      const gnd = pinNetHas(nets, byId, c, 'GND', 'ground');
      const signalPin = c.type === 'potentiometer' ? 'OUT' : c.type === 'dht11' ? 'DATA' : 'IN';
      const signalWired = wired.has(pinKey(c.id, signalPin));
      if (!vcc || !gnd) issues.push({ level: 'warning', code: 'modulePower', componentId: c.id });
      else if (!signalWired) issues.push({ level: 'warning', code: 'moduleSignal', componentId: c.id, pin: signalPin });
      else state[c.id] = { on: true, value: c.value01 ?? 0.5 };
    }

    if (MCU_TYPES.has(c.type)) {
      // A GPIO tied straight to power or ground can damage the pin.
      (c.pins || []).forEach((pin) => {
        if (pinRole(c.type, pin) !== 'signal') return;
        if (!wired.has(pinKey(c.id, pin))) return;
        const roles = netRoles(nets.netPins, nets.find(pinKey(c.id, pin)), byId);
        if (roles.has('power') || roles.has('ground')) {
          issues.push({ level: 'warning', code: 'gpioTied', componentId: c.id, pin });
        }
      });
      state[c.id] = { on: true };
    }
  });

  return { issues, state };
}

export function hasErrors(issues) {
  return issues.some((i) => i.level === 'error');
}

// Colour for a wire, from the roles at its two ends.
export function wireKind(components, connection) {
  const byId = new Map(components.map((c) => [c.id, c]));
  const roles = [connection.a, connection.b].map((key) => {
    const [id, pin] = splitKey(key);
    const comp = byId.get(id);
    return comp ? pinRole(comp.type, pin) : 'signal';
  });
  if (roles.includes('power') || roles.includes('motor-plus')) return 'power';
  if (roles.includes('ground') || roles.includes('motor-minus')) return 'ground';
  if (roles.includes('anode') || roles.includes('cathode') || roles.includes('passive')) return 'signal';
  return 'signal';
}
