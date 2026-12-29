// Generate an Arduino/ESP32 sketch from the wired circuit.
// Pure logic: looks at which MCU pins each component is wired to and emits
// a starter sketch the user can paste into Arduino IDE.

const MCU_TYPES = new Set(['esp32', 'arduino']);

function pinNumber(pin) {
  if (/^GPIO(\d+)$/.test(pin)) return pin.replace('GPIO', '');
  if (/^D(\d+)$/.test(pin)) return pin.slice(1);
  if (/^A\d+$/.test(pin)) return pin;
  return null;
}

// Map: componentId -> { pinName: mcuPinNumber } for pins wired to an MCU,
// following wires directly and through a resistor or pressed button.
export function mcuPinMap(components, connections) {
  const byId = new Map(components.map((c) => [c.id, c]));
  const adjacency = new Map();
  const link = (a, b) => {
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a).push(b);
  };
  connections.forEach((c) => { link(c.a, c.b); link(c.b, c.a); });
  components.forEach((c) => {
    if (c.type === 'resistor') { link(`${c.id}:A`, `${c.id}:B`); link(`${c.id}:B`, `${c.id}:A`); }
    if (c.type === 'button' && c.pressed) { link(`${c.id}:A`, `${c.id}:B`); link(`${c.id}:B`, `${c.id}:A`); }
  });

  const mcu = components.find((c) => MCU_TYPES.has(c.type));
  const result = {};
  if (!mcu) return { mcu: null, pins: result };

  components.forEach((c) => {
    if (MCU_TYPES.has(c.type)) return;
    result[c.id] = {};
    (c.pins || []).forEach((pin) => {
      const start = `${c.id}:${pin}`;
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const key = queue.shift();
        const [id, p] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
        if (id === mcu.id) {
          const num = pinNumber(p);
          if (num !== null) result[c.id][pin] = num;
          continue;
        }
        (adjacency.get(key) || []).forEach((next) => {
          if (!seen.has(next)) { seen.add(next); queue.push(next); }
        });
        void byId;
      }
    });
  });
  return { mcu, pins: result };
}

export function generateSketch(components, connections) {
  const { mcu, pins } = mcuPinMap(components, connections);
  if (!mcu) {
    return '// Stailla Electronic Lab\n// Add an ESP32 or Arduino Uno and wire your components first,\n// then export again to get a starter sketch.\n';
  }
  const isEsp32 = mcu.type === 'esp32';
  const defines = [];
  const setup = [];
  const loop = [];
  const includes = [];
  const globals = [];
  const used = (type) => components.filter((c) => c.type === type);
  const pinOf = (comp, pin) => pins[comp.id]?.[pin];

  used('led').forEach((c, i) => {
    const p = pinOf(c, 'ANODE');
    if (p === undefined) return;
    const name = `LED_PIN${i ? '_' + (i + 1) : ''}`;
    defines.push(`#define ${name} ${p}`);
    setup.push(`  pinMode(${name}, OUTPUT);`);
    loop.push(`  digitalWrite(${name}, HIGH);  // LED on`, '  delay(500);', `  digitalWrite(${name}, LOW);   // LED off`, '  delay(500);');
  });

  used('buzzer').forEach((c) => {
    const p = pinOf(c, '+');
    if (p === undefined) return;
    defines.push(`#define BUZZER_PIN ${p}`);
    setup.push('  pinMode(BUZZER_PIN, OUTPUT);');
    loop.push('  tone(BUZZER_PIN, 2000, 200);  // beep', '  delay(600);');
  });

  used('servo').forEach((c) => {
    const p = pinOf(c, 'SIGNAL');
    if (p === undefined) return;
    includes.push(isEsp32 ? '#include <ESP32Servo.h>' : '#include <Servo.h>');
    globals.push('Servo servo;');
    defines.push(`#define SERVO_PIN ${p}`);
    setup.push('  servo.attach(SERVO_PIN);');
    loop.push('  for (int angle = 0; angle <= 180; angle += 5) { servo.write(angle); delay(30); }',
      '  for (int angle = 180; angle >= 0; angle -= 5) { servo.write(angle); delay(30); }');
  });

  used('ultrasonic').forEach((c) => {
    const trig = pinOf(c, 'TRIG');
    const echo = pinOf(c, 'ECHO');
    if (trig === undefined || echo === undefined) return;
    defines.push(`#define TRIG_PIN ${trig}`, `#define ECHO_PIN ${echo}`);
    setup.push('  pinMode(TRIG_PIN, OUTPUT);', '  pinMode(ECHO_PIN, INPUT);');
    loop.push(
      '  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);',
      '  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);',
      '  digitalWrite(TRIG_PIN, LOW);',
      '  long duration = pulseIn(ECHO_PIN, HIGH);',
      '  float distanceCm = duration * 0.0343 / 2;',
      '  Serial.print("Distance: "); Serial.print(distanceCm); Serial.println(" cm");',
      '  delay(500);',
    );
  });

  used('dht11').forEach((c) => {
    const p = pinOf(c, 'DATA');
    if (p === undefined) return;
    includes.push('#include <DHT.h>  // install "DHT sensor library" by Adafruit');
    defines.push(`#define DHT_PIN ${p}`, '#define DHT_TYPE DHT11');
    globals.push('DHT dht(DHT_PIN, DHT_TYPE);');
    setup.push('  dht.begin();');
    loop.push(
      '  float humidity = dht.readHumidity();',
      '  float temperature = dht.readTemperature();',
      '  Serial.print("Temp: "); Serial.print(temperature);',
      '  Serial.print(" C  Humidity: "); Serial.print(humidity); Serial.println(" %");',
      '  delay(2000);',
    );
  });

  used('potentiometer').forEach((c) => {
    const p = pinOf(c, 'OUT');
    if (p === undefined) return;
    defines.push(`#define POT_PIN ${p}`);
    loop.push('  int potValue = analogRead(POT_PIN);  // 0-4095 on ESP32, 0-1023 on Uno',
      '  Serial.print("Pot: "); Serial.println(potValue);', '  delay(200);');
  });

  used('button').forEach((c) => {
    const p = pinOf(c, 'A') ?? pinOf(c, 'B');
    if (p === undefined) return;
    defines.push(`#define BUTTON_PIN ${p}`);
    setup.push('  pinMode(BUTTON_PIN, INPUT_PULLUP);');
    loop.push('  if (digitalRead(BUTTON_PIN) == LOW) {',
      '    Serial.println("Button pressed");',
      '    delay(200);  // simple debounce',
      '  }');
  });

  used('relay').forEach((c) => {
    const p = pinOf(c, 'IN');
    if (p === undefined) return;
    defines.push(`#define RELAY_PIN ${p}`);
    setup.push('  pinMode(RELAY_PIN, OUTPUT);');
    loop.push('  digitalWrite(RELAY_PIN, HIGH);  // relay on (some modules are active LOW)',
      '  delay(1000);', '  digitalWrite(RELAY_PIN, LOW);   // relay off', '  delay(1000);');
  });

  used('motor').forEach((c) => {
    const p = pinOf(c, '+');
    if (p === undefined) return;
    defines.push(`#define MOTOR_PIN ${p}  // use a transistor/driver (e.g. L298N), never drive a motor from a GPIO pin directly`);
    setup.push('  pinMode(MOTOR_PIN, OUTPUT);');
    loop.push('  digitalWrite(MOTOR_PIN, HIGH);  // motor on via driver', '  delay(1000);',
      '  digitalWrite(MOTOR_PIN, LOW);   // motor off', '  delay(1000);');
  });

  if (defines.length === 0) {
    return `// Stailla Electronic Lab — ${isEsp32 ? 'ESP32' : 'Arduino Uno'}\n// No component signal pins are wired to the ${isEsp32 ? 'ESP32' : 'Arduino'} yet.\n// Wire e.g. GPIO18 -> resistor -> LED anode, LED cathode -> GND, then export again.\n`;
  }

  return [
    `// Stailla Electronic Lab — generated starter sketch (${isEsp32 ? 'ESP32' : 'Arduino Uno'})`,
    '// Check pin numbers against your wiring before uploading.',
    '',
    ...includes,
    ...(includes.length ? [''] : []),
    ...defines,
    ...(globals.length ? ['', ...globals] : []),
    '',
    'void setup() {',
    '  Serial.begin(115200);',
    ...setup,
    '}',
    '',
    'void loop() {',
    ...loop,
    '}',
    '',
  ].join('\n');
}
