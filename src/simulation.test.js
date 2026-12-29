import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCircuit, hasErrors } from './simulation.js';

const comp = (id, type, pins) => ({ id, type, pins });
const wire = (a, b) => ({ a, b });

const esp = comp('esp32-1', 'esp32', ['3V3', 'GND', 'GPIO18', 'GPIO23', 'GPIO25']);
const led = comp('led-1', 'led', ['ANODE', 'CATHODE']);
const resistor = comp('resistor-1', 'resistor', ['A', 'B']);
const servo = comp('servo-1', 'servo', ['VCC', 'GND', 'SIGNAL']);
const motor = comp('motor-1', 'motor', ['+', '-']);

test('empty workspace is an error, not a pass', () => {
  const { issues } = validateCircuit([], []);
  assert.equal(hasErrors(issues), true);
  assert.equal(issues[0].code, 'empty');
});

test('components with no wires are an error', () => {
  const { issues } = validateCircuit([esp, led], []);
  assert.equal(issues[0].code, 'noConnections');
});

test('LED through a resistor from GPIO lights with no issues', () => {
  const { issues, state } = validateCircuit(
    [esp, led, resistor],
    [wire('esp32-1:GPIO18', 'resistor-1:A'), wire('resistor-1:B', 'led-1:ANODE'), wire('led-1:CATHODE', 'esp32-1:GND')],
  );
  assert.deepEqual(issues, []);
  assert.equal(state['led-1'].on, true);
});

test('LED straight to 3V3 warns about the missing resistor but lights', () => {
  const { issues, state } = validateCircuit(
    [esp, led],
    [wire('esp32-1:3V3', 'led-1:ANODE'), wire('led-1:CATHODE', 'esp32-1:GND')],
  );
  assert.equal(issues.some((i) => i.code === 'ledNoResistor'), true);
  assert.equal(state['led-1'].on, true);
});

test('reversed LED is an error and stays dark', () => {
  const { issues, state } = validateCircuit(
    [esp, led],
    [wire('esp32-1:GND', 'led-1:ANODE'), wire('led-1:CATHODE', 'esp32-1:3V3')],
  );
  assert.equal(issues.some((i) => i.code === 'ledReversed'), true);
  assert.equal(state['led-1'], undefined);
});

test('power wired to ground is a short circuit error', () => {
  const { issues } = validateCircuit([esp], [wire('esp32-1:3V3', 'esp32-1:GND')]);
  assert.equal(issues.some((i) => i.code === 'short'), true);
  assert.equal(hasErrors(issues), true);
});

test('half-wired LED warns instead of passing', () => {
  const { issues, state } = validateCircuit([esp, led], [wire('esp32-1:GPIO18', 'led-1:ANODE')]);
  assert.equal(issues.some((i) => i.code === 'ledIncomplete'), true);
  assert.equal(state['led-1'], undefined);
});

test('servo with power, ground and MCU signal runs', () => {
  const { issues, state } = validateCircuit(
    [esp, servo],
    [wire('esp32-1:3V3', 'servo-1:VCC'), wire('esp32-1:GND', 'servo-1:GND'), wire('esp32-1:GPIO23', 'servo-1:SIGNAL')],
  );
  assert.deepEqual(issues, []);
  assert.equal(state['servo-1'].on, true);
});

test('servo without signal warns and does not run', () => {
  const { issues, state } = validateCircuit(
    [esp, servo],
    [wire('esp32-1:3V3', 'servo-1:VCC'), wire('esp32-1:GND', 'servo-1:GND')],
  );
  assert.equal(issues.some((i) => i.code === 'servoSignal'), true);
  assert.equal(state['servo-1'], undefined);
});

test('motor polarity decides spin direction', () => {
  const fwd = validateCircuit([esp, motor], [wire('esp32-1:3V3', 'motor-1:+'), wire('esp32-1:GND', 'motor-1:-')]);
  assert.equal(fwd.state['motor-1'].direction, 1);
  const rev = validateCircuit([esp, motor], [wire('esp32-1:GND', 'motor-1:+'), wire('esp32-1:3V3', 'motor-1:-')]);
  assert.equal(rev.state['motor-1'].direction, -1);
});

test('unconnected component is named as a warning', () => {
  const { issues } = validateCircuit(
    [esp, led, motor],
    [wire('esp32-1:3V3', 'led-1:ANODE'), wire('led-1:CATHODE', 'esp32-1:GND')],
  );
  const un = issues.find((i) => i.code === 'unconnected');
  assert.equal(un.componentId, 'motor-1');
});

test('GPIO tied to ground warns', () => {
  const { issues } = validateCircuit([esp, led], [
    wire('esp32-1:GPIO18', 'esp32-1:GND'),
    wire('esp32-1:3V3', 'led-1:ANODE'),
    wire('led-1:CATHODE', 'esp32-1:GND'),
  ]);
  assert.equal(issues.some((i) => i.code === 'gpioTied' && i.pin === 'GPIO18'), true);
});

test('buzzer sounds only while the button is pressed', () => {
  const button = comp('button-1', 'button', ['A', 'B'], { pressed: false });
  const buzzer = comp('buzzer-1', 'buzzer', ['+', '-']);
  const conns = [wire('esp32-1:3V3', 'button-1:A'), wire('button-1:B', 'buzzer-1:+'), wire('buzzer-1:-', 'esp32-1:GND')];
  const open = validateCircuit([esp, button, buzzer], conns);
  assert.equal(open.state['buzzer-1'], undefined);
  assert.deepEqual(open.issues, []);
  const pressed = validateCircuit([esp, { ...button, pressed: true }, buzzer], conns);
  assert.equal(pressed.state['buzzer-1'].on, true);
});

test('relay needs power, ground and IN signal', () => {
  const relay = comp('relay-1', 'relay', ['VCC', 'GND', 'IN']);
  const partial = validateCircuit([esp, relay], [wire('esp32-1:3V3', 'relay-1:VCC'), wire('esp32-1:GND', 'relay-1:GND')]);
  assert.equal(partial.issues.some((i) => i.code === 'moduleSignal'), true);
  const full = validateCircuit([esp, relay], [
    wire('esp32-1:3V3', 'relay-1:VCC'), wire('esp32-1:GND', 'relay-1:GND'), wire('esp32-1:GPIO18', 'relay-1:IN'),
  ]);
  assert.equal(full.state['relay-1'].on, true);
});
