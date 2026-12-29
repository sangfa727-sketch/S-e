import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSketch, mcuPinMap } from './codegen.js';

const comp = (id, type, pins, extra = {}) => ({ id, type, pins, ...extra });
const wire = (a, b) => ({ a, b });
const esp = comp('esp32-1', 'esp32', ['3V3', 'GND', 'GPIO18', 'GPIO23', 'GPIO25']);

test('LED through resistor exports blink sketch on the right GPIO', () => {
  const led = comp('led-1', 'led', ['ANODE', 'CATHODE']);
  const resistor = comp('resistor-1', 'resistor', ['A', 'B']);
  const sketch = generateSketch([esp, led, resistor], [
    wire('esp32-1:GPIO18', 'resistor-1:A'),
    wire('resistor-1:B', 'led-1:ANODE'),
    wire('led-1:CATHODE', 'esp32-1:GND'),
  ]);
  assert.match(sketch, /#define LED_PIN 18/);
  assert.match(sketch, /digitalWrite\(LED_PIN, HIGH\)/);
});

test('servo + ultrasonic export includes and pins', () => {
  const servo = comp('servo-1', 'servo', ['VCC', 'GND', 'SIGNAL']);
  const ultra = comp('ultrasonic-1', 'ultrasonic', ['VCC', 'TRIG', 'ECHO', 'GND']);
  const sketch = generateSketch([esp, servo, ultra], [
    wire('esp32-1:GPIO23', 'servo-1:SIGNAL'),
    wire('esp32-1:GPIO18', 'ultrasonic-1:TRIG'),
    wire('esp32-1:GPIO25', 'ultrasonic-1:ECHO'),
  ]);
  assert.match(sketch, /ESP32Servo\.h/);
  assert.match(sketch, /#define SERVO_PIN 23/);
  assert.match(sketch, /#define TRIG_PIN 18/);
  assert.match(sketch, /#define ECHO_PIN 25/);
  assert.match(sketch, /pulseIn\(ECHO_PIN/);
});

test('no MCU gives guidance instead of a broken sketch', () => {
  const led = comp('led-1', 'led', ['ANODE', 'CATHODE']);
  assert.match(generateSketch([led], []), /Add an ESP32 or Arduino/);
});

test('MCU with nothing wired gives wiring guidance', () => {
  assert.match(generateSketch([esp], []), /No component signal pins/);
});

test('mcuPinMap follows a pressed button but not a released one', () => {
  const button = comp('button-1', 'button', ['A', 'B'], { pressed: true });
  const led = comp('led-1', 'led', ['ANODE', 'CATHODE']);
  const conns = [wire('esp32-1:GPIO18', 'button-1:A'), wire('button-1:B', 'led-1:ANODE')];
  assert.equal(mcuPinMap([esp, button, led], conns).pins['led-1'].ANODE, '18');
  const released = comp('button-1', 'button', ['A', 'B'], { pressed: false });
  assert.equal(mcuPinMap([esp, released, led], conns).pins['led-1'].ANODE, undefined);
});
