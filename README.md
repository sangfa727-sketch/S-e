# Stailla Electronic Lab

Stailla Electronic Lab is the foundation for a bilingual (English / Myanmar) 3D electronics design and simulation platform.

## Current foundation

- Three.js 3D workspace
- Component catalog with ESP32, Arduino Uno, breadboard, LED, resistor, servo, ultrasonic sensor and DC motor
- Selectable 3D components
- Pin-to-pin connection interaction
- Initial circuit validation feedback
- English / Myanmar UI switching
- Run / stop / reset / test controls
- Responsive dark engineering workspace

## Product direction

Design → connect → validate → simulate → debug → export to real hardware.

The simulation core is intentionally separated from the UI so future MCU runtimes, circuit rules, sensors, robotics and drone/automation models can be added without redesigning the workspace.

## Development

```bash
npm install
npm run dev
npm run build
```
