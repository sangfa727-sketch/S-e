# Stailla Electronic Lab

Stailla Electronic Lab is the foundation for a bilingual (English / Myanmar) 3D electronics design and simulation platform.

## Current foundation

- Three.js 3D workspace
- Component catalog with ESP32, Arduino Uno, breadboard, LED, resistor, push button, buzzer, potentiometer, DHT11, relay, servo, ultrasonic sensor and DC motor
- Selectable 3D components
- Pin-to-pin connection interaction with coloured 3D wires (power / ground / signal)
- Real circuit validation: short circuits, reversed or resistor-less LEDs, unconnected components, servo/ultrasonic/motor wiring, GPIO tied to power/ground (EN / Myanmar messages)
- Real simulation: Run checks the circuit first, then energised LEDs glow, DC motors spin (direction follows polarity) and servos sweep
- Delete components and individual wires; workspace autosaves to the browser and restores on reload
- Interactive parts: press the push button (buzzer really sounds while energised), turn the potentiometer knob, DHT11 simulated reading, relay indicator LED
- Guided lessons (EN / Myanmar): LED safely, button + buzzer alarm, distance sensor + servo — each loads a ready-wired circuit
- Arduino/ESP32 code export: generates a starter sketch from the actual wiring (LED, buzzer, servo, HC-SR04, DHT11, potentiometer, button, relay, motor) with copy and .ino download
- English / Myanmar UI switching
- Run / stop / reset / test controls
- Responsive dark engineering workspace: phone layout puts the 3D workspace first with a swipeable component row and a bottom-sheet inspector (tablet: right sheet)
- Recognisable component models (ESP32/Arduino boards with headers and USB, breadboard with rails and holes, banded resistor, HC-SR04 eyes, servo, motor can) with pin name labels
- Orbit camera: drag empty space to rotate, scroll/pinch or ＋/－ buttons to zoom, ⌂ resets the view

## Product direction

Design → connect → validate → simulate → debug → export to real hardware.

The simulation core is intentionally separated from the UI so future MCU runtimes, circuit rules, sensors, robotics and drone/automation models can be added without redesigning the workspace.

## Live

https://sangfa727-sketch.github.io/S-e/ (GitHub Pages, served from `docs/` on main — run `npm run build` and commit `docs/` to update)

## Development

```bash
npm install
npm run dev
npm run build
npm test
```
