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

export const hardwareProfileIds = Object.freeze(['arduinoUnoR3','arduinoUnoR3Smd','esp32DevKitCV4']);

export const hardwareLibrary = Object.freeze({
  arduinoUnoR3: {
    id: 'arduinoUnoR3', manufacturer: 'Arduino', model: 'UNO R3', partFamily: 'A000066',
    verification: 'mechanically-source-verified-partial', sourceType: 'manufacturer-datasheet',
    board: { width: 66.04, depth: 50.8, thickness: 1.6 },
    coordinateSystem: { units: 'mm', origin: 'board-center', xAxis: 'left-right', zAxis: 'front-back', yAxis: 'height' },
    outline: { overallWidth: 66.04, overallDepth: 50.8, topHoleOffsetX: 15.24, topHoleOffsetY: 2.54, holeDiameter: 3.2, upperRightVertical: 17.78, lowerRightVertical: 45.72 },
    mountingHoles: [],
    mechanical: { units: 'mm', status: 'pending', source: 'Arduino UNO R3 A000066 official datasheet; hole coordinates require extraction from the mechanical drawing/CAD source before manufacturing use.', sourceUrl: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf' },
    mountingHoles: [],
    source: 'Arduino UNO R3 A000066 official datasheet, Mechanical Information / Board Outline & Mounting Holes',
    sourceUrl: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf'
  },
  arduinoUnoR3Smd: {
    id: 'arduinoUnoR3Smd', manufacturer: 'Arduino', model: 'UNO R3 SMD', partFamily: 'A000073',
    verification: 'source-identified-pending-mechanical-extraction', sourceType: 'manufacturer-documentation',
    source: 'Arduino UNO R3 SMD official documentation'
  },
  esp32DevKitCV4: {
    id: 'esp32DevKitCV4', manufacturer: 'Espressif', model: 'ESP32-DevKitC V4', variant: 'V4',
    verification: 'mechanical-source-verified-partial', sourceType: 'manufacturer-dimensions-document',
    board: { width: 54.4, depth: 27.9, thickness: 1.6 },
    coordinateSystem: { units: 'mm', origin: 'board-center', xAxis: 'left-right', zAxis: 'front-back', yAxis: 'height' },
    outline: { bottomWidth: 54.4, topWidth: 48.2, overallDepth: 27.9 },
    source: 'Espressif ESP32-DevKitC V4 official dimensions documentation and dimensions source/DXF',
    sourceUrl: 'https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html'
  }
});

export const mechanicalGeometryStatus = Object.freeze({
  verified: 'Verified from an authoritative mechanical source.',
  pending: 'Source identified; exact geometry extraction is pending.',
  reference: 'Reference geometry only; not manufacturing-certified.',
});

export function normalizeMechanicalGeometry(profile) {
  const mechanical = profile?.mechanical ?? {};
  return {
    units: mechanical.units ?? 'mm',
    coordinateSystem: mechanical.coordinateSystem ?? profile?.coordinateSystem ?? {
      origin: 'board-center',
      xAxis: 'left-right',
      yAxis: 'height',
      zAxis: 'front-back',
    },
    outline: mechanical.outline ?? profile?.outline ?? null,
    mountingHoles: mechanical.mountingHoles ?? profile?.mountingHoles ?? [],
    keepouts: mechanical.keepouts ?? profile?.keepouts ?? [],
    source: mechanical.source ?? profile?.source ?? null,
    sourceUrl: mechanical.sourceUrl ?? profile?.sourceUrl ?? null,
    status: mechanical.status ?? 'pending',
  };
}

export function getMechanicalGeometry(profileId) {
  const id = resolveHardwareProfileId(profileId);
  return normalizeMechanicalGeometry(hardwareLibrary[id]);
}

export const hardwareProfileAliases = Object.freeze({
  arduino: 'arduinoUnoR3',
  esp32: 'esp32DevKitCV4'
});

export const componentModelStatus = Object.freeze({
  reference: 'Reference geometry only — do not use as manufacturing-certified dimensions.',
  verified: 'Mechanically verified against the declared manufacturer part/revision.',
  behavioral: 'Electrical/physical behavior model verified against declared specifications.',
});

export function resolveHardwareProfileId(id) { return hardwareProfileAliases[id] ?? id; }

export function validateHardwareProfile(profile, board = {}) {
  const issues = [];
  const width = Number(board.width), depth = Number(board.depth), height = Number(board.height);
  if (!profile || !Number.isFinite(width) || !Number.isFinite(depth)) return ['Missing board dimensions or profile'];
  const geometry = normalizeMechanicalGeometry(profile);
  (geometry.mountingHoles ?? []).forEach((hole, index) => {
    const diameter = Number(hole.diameter ?? 3.2);
    const x = Number(hole.x), z = Number(hole.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      issues.push(`Mounting hole ${index + 1} has no verified center coordinate`);
      return;
    }
    if (Math.abs(x) + diameter / 2 > width / 2 || Math.abs(z) + diameter / 2 > depth / 2) {
      issues.push(`Mounting hole ${index + 1} is outside board envelope`);
    }
    if (diameter <= 0) issues.push(`Mounting hole ${index + 1} has invalid diameter`);
  });
  const seenKeepouts = [];
  (geometry.keepouts ?? []).forEach((connector) => {
    const name = connector.id || 'keepout';
    if (!['front','rear','left','right'].includes(connector.face)) issues.push(`${name} has invalid face`);
    if (Number(connector.width) <= 0 || Number(connector.height) <= 0 || Number(connector.depth) <= 0) issues.push(`${name} has invalid cutout dimensions`);
    if (Number.isFinite(Number(connector.x)) && Number.isFinite(Number(connector.z))) {
      seenKeepouts.forEach((other) => {
        if (connector.face !== other.face) return;
        const overlapX = Math.abs(Number(connector.x) - Number(other.x)) < (Number(connector.width) + Number(other.width)) / 2;
        const overlapZ = Math.abs(Number(connector.z ?? 0) - Number(other.z ?? 0)) < (Number(connector.height) + Number(other.height)) / 2;
        if (overlapX && overlapZ) issues.push(`${name} overlaps ${other.id || 'keepout'} on the same face`);
      });
      seenKeepouts.push(connector);
    }
  });
  if (Number.isFinite(height) && height <= 0) issues.push('Board height must be positive');
  return issues;
}

export function validateHousingGeometry(housing, source) {
  const issues = [];
  if (!housing || !source) return ['Missing housing or source hardware'];
  const hd = source.dimensions ?? {};
  const wall = Number(housing.wallThicknessMm ?? 2.5);
  const clearance = Number(housing.clearanceMm ?? 1.5);
  const outer = housing.dimensions ?? {};
  if (Number(outer.width) < Number(hd.width) + 2 * (wall + clearance)) issues.push('Housing width does not provide wall plus clearance envelope');
  if (Number(outer.depth) < Number(hd.depth) + 2 * (wall + clearance)) issues.push('Housing depth does not provide wall plus clearance envelope');
  if (Number(outer.height) < Number(hd.height) + clearance + 2 * wall) issues.push('Housing height does not provide wall plus clearance envelope');
  (housing.connectors ?? []).forEach((opening) => {
    const face = opening.face;
    const span = face === 'left' || face === 'right' ? Number(outer.depth) : Number(outer.width);
    const center = Number(opening.x ?? 0);
    const half = Number(opening.width ?? 0) / 2;
    if (half <= 0) issues.push(`${opening.id || 'connector'} has no opening width`);
    else if (Math.abs(center) + half > span / 2 - wall) issues.push(`${opening.id || 'connector'} is too close to the housing edge`);
  });
  const holes = housing.mountingHoles ?? [];
  const holeDiameter = Number(housing.mountingHoleDiameterMm ?? 3.2);
  holes.forEach((hole, index) => {
    const x = Number(hole.x), z = Number(hole.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) issues.push(`Mounting hole ${index + 1} lacks verified coordinates`);
    else if (Math.abs(x) + holeDiameter / 2 > Number(outer.width) / 2 - wall || Math.abs(z) + holeDiameter / 2 > Number(outer.depth) / 2 - wall) issues.push(`Mounting hole ${index + 1} is too close to the housing wall`);
  });
  return issues;
}


export const hardwareProfiles = {
  esp32: {
    revision: 'ESP32 DevKit reference',
    mountingHoles: [{ x: -25, z: -10 }, { x: 25, z: -10 }, { x: -25, z: 10 }, { x: 25, z: 10 }],
    connectors: [
      { id: 'usb', type: 'usb', face: 'front', width: 12, height: 6, depth: 8, x: 0, y: 0 },
      { id: 'header', type: 'gpio', face: 'rear', width: 30, height: 5, depth: 8, x: 0, y: 0 }
    ]
  },
  arduino: {
    revision: 'Arduino Uno reference',
    mountingHoles: [{ x: -27, z: -19 }, { x: 27, z: -19 }, { x: -27, z: 19 }, { x: 27, z: 19 }],
    connectors: [
      { id: 'usb', type: 'usb', face: 'front', width: 14, height: 7, depth: 9, x: -10, y: 0 },
      { id: 'power', type: 'power', face: 'front', width: 9, height: 9, depth: 9, x: 12, y: 0 },
      { id: 'header', type: 'gpio', face: 'rear', width: 45, height: 5, depth: 8, x: 0, y: 0 }
    ]
  }
};

export function housingDimensions(component, wall = 2.5, clearance = 1.5) {
  const d = hardwareDimensions[component.type] ?? { width: 40, depth: 30, height: 15 };
  return {
    width: Number((d.width + clearance * 2 + wall * 2).toFixed(2)),
    depth: Number((d.depth + clearance * 2 + wall * 2).toFixed(2)),
    height: Number((d.height + clearance + wall * 2).toFixed(2)),
  };
}
