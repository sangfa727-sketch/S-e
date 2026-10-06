export const electricalProfiles = Object.freeze({
  resistor: { id: 'resistor', category: 'passive', model: 'ideal-resistor', terminals: 2, behavior: 'resistive', limits: {}, polarity: 'bidirectional' },
  led: { id: 'led', category: 'semiconductor', model: 'idealized-led', terminals: 2, behavior: 'diode', polarity: 'positive', limits: { maxCurrent: 0.02 }, note: 'Forward voltage is variant-dependent and must be declared before production-accurate simulation.' },
  voltageSource: { id: 'voltageSource', category: 'source', model: 'ideal-voltage-source', terminals: 2, behavior: 'voltage-source', polarity: 'positive', limits: {} },
  arduinoUnoR3: { id: 'arduinoUnoR3', category: 'mcu-board', manufacturer: 'Arduino', model: 'UNO R3', supply: { nominalVoltage: 5 }, logic: { highVoltage: 5, lowVoltage: 0 }, limits: { maxVoltage: 5 }, source: 'Arduino UNO R3 A000066 official documentation' },
  esp32DevKitCV4: { id: 'esp32DevKitCV4', category: 'mcu-board', manufacturer: 'Espressif', model: 'ESP32-DevKitC V4', supply: { nominalVoltage: 3.3 }, logic: { highVoltage: 3.3, lowVoltage: 0 }, limits: { maxVoltage: 3.6 }, source: 'Espressif ESP32-DevKitC V4 official documentation' },
});
export function getElectricalProfile(id) { return electricalProfiles[id] ?? null; }
export function validateElectricalProfile(profile) {
  const issues = [];
  if (!profile?.id) issues.push('Missing electrical profile id.');
  if (!profile?.behavior) issues.push('Missing electrical behavior model.');
  if (profile?.limits) for (const [key, value] of Object.entries(profile.limits)) if (!Number.isFinite(value) || value < 0) issues.push(`Invalid electrical limit: ${key}.`);
  return { ok: issues.length === 0, issues };
}
