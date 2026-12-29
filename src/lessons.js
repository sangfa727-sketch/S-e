// Guided example circuits. Each lesson loads a ready-wired workspace the
// user can Run immediately, then modify. Text is bilingual EN / Myanmar.

const PINS = {
  esp32: ['3V3', 'GND', 'GPIO18', 'GPIO23', 'GPIO25'],
  arduino: ['5V', 'GND', 'D13', 'D9', 'A0'],
  breadboard: ['POWER+', 'POWER-', 'ROW-A', 'ROW-B'],
  led: ['ANODE', 'CATHODE'],
  resistor: ['A', 'B'],
  servo: ['VCC', 'GND', 'SIGNAL'],
  ultrasonic: ['VCC', 'TRIG', 'ECHO', 'GND'],
  motor: ['+', '-'],
  button: ['A', 'B'],
  buzzer: ['+', '-'],
  potentiometer: ['VCC', 'GND', 'OUT'],
  dht11: ['VCC', 'DATA', 'GND'],
  relay: ['VCC', 'GND', 'IN'],
};
const VALUES = {
  esp32: 'ESP32 DevKit', arduino: 'Arduino Uno', breadboard: 'Standard', led: 'Red LED',
  resistor: '220 Ω', servo: 'SG90', ultrasonic: 'HC-SR04', motor: 'DC Motor',
  button: 'Push Button', buzzer: 'Active Buzzer', potentiometer: '10kΩ Pot',
  dht11: 'DHT11', relay: 'Relay Module',
};
const DIMS = {
  esp32: { width: 55, depth: 28, height: 13 }, arduino: { width: 68.6, depth: 53.4, height: 15 },
  breadboard: { width: 83, depth: 55, height: 10 }, led: { width: 5, depth: 5, height: 8.6 },
  resistor: { width: 2.3, depth: 2.3, height: 6.3 }, servo: { width: 23, depth: 12.2, height: 29 },
  ultrasonic: { width: 45, depth: 20, height: 15 }, motor: { width: 25, depth: 25, height: 30 },
  button: { width: 12, depth: 12, height: 7 }, buzzer: { width: 12, depth: 12, height: 9 },
  potentiometer: { width: 17, depth: 17, height: 20 }, dht11: { width: 15, depth: 6, height: 20 },
  relay: { width: 50, depth: 26, height: 19 },
};

let seq = 0;
function make(type, x, z, extra = {}) {
  seq += 1;
  return {
    id: `${type}-lesson${seq}`, type, pins: PINS[type], value: VALUES[type],
    x, y: 0, z, xMm: x * 20, yMm: 0, zMm: z * 20, rx: 0, ry: 0, rz: 0,
    dimensions: DIMS[type], ...extra,
  };
}
const wire = (a, b) => ({ a, b });

export const lessons = [
  {
    id: 'led-blink',
    title: { en: '1 · Light an LED safely', my: '၁ · LED ကို ဘေးကင်းစွာ လင်းစေခြင်း' },
    goal: {
      en: 'GPIO18 drives an LED through a 220Ω resistor. The resistor limits current so the LED does not burn out.',
      my: 'GPIO18 က LED ကို 220Ω resistor ကြားခံ၍ မောင်းသည်။ Resistor က လျှပ်စီးကို ကန့်သတ်ပေးလို့ LED မလောင်ပါ။',
    },
    steps: {
      en: ['Press Run — the LED glows.', 'Press Test Circuit — no problems.', 'Delete the resistor wire and connect GPIO18 straight to ANODE, then Test again to see the warning.', 'Export Code to get the blink sketch.'],
      my: ['Run နှိပ်ပါ — LED လင်းလာမည်။', 'Test Circuit နှိပ်ပါ — ပြဿနာ မရှိပါ။', 'Resistor wire ကို ဖျက်ပြီး GPIO18 ကို ANODE နဲ့ တိုက်ရိုက်ချိတ်ကာ Test ထပ်နှိပ်၍ သတိပေးချက် ကြည့်ပါ။', 'Code ထုတ်ပြီး blink sketch ရယူပါ။'],
    },
    build() {
      seq = 0;
      const esp = make('esp32', -2.6, 0);
      const resistor = make('resistor', -0.4, 0.9);
      const led = make('led', 1.2, 0.9);
      return {
        components: [esp, resistor, led],
        connections: [
          wire(`${esp.id}:GPIO18`, `${resistor.id}:A`),
          wire(`${resistor.id}:B`, `${led.id}:ANODE`),
          wire(`${led.id}:CATHODE`, `${esp.id}:GND`),
        ],
      };
    },
  },
  {
    id: 'button-buzzer',
    title: { en: '2 · Button + buzzer alarm', my: '၂ · ခလုတ် + buzzer အချက်ပေး' },
    goal: {
      en: '3V3 feeds a buzzer through a push button. The buzzer only sounds while the button is pressed.',
      my: '3V3 က buzzer ကို ခလုတ်ကြားခံ၍ ကျွေးသည်။ ခလုတ် နှိပ်ထားချိန်မှသာ buzzer မြည်သည်။',
    },
    steps: {
      en: ['Press Run, then select the button and tap Press in the inspector — the buzzer sounds.', 'Release it and the sound stops.', 'Notice Test Circuit stays happy: an open button is a valid circuit.'],
      my: ['Run နှိပ်ပြီး ခလုတ်ကို ရွေးကာ inspector ထဲက Press ကို နှိပ်ပါ — buzzer မြည်လာမည်။', 'လွှတ်လိုက်ရင် အသံ ရပ်သွားမည်။', 'Test Circuit က အောင်နေဆဲဖြစ်တာ သတိထားပါ — ခလုတ် မနှိပ်ထားတာလည်း circuit အမှန်ပဲ ဖြစ်သည်။'],
    },
    build() {
      seq = 0;
      const esp = make('esp32', -2.8, 0);
      const button = make('button', -0.5, 0.9, { pressed: false });
      const buzzer = make('buzzer', 1.4, 0.9);
      return {
        components: [esp, button, buzzer],
        connections: [
          wire(`${esp.id}:3V3`, `${button.id}:A`),
          wire(`${button.id}:B`, `${buzzer.id}:+`),
          wire(`${buzzer.id}:-`, `${esp.id}:GND`),
        ],
      };
    },
  },
  {
    id: 'distance-servo',
    title: { en: '3 · Distance sensor + servo', my: '၃ · အကွာအဝေး sensor + servo' },
    goal: {
      en: 'An HC-SR04 measures distance (TRIG/ECHO) while a servo sweeps. Both need power, ground and a signal pin.',
      my: 'HC-SR04 က အကွာအဝေး တိုင်းပြီး (TRIG/ECHO) servo က လှည့်နေသည်။ နှစ်ခုလုံး power, ground နှင့် signal pin လိုသည်။',
    },
    steps: {
      en: ['Press Run — the servo sweeps and the sensor pulses.', 'Export Code: the sketch prints distance in cm and sweeps the servo.', 'Try removing the servo SIGNAL wire and Test — see what is reported.'],
      my: ['Run နှိပ်ပါ — servo လှည့်ပြီး sensor လှုပ်ရှားလာမည်။', 'Code ထုတ်ပါ — sketch က အကွာအဝေးကို cm နဲ့ ပြပြီး servo လှည့်ပေးမည်။', 'Servo SIGNAL wire ကို ဖျက်ပြီး Test နှိပ်၍ ဘာပြလဲ ကြည့်ပါ။'],
    },
    build() {
      seq = 0;
      const esp = make('esp32', -3, 0);
      const ultra = make('ultrasonic', 0.2, -1);
      const servo = make('servo', 1.8, 1);
      return {
        components: [esp, ultra, servo],
        connections: [
          wire(`${esp.id}:3V3`, `${ultra.id}:VCC`),
          wire(`${esp.id}:GND`, `${ultra.id}:GND`),
          wire(`${esp.id}:GPIO18`, `${ultra.id}:TRIG`),
          wire(`${esp.id}:GPIO23`, `${ultra.id}:ECHO`),
          wire(`${esp.id}:3V3`, `${servo.id}:VCC`),
          wire(`${esp.id}:GND`, `${servo.id}:GND`),
          wire(`${esp.id}:GPIO25`, `${servo.id}:SIGNAL`),
        ],
      };
    },
  },
];
