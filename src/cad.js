export const hardwareDimensions = {
  esp32: { width: 55, depth: 28, height: 13 },
  arduino: { width: 68.6, depth: 53.4, height: 15 },
  breadboard: { width: 83, depth: 55, height: 10 },
  led: { width: 5, depth: 5, height: 8.6 },
  resistor: { width: 2.3, depth: 2.3, height: 6.3 },
  servo: { width: 23, depth: 12.2, height: 29 },
  ultrasonic: { width: 45, depth: 20, height: 15 },
  motor: { width: 25, depth: 25, height: 30 },
  button: { width: 12, depth: 12, height: 7 },
  buzzer: { width: 12, depth: 12, height: 9 },
  potentiometer: { width: 17, depth: 17, height: 20 },
  dht11: { width: 15, depth: 6, height: 20 },
  relay: { width: 50, depth: 26, height: 19 },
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
    mechanical: createMechanicalGeometry({ units: 'mm', status: 'pending', outline: { overallWidth: 66.04, overallDepth: 50.8 }, source: 'Arduino UNO R3 A000066 official datasheet; hole coordinates require extraction from the mechanical drawing/CAD source before manufacturing use.', sourceUrl: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf', extraction: { method: 'manufacturer-mechanical-drawing', coordinates: 'pending' } }),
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

export function createMechanicalGeometry({ units = 'mm', coordinateSystem, outline, mountingHoles = [], keepouts = [], source, sourceUrl, status = 'pending', extraction = null } = {}) {
  return {
    units,
    coordinateSystem: coordinateSystem ?? { origin: 'board-center', xAxis: 'left-right', yAxis: 'height', zAxis: 'front-back' },
    outline: outline ?? null,
    mountingHoles: mountingHoles.map((hole) => ({
      id: hole.id ?? null,
      x: Number(hole.x),
      z: Number(hole.z),
      diameter: Number(hole.diameter ?? 3.2),
      sourceRef: hole.sourceRef ?? null,
    })),
    keepouts: keepouts.map((item) => ({
      id: item.id ?? null,
      type: item.type ?? 'connector',
      face: item.face ?? 'front',
      x: Number(item.x ?? 0),
      y: Number(item.y ?? 0),
      z: Number(item.z ?? 0),
      width: Number(item.width),
      height: Number(item.height),
      depth: Number(item.depth),
      sourceRef: item.sourceRef ?? null,
    })),
    source: source ?? null,
    sourceUrl: sourceUrl ?? null,
    status,
    extraction,
  };
}

export function validateMechanicalGeometrySource(geometry) {
  const issues = [];
  if (!geometry?.source) issues.push('Missing authoritative mechanical source');
  if (!geometry?.sourceUrl) issues.push('Missing source URL');
  if (!['verified', 'pending', 'reference'].includes(geometry?.status)) issues.push('Invalid mechanical verification status');
  (geometry?.mountingHoles ?? []).forEach((hole, index) => {
    if (!Number.isFinite(hole.x) || !Number.isFinite(hole.z)) issues.push(`Hole ${index + 1} has a non-numeric coordinate`);
    if (!Number.isFinite(hole.diameter) || hole.diameter <= 0) issues.push(`Hole ${index + 1} has an invalid diameter`);
    if (!hole.sourceRef) issues.push(`Hole ${index + 1} is missing a source drawing/CAD reference`);
  });
  (geometry?.keepouts ?? []).forEach((item, index) => {
    if (!Number.isFinite(item.width) || !Number.isFinite(item.height) || !Number.isFinite(item.depth) || item.width <= 0 || item.height <= 0 || item.depth <= 0) issues.push(`Keepout ${index + 1} has invalid dimensions`);
    if (!item.sourceRef) issues.push(`Keepout ${index + 1} is missing a source drawing/CAD reference`);
  });
  return issues;
}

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
  const profileId = source.hardwareProfileId ?? resolveHardwareProfileId(source.type);
  const geometry = profileId ? getMechanicalGeometry(profileId) : null;
  const profileWidth = Number(geometry?.outline?.overallWidth ?? geometry?.outline?.bottomWidth);
  const profileDepth = Number(geometry?.outline?.overallDepth);
  const sourceDimensions = source.dimensions ?? {};
  const hd = {
    ...sourceDimensions,
    width: Number.isFinite(profileWidth) ? profileWidth : sourceDimensions.width,
    depth: Number.isFinite(profileDepth) ? profileDepth : sourceDimensions.depth
  };
  const wall = Number(housing.wallThicknessMm ?? 2.5);
  const clearance = Number(housing.clearanceMm ?? 1.5);
  const outer = housing.dimensions ?? {};
  if (Number(outer.width) < Number(hd.width) + 2 * (wall + clearance)) issues.push('Housing width does not provide wall plus clearance envelope');
  if (Number(outer.depth) < Number(hd.depth) + 2 * (wall + clearance)) issues.push('Housing depth does not provide wall plus clearance envelope');
  if (Number(outer.height) < Number(hd.height) + clearance + 2 * wall) issues.push('Housing height does not provide wall plus clearance envelope');
  const profileKeepouts = Array.isArray(geometry?.keepouts) ? geometry.keepouts : [];
  const openings = (housing.connectors?.length ? housing.connectors : profileKeepouts);
  openings.forEach((opening) => {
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
