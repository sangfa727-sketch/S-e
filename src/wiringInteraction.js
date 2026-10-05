export function beginWireDrag(runtime, terminalId) {
  const terminal = runtime.components
    .flatMap((component) => component.terminals)
    .find((item) => item.id === String(terminalId));

  if (!terminal) return { ok: false, issues: [`Unknown terminal: ${terminalId}.`] };
  if (terminal.kind !== 'electrical') {
    return { ok: false, issues: [`Terminal ${terminalId} is not an electrical terminal.`] };
  }

  return {
    ok: true,
    interaction: {
      mode: 'wire-drag',
      sourceTerminalId: terminal.id,
      sourceNode: terminal.node,
      preview: true,
    },
  };
}

export function previewWireDrop(runtime, interaction, targetTerminalId) {
  if (!interaction?.sourceTerminalId) {
    return { ok: false, issues: ['No active wire interaction.'] };
  }

  const target = runtime.components
    .flatMap((component) => component.terminals)
    .find((item) => item.id === String(targetTerminalId));

  if (!target) return { ok: false, issues: [`Unknown target terminal: ${targetTerminalId}.`] };
  if (target.id === interaction.sourceTerminalId) {
    return { ok: false, issues: ['A terminal cannot connect to itself.'] };
  }
  if (target.kind !== 'electrical') {
    return { ok: false, issues: ['Only electrical terminals can be connected by circuit wires.'] };
  }

  return {
    ok: true,
    interaction: {
      ...interaction,
      targetTerminalId: target.id,
      preview: true,
      validDrop: true,
    },
  };
}

export function commitWireDrop(runtime, interaction, { id } = {}) {
  if (!interaction?.sourceTerminalId || !interaction?.targetTerminalId) {
    return { ok: false, runtime, issues: ['A valid source and target terminal are required.'] };
  }

  const sourceComponent = runtime.components.find((component) =>
    component.terminals.some((terminal) => terminal.id === interaction.sourceTerminalId)
  );
  const targetComponent = runtime.components.find((component) =>
    component.terminals.some((terminal) => terminal.id === interaction.targetTerminalId)
  );

  if (!sourceComponent || !targetComponent) {
    return { ok: false, runtime, issues: ['Wire endpoint component could not be resolved.'] };
  }

  if (sourceComponent.id === targetComponent.id) {
    return { ok: false, runtime, issues: ['Direct terminal-to-terminal connection inside the same component is not allowed.'] };
  }

  const duplicate = runtime.wires.some((wire) => {
    return (wire.from === interaction.sourceTerminalId && wire.to === interaction.targetTerminalId)
      || (wire.from === interaction.targetTerminalId && wire.to === interaction.sourceTerminalId);
  });

  if (duplicate) {
    return { ok: false, runtime, issues: ['This terminal pair is already connected.'] };
  }

  const wire = {
    id: String(id ?? `wire-${runtime.wires.length + 1}`),
    from: interaction.sourceTerminalId,
    to: interaction.targetTerminalId,
  };

  return {
    ok: true,
    runtime: {
      ...runtime,
      wires: [...runtime.wires, wire],
    },
    wire,
    interaction: {
      ...interaction,
      mode: 'idle',
      preview: false,
    },
  };
}

export function cancelWireDrag(interaction) {
  return {
    ok: true,
    interaction: {
      ...interaction,
      mode: 'idle',
      sourceTerminalId: null,
      targetTerminalId: null,
      preview: false,
      validDrop: false,
    },
  };
}

export function getWirePreviewState(runtime, interaction, targetTerminalId) {
  const preview = previewWireDrop(runtime, interaction, targetTerminalId);
  return {
    valid: preview.ok,
    sourceTerminalId: interaction?.sourceTerminalId ?? null,
    targetTerminalId: preview.ok ? preview.interaction.targetTerminalId : String(targetTerminalId),
    reason: preview.ok ? null : preview.issues[0],
  };
}
