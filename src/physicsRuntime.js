import { simulateCircuit, evaluateComponent } from './physicsEngine.js';
import { assignElectricalNodes, detectElectricalConnectionIssues } from './wiringRuntime.js';

function normalizeTerminal(terminal) {
  return {
    id: String(terminal.id),
    componentId: String(terminal.componentId),
    node: terminal.node == null ? null : String(terminal.node),
    polarity: terminal.polarity ?? null,
  };
}

function normalizeComponent(component) {
  return {
    id: String(component.id),
    type: component.type ?? 'unknown',
    profileId: component.profileId ?? component.type ?? null,
    terminals: (component.terminals ?? []).map(normalizeTerminal),
    electrical: component.electrical ?? {},
  };
}

export function createPhysicsRuntime({ components = [], wires = [] } = {}) {
  return {
    components: components.map(normalizeComponent),
    wires: wires.map((wire) => ({
      id: String(wire.id),
      from: String(wire.from),
      to: String(wire.to),
    })),
  };
}

export function buildCircuitFromRuntime(runtime) {
  const components = runtime.components;
  const nodes = [...new Set(
    runtime.wires.flatMap((wire) => [wire.from, wire.to])
  )];

  const resistors = [];
  const diodes = [];
  const voltageSources = [];

  for (const component of components) {
    const terminals = component.terminals;
    if (component.type === 'resistor' && terminals.length >= 2) {
      resistors.push({
        id: component.id,
        from: terminals[0].node,
        to: terminals[1].node,
        resistance: Number(component.electrical.resistance),
      });
    } else if ((component.type === 'led' || component.type === 'diode') && terminals.length >= 2) {
      diodes.push({
        id: component.id,
        anode: terminals[0].node,
        cathode: terminals[1].node,
        forwardVoltage: Number(component.electrical.forwardVoltage),
        maxCurrent: Number(component.electrical.maxCurrent),
      });
    } else if (component.type === 'voltageSource' && terminals.length >= 2) {
      voltageSources.push({
        id: component.id,
        positive: terminals[0].node,
        negative: terminals[1].node,
        voltage: Number(component.electrical.voltage),
      });
    }
  }

  return { nodes, resistors, diodes, voltageSources };
}

export function runPhysicsSimulation(runtime, limits = {}) {
  const circuit = buildCircuitFromRuntime(runtime);
  const simulation = simulateCircuit({ ...circuit, limits });

  const componentReports = runtime.components.map((component) => {
    const terminalVoltages = component.terminals.map((terminal) => ({
      terminalId: terminal.id,
      voltage: simulation.nodeVoltages?.[terminal.node] ?? null,
    }));
    const solved = simulation.resistors?.find((item) => item.id === component.id)
      ?? simulation.diodes?.find((item) => item.id === component.id);
    const current = Number.isFinite(solved?.current) ? solved.current : 0;
    const voltage = terminalVoltages[0]?.voltage ?? 0;
    const power = Math.abs(voltage * current);

    return {
      componentId: component.id,
      profileId: component.profileId,
      terminalVoltages,
      current,
      power,
      validation: evaluateComponent({
        profileId: component.profileId,
        voltage,
        current,
        power,
        polarity: component.terminals[0]?.polarity,
      }),
    };
  });

  return {
    ...simulation,
    circuit,
    components: componentReports,
  };
}


export function runWiredPhysicsSimulation(wiringRuntime, limits = {}) {
  const connectionCheck = detectElectricalConnectionIssues(wiringRuntime);
  if (!connectionCheck.ok) {
    return {
      ok: false,
      connectionIssues: connectionCheck.issues,
      circuit: null,
      components: [],
    };
  }

  const assigned = assignElectricalNodes(wiringRuntime);
  const runtime = createPhysicsRuntime(assigned);
  const simulation = runPhysicsSimulation(runtime, limits);

  return {
    ok: true,
    ...simulation,
    wiring: assigned,
  };
}
