const EPSILON = 1e-9;

export const electricalUnits = Object.freeze({
  voltage: 'V',
  current: 'A',
  resistance: 'Ω',
  power: 'W',
});

export function calculateOhmsLaw({ voltage = null, current = null, resistance = null } = {}) {
  const values = { voltage, current, resistance };
  const known = Object.entries(values).filter(([, value]) => Number.isFinite(Number(value)));
  if (known.length !== 2) return { ok: false, error: "Ohm's law requires exactly two known values." };

  const v = Number(voltage);
  const i = Number(current);
  const r = Number(resistance);

  if (Number.isFinite(v) && Number.isFinite(i)) {
    if (Math.abs(i) < EPSILON) return { ok: false, error: 'Current must be non-zero to calculate resistance.' };
    return { ok: true, voltage: v, current: i, resistance: v / i, power: v * i };
  }
  if (Number.isFinite(v) && Number.isFinite(r)) {
    if (Math.abs(r) < EPSILON) return { ok: false, error: 'Resistance must be non-zero to calculate current.' };
    const currentValue = v / r;
    return { ok: true, voltage: v, current: currentValue, resistance: r, power: v * currentValue };
  }
  if (Math.abs(r) < EPSILON) return { ok: false, error: 'Resistance must be non-zero to calculate voltage.' };
  const voltageValue = i * r;
  return { ok: true, voltage: voltageValue, current: i, resistance: r, power: voltageValue * i };
}

export function validateElectricalLimits({ voltage, current, power, limits = {} } = {}) {
  const issues = [];
  const v = Number(voltage);
  const i = Number(current);
  const p = Number(power);
  if (Number.isFinite(limits.maxVoltage) && Number.isFinite(v) && Math.abs(v) > limits.maxVoltage) issues.push(`Voltage ${v} V exceeds maximum ${limits.maxVoltage} V.`);
  if (Number.isFinite(limits.maxCurrent) && Number.isFinite(i) && Math.abs(i) > limits.maxCurrent) issues.push(`Current ${i} A exceeds maximum ${limits.maxCurrent} A.`);
  if (Number.isFinite(limits.maxPower) && Number.isFinite(p) && Math.abs(p) > limits.maxPower) issues.push(`Power ${p} W exceeds maximum ${limits.maxPower} W.`);
  return { ok: issues.length === 0, issues };
}

export function validatePolarity({ polarity = 'bidirectional', voltage = 0 } = {}) {
  if (polarity === 'bidirectional') return { ok: true, issues: [] };
  const v = Number(voltage);
  if (!Number.isFinite(v)) return { ok: false, issues: ['Voltage must be numeric.'] };
  if (polarity === 'positive' && v < 0) return { ok: false, issues: ['Negative voltage violates positive polarity.'] };
  if (polarity === 'negative' && v > 0) return { ok: false, issues: ['Positive voltage violates negative polarity.'] };
  return { ok: true, issues: [] };
}

export function simulateResistor({ voltage, resistance, limits = {} } = {}) {
  const result = calculateOhmsLaw({ voltage, resistance });
  if (!result.ok) return result;
  const limitsResult = validateElectricalLimits({ voltage: result.voltage, current: result.current, power: result.power, limits });
  return { ...result, ...limitsResult };
}
