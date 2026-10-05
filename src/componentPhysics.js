const EPSILON = 1e-9;

export function simulateIdealDiode({ voltage = 0, forwardVoltage = 0.7, maxCurrent = 0.02 } = {}) {
  const v = Number(voltage);
  const vf = Number(forwardVoltage);
  const limit = Number(maxCurrent);
  if (![v, vf, limit].every(Number.isFinite) || vf < 0 || limit <= 0) {
    return { ok: false, state: 'invalid', issues: ['Invalid diode parameters.'] };
  }
  if (v < -EPSILON) {
    return {
      ok: false,
      state: 'reverse-biased',
      current: 0,
      voltage: v,
      issues: ['Reverse polarity: idealized diode is blocking current.'],
    };
  }
  if (v < vf - EPSILON) {
    return { ok: true, state: 'off', current: 0, voltage: v, power: 0 };
  }
  return {
    ok: true,
    state: 'on',
    current: null,
    voltage: v,
    forwardVoltage: vf,
    maxCurrent: limit,
    issues: ['Forward current must be solved by the surrounding circuit.'],
  };
}

export function validateComponentOperatingPoint({ voltage = 0, current = 0, power = 0, limits = {} } = {}) {
  const v = Number(voltage);
  const i = Number(current);
  const p = Number(power);
  const faults = [];

  if (![v, i, p].every(Number.isFinite)) faults.push({ type: 'invalid-operating-point' });
  if (Number.isFinite(limits.maxVoltage) && Math.abs(v) > limits.maxVoltage) {
    faults.push({ type: 'over-voltage', voltage: v, limit: limits.maxVoltage });
  }
  if (Number.isFinite(limits.maxCurrent) && Math.abs(i) > limits.maxCurrent) {
    faults.push({ type: 'over-current', current: i, limit: limits.maxCurrent });
  }
  if (Number.isFinite(limits.maxPower) && Math.abs(p) > limits.maxPower) {
    faults.push({ type: 'over-power', power: p, limit: limits.maxPower });
  }

  return { ok: faults.length === 0, faults };
}

export function detectElectricalFault({ sourceVoltage, loadResistance, maxCurrent = null } = {}) {
  const voltage = Number(sourceVoltage);
  const resistance = Number(loadResistance);
  if (!Number.isFinite(voltage) || !Number.isFinite(resistance)) {
    return { ok: false, fault: 'invalid-input' };
  }
  if (resistance <= EPSILON) {
    return { ok: false, fault: 'short-circuit', current: Infinity };
  }
  const current = voltage / resistance;
  if (Number.isFinite(maxCurrent) && Math.abs(current) > maxCurrent) {
    return { ok: false, fault: 'over-current', current, limit: maxCurrent };
  }
  return { ok: true, current };
}
