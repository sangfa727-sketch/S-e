import { calculateOhmsLaw, validateElectricalLimits, validatePolarity } from './physics.js';
import { getElectricalProfile } from './electricalProfiles.js';
import { solveMNA, validateMNAResult } from './mnaSolver.js';
import { solveNonlinearDiodeCircuit } from './nonlinearSolver.js';

export function simulateCircuit({ nodes = [], resistors = [], voltageSources = [], diodes = [], ground = 'GND', limits = {} } = {}) {
  const hasDiodes = diodes.length > 0;
  const result = hasDiodes
    ? solveNonlinearDiodeCircuit({ nodes, resistors, voltageSources, diodes, ground })
    : solveMNA({ nodes, resistors, voltageSources, ground });

  if (!result.ok) {
    return {
      ok: false,
      engine: 'stailla-physics-v1',
      solver: hasDiodes ? 'nonlinear-diode' : 'mna',
      result,
      faults: result.issues.map((message) => ({ type: 'solver-failure', message })),
    };
  }

  const validation = hasDiodes
    ? {
        ok: result.diodes.every((diode) => !diode.overCurrent),
        faults: result.diodes
          .filter((diode) => diode.overCurrent)
          .map((diode) => ({
            type: 'over-current',
            component: diode.id,
            current: diode.current,
            limit: diode.maxCurrent,
          })),
      }
    : validateMNAResult(result, limits);

  return {
    ok: validation.ok,
    engine: 'stailla-physics-v1',
    solver: hasDiodes ? 'nonlinear-diode' : 'mna',
    nodeVoltages: result.nodeVoltages,
    resistors: result.resistors ?? [],
    diodes: result.diodes ?? [],
    sourceCurrents: result.sourceCurrents ?? {},
    faults: annotateFaults(validation.faults),
  };
}

export function evaluateComponent({ profileId, voltage, current, power, polarity } = {}) {
  const profile = getElectricalProfile(profileId);
  if (!profile) return { ok: false, issues: [`Unknown electrical profile: ${profileId}.`] };

  const issues = [];
  if (Number.isFinite(profile.limits?.maxVoltage) && Math.abs(Number(voltage)) > profile.limits.maxVoltage) {
    issues.push({ type: 'over-voltage', voltage, limit: profile.limits.maxVoltage });
  }
  if (Number.isFinite(profile.limits?.maxCurrent) && Math.abs(Number(current)) > profile.limits.maxCurrent) {
    issues.push({ type: 'over-current', current, limit: profile.limits.maxCurrent });
  }
  if (Number.isFinite(profile.limits?.maxPower) && Math.abs(Number(power)) > profile.limits.maxPower) {
    issues.push({ type: 'over-power', power, limit: profile.limits.maxPower });
  }
  if (profile.polarity === 'positive') {
    const polarityResult = validatePolarity({ polarity, voltage });
    if (!polarityResult.valid) issues.push({ type: 'polarity', message: polarityResult.message });
  }

  return { ok: issues.length === 0, profile, issues };
}

export { calculateOhmsLaw, validateElectricalLimits, validatePolarity };

export const faultSeverity = Object.freeze({
  safe: 'SAFE',
  warning: 'WARNING',
  error: 'ERROR',
  critical: 'CRITICAL',
});

export function classifyFaultSeverity(fault = {}) {
  switch (fault.type) {
    case 'over-current':
    case 'over-voltage':
      return fault.limit != null && Math.abs(Number(fault.current ?? fault.voltage)) >= Math.abs(Number(fault.limit)) * 2
        ? faultSeverity.critical
        : faultSeverity.error;
    case 'solver-failure':
    case 'short-circuit':
      return faultSeverity.critical;
    case 'polarity':
      return faultSeverity.warning;
    default:
      return faultSeverity.error;
  }
}

export function annotateFaults(faults = []) {
  return faults.map((fault) => ({
    ...fault,
    severity: fault.severity ?? classifyFaultSeverity(fault),
  }));
}
