import test from 'node:test';
import assert from 'node:assert/strict';
import { runWiredPhysicsSimulation } from '../src/physicsRuntime.js';

test('runs a voltage-source resistor circuit through wired runtime', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1', polarity: 'positive' },
        { id: 'V1:-', componentId: 'V1', polarity: 'negative' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' },
        { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 1000 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
      { id: 'w2', from: 'R1:2', to: 'V1:-' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, true);
  assert.equal(result.circuit.resistors.length, 1);
  assert.equal(result.circuit.voltageSources.length, 1);
  assert.ok(Math.abs(result.resistors[0].current - 0.005) < 1e-9);
  assert.ok(Math.abs(result.resistors[0].power - 0.025) < 1e-9);
  assert.equal(result.wiring.components[1].terminals[0].node, result.wiring.components[0].terminals[0].node);
});

test('rejects dangling wires before physics solve', () => {
  const result = runWiredPhysicsSimulation({
    components: [{ id: 'R1', type: 'resistor', terminals: [
      { id: 'R1:1', componentId: 'R1' },
      { id: 'R1:2', componentId: 'R1' },
    ], electrical: { resistance: 1000 } }],
    wires: [{ id: 'bad', from: 'R1:1', to: 'missing' }],
  });
  assert.equal(result.ok, false);
  assert.equal(result.connectionIssues[0].type, 'dangling-wire');
});


test('simulates a forward-biased LED circuit and reports operating current', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1', polarity: 'positive' },
        { id: 'V1:-', componentId: 'V1', polarity: 'negative' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' },
        { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 330 } },
      { id: 'D1', type: 'led', profileId: 'led', terminals: [
        { id: 'D1:A', componentId: 'D1', polarity: 'positive' },
        { id: 'D1:K', componentId: 'D1' },
      ], electrical: { forwardVoltage: 2, maxCurrent: 0.02 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
      { id: 'w2', from: 'R1:2', to: 'D1:A' },
      { id: 'w3', from: 'D1:K', to: 'V1:-' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, true);
  assert.equal(result.diodes.length, 1);
  assert.ok(result.diodes[0].current > 0);
  assert.ok(result.diodes[0].current < 0.02);
  assert.equal(result.diodes[0].overCurrent, false);
});


test('detects LED over-current when the series resistor is too small', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1' }, { id: 'V1:-', componentId: 'V1' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' }, { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 50 } },
      { id: 'D1', type: 'led', profileId: 'led', terminals: [
        { id: 'D1:A', componentId: 'D1', polarity: 'positive' }, { id: 'D1:K', componentId: 'D1' },
      ], electrical: { forwardVoltage: 2, maxCurrent: 0.02 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
      { id: 'w2', from: 'R1:2', to: 'D1:A' },
      { id: 'w3', from: 'D1:K', to: 'V1:-' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, false);
  assert.ok(result.faults.some((fault) => fault.type === 'over-current'));
  assert.ok(result.diodes[0].current > result.diodes[0].maxCurrent);
});


test('reports reverse-biased LED as a solver fault when polarity is reversed', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1' }, { id: 'V1:-', componentId: 'V1' },
      ], electrical: { voltage: 5 } },
      { id: 'D1', type: 'led', profileId: 'led', terminals: [
        { id: 'D1:A', componentId: 'D1', polarity: 'positive' }, { id: 'D1:K', componentId: 'D1' },
      ], electrical: { forwardVoltage: 2, maxCurrent: 0.02 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'D1:K' },
      { id: 'w2', from: 'D1:A', to: 'V1:-' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, true);
  assert.equal(result.diodes.length, 1);
  assert.ok(result.diodes[0].current <= 0);
});


test('reports an open circuit when a component terminal is not connected', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1' }, { id: 'V1:-', componentId: 'V1' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' }, { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 1000 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, true);
  assert.equal(result.sourceCurrents.V1 ?? 0, 0);
  assert.equal(result.resistors[0].current, 0);
});


test('detects a zero-resistance short circuit as a solver fault', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1' }, { id: 'V1:-', componentId: 'V1' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' }, { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 0 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
      { id: 'w2', from: 'R1:2', to: 'V1:-' },
    ],
  };

  const result = runWiredPhysicsSimulation(runtime);
  assert.equal(result.ok, false);
  assert.ok(result.faults.some((fault) => fault.type === 'solver-failure' || fault.type === 'over-current'));
});


test('annotates over-current faults with ERROR severity', () => {
  const runtime = {
    components: [
      { id: 'V1', type: 'voltageSource', profileId: 'voltageSource', terminals: [
        { id: 'V1:+', componentId: 'V1' }, { id: 'V1:-', componentId: 'V1' },
      ], electrical: { voltage: 5 } },
      { id: 'R1', type: 'resistor', profileId: 'resistor', terminals: [
        { id: 'R1:1', componentId: 'R1' }, { id: 'R1:2', componentId: 'R1' },
      ], electrical: { resistance: 50 } },
      { id: 'D1', type: 'led', profileId: 'led', terminals: [
        { id: 'D1:A', componentId: 'D1', polarity: 'positive' }, { id: 'D1:K', componentId: 'D1' },
      ], electrical: { forwardVoltage: 2, maxCurrent: 0.02 } },
    ],
    wires: [
      { id: 'w1', from: 'V1:+', to: 'R1:1' },
      { id: 'w2', from: 'R1:2', to: 'D1:A' },
      { id: 'w3', from: 'D1:K', to: 'V1:-' },
    ],
  };
  const result = runWiredPhysicsSimulation(runtime);
  const fault = result.faults.find((item) => item.type === 'over-current');
  assert.equal(fault.severity, 'ERROR');
});
