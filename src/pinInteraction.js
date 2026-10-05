import { beginWireDrag, previewWireDrop, commitWireDrop, cancelWireDrag } from './wiringInteraction.js';

export function createPinInteractionController(runtime) {
  let interaction = { mode: 'idle', sourceTerminalId: null, targetTerminalId: null, preview: false, validDrop: false };

  const findTerminal = (terminalId) => runtime.components
    .flatMap((component) => component.terminals)
    .find((terminal) => terminal.id === String(terminalId)) ?? null;

  const start = (terminalId) => {
    const result = beginWireDrag(runtime, terminalId);
    if (!result.ok) return result;
    interaction = { ...interaction, ...result.interaction };
    return { ok: true, interaction };
  };

  const hover = (terminalId) => {
    if (interaction.mode !== 'wire-drag') {
      return { ok: false, interaction, issues: ['Wire drag is not active.'] };
    }
    const result = previewWireDrop(runtime, interaction, terminalId);
    interaction = result.ok
      ? { ...interaction, ...result.interaction, targetTerminalId: String(terminalId), validDrop: true }
      : { ...interaction, targetTerminalId: String(terminalId), validDrop: false };
    return { ...result, interaction };
  };

  const commit = (id) => {
    const result = commitWireDrop(runtime, interaction, { id });
    if (result.ok) {
      runtime = result.runtime;
      interaction = { mode: 'idle', sourceTerminalId: null, targetTerminalId: null, preview: false, validDrop: false };
    }
    return { ...result, interaction, runtime };
  };

  const cancel = () => {
    interaction = cancelWireDrag(interaction).interaction;
    return { ok: true, interaction, runtime };
  };

  const state = () => ({
    ...interaction,
    source: findTerminal(interaction.sourceTerminalId),
    target: findTerminal(interaction.targetTerminalId),
  });

  return Object.freeze({
    start,
    hover,
    commit,
    cancel,
    state,
    getRuntime: () => runtime,
  });
}

export function resolvePinVisualState({ terminal, interaction }) {
  if (!terminal) return 'idle';
  if (terminal.id === interaction?.sourceTerminalId) return 'source';
  if (terminal.id === interaction?.targetTerminalId) return interaction.validDrop ? 'valid-target' : 'invalid-target';
  return 'idle';
}
