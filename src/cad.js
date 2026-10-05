export const hardwareDimensions = {
  esp32: { width: 55, depth: 28, height: 13 },
  arduino: { width: 68.6, depth: 53.4, height: 15 },
  breadboard: { width: 83, depth: 55, height: 10 },
  led: { width: 5, depth: 5, height: 8.6 },
  resistor: { width: 2.3, depth: 2.3, height: 6.3 },
  servo: { width: 23, depth: 12.2, height: 29 },
  ultrasonic: { width: 45, depth: 20, height: 15 },
  motor: { width: 25, depth: 25, height: 30 },
};

export const defaultTransform = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };

export function housingDimensions(component, wall = 2.5, clearance = 1.5) {
  const d = hardwareDimensions[component.type] ?? { width: 40, depth: 30, height: 15 };
  return {
    width: Number((d.width + clearance * 2 + wall * 2).toFixed(2)),
    depth: Number((d.depth + clearance * 2 + wall * 2).toFixed(2)),
    height: Number((d.height + clearance + wall * 2).toFixed(2)),
  };
}
