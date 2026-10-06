import React, { useCallback, useMemo, useState } from 'react';
import ThreeWorkspace from './components/ThreeWorkspace.jsx';
import { t } from './i18n.js';
import { runWiredPhysicsSimulation } from './physicsRuntime.js';
import { hardwareDimensions, hardwareProfiles, hardwareLibrary, hardwareProfileAliases, resolveHardwareProfileId, getMechanicalGeometry, componentModelStatus, validateHardwareProfile, validateHousingGeometry, validateMechanicalGeometrySource } from './cad.js';

const catalog = ['esp32','arduino','breadboard','led','resistor','servo','ultrasonic','motor'];
const defaults = {
  esp32: { pins: ['3V3','GND','GPIO18','GPIO23','GPIO25'], value: 'ESP32 DevKit' },
  arduino: { pins: ['5V','GND','D13','D9','A0'], value: 'Arduino Uno' },
  breadboard: { pins: ['POWER+','POWER-','ROW-A','ROW-B'], value: 'Standard' },
  led: { pins: ['ANODE','CATHODE'], value: 'Red LED' },
  resistor: { pins: ['A','B'], value: '220 Ω' },
  servo: { pins: ['VCC','GND','SIGNAL'], value: 'SG90' },
  ultrasonic: { pins: ['VCC','TRIG','ECHO','GND'], value: 'HC-SR04' },
  motor: { pins: ['+','-'], value: 'DC Motor' },
};

export default function App() {
  const [lang, setLang] = useState('en');
  const [components, setComponents] = useState([]);
  const [connections, setConnections] = useState([]);
  const [wiringRuntime, setWiringRuntime] = useState(null);
  const [simulationResult, setSimulationResult] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedPin, setSelectedPin] = useState(null);
  const [status, setStatus] = useState('ready');
  const [message, setMessage] = useState('');

  const addComponent = useCallback((type) => {
    const d = defaults[type];
    const n = components.filter((c) => c.type === type).length;
    const hardwareProfileId = hardwareProfileAliases[type] ?? null;
    const component = { id: type + '-' + Date.now(), type, hardwareProfileId, x: ((n % 4) - 1.5) * 2, y: 0, z: (Math.floor(n / 4) - 0.5) * 1.8, xMm: ((n % 4) - 1.5) * 40, yMm: 0, zMm: (Math.floor(n / 4) - 0.5) * 36, rx: 0, ry: 0, rz: 0, dimensions: (hardwareLibrary[hardwareProfileId]?.board ? { width: hardwareLibrary[hardwareProfileId].board.width, depth: hardwareLibrary[hardwareProfileId].board.depth, height: hardwareLibrary[hardwareProfileId].board.thickness } : hardwareDimensions[type]), ...d };
    setComponents((prev) => [...prev, component]);
    setSelectedId(component.id);
  }, [components]);

  const updateComponentTransform = useCallback((id, transform) => {
    setComponents((prev) => prev.map((c) => c.id === id ? { ...c, ...transform } : c));
  }, []);

  const select = useCallback((id) => {
    setSelectedId(id);
    setMessage('');
  }, []);

  const connectPin = useCallback((pin) => {
    if (!selectedPin) {
      setSelectedPin(pin);
      setMessage(t(lang, 'connectHint'));
      return;
    }
    if (selectedPin === pin) {
      setMessage(t(lang, 'validation.self'));
      return;
    }
    if (connections.some((c) => (c.a === selectedPin && c.b === pin) || (c.a === pin && c.b === selectedPin))) {
      setMessage(t(lang, 'validation.duplicate'));
      return;
    }
    const [aId, aPin] = selectedPin.split(':');
    const [bId, bPin] = pin.split(':');
    if (aId === bId) {
      setMessage(t(lang, 'validation.incompatible'));
      setSelectedPin(null);
      return;
    }
    setConnections((prev) => [...prev, { a: selectedPin, b: pin, aPin, bPin }]);
    setSelectedPin(null);
    setMessage(t(lang, 'valid'));
  }, [connections, lang, selectedPin]);

  const run = () => {
    setStatus('running');
    const runtime = wiringRuntime ?? {
      components: components.map((c) => ({
        id: c.id,
        terminals: (c.pins ?? []).map((pin) => ({ id: c.id + ':' + pin, componentId: c.id, kind: 'electrical' })),
      })),
      wires: connections.map((connection, index) => ({
        id: 'wire-' + (index + 1),
        from: connection.a,
        to: connection.b,
      })),
    };
    const result = runWiredPhysicsSimulation(runtime);
    setSimulationResult(result);
    if (!result.ok) {
      const faults = result.faults ?? result.connectionIssues ?? [];
      setMessage('Simulation ERROR: ' + faults.map((fault) => fault.message || fault.type).join(' • '));
      return;
    }
    const faults = result.faults ?? [];
    setMessage(faults.length
      ? 'Simulation: ' + faults.map((fault) => (fault.severity ? fault.severity + ' — ' : '') + (fault.message || fault.type)).join(' • ')
      : 'Simulation PASS — circuit solved with no reported faults.');
  };
  const reset = () => {
    setStatus('ready');
    setConnections([]);
    setWiringRuntime(null);
    setSimulationResult(null);
    setSelectedPin(null);
    setMessage(t(lang, 'statusReady'));
  };

  const selected = useMemo(() => components.find((c) => c.id === selectedId), [components, selectedId]);

  const measureSelected = useCallback(() => {
    if (!selected) return;
    const d = selected.dimensions || {};
    setMessage(`Measured: W ${d.width ?? '—'} mm × D ${d.depth ?? '—'} mm × H ${d.height ?? '—'} mm`);
  }, [selected]);

  const updateTransform = useCallback((field, rawValue) => {
    if (!selectedId) return;
    const value = Number(rawValue);
    if (!Number.isFinite(value)) return;
    setComponents((prev) => prev.map((c) => {
      if (c.id !== selectedId) return c;
      const next = { ...c };
      if (field === 'x' || field === 'y' || field === 'z') {
        next[field + 'Mm'] = value;
        next[field] = value / 20;
      } else if (field === 'rx' || field === 'ry' || field === 'rz') {
        next[field] = value;
      } else if (field === 'width' || field === 'depth' || field === 'height') {
        next.dimensions = { ...(c.dimensions || {}), [field]: value };
      }
      return next;
    }));
  }, [selectedId]);
  const runManufacturingCheck = useCallback(() => {
    if (!selected) return;
    const d = selected.dimensions || {};
    const issues = [];
    if ([d.width, d.depth, d.height].some((v) => !Number.isFinite(Number(v)) || Number(v) <= 0)) issues.push('Invalid dimensions');
    if (selected.type === 'housing') {
      if (selected.sourceId) {
        const source = components.find((item) => item.id === selected.sourceId);
        const profileId = source?.hardwareProfileId ?? resolveHardwareProfileId(source?.type);
        const profile = profileId ? hardwareLibrary[profileId] : hardwareProfiles[source?.type];
        if (profile) issues.push(...validateHardwareProfile(profile, source.dimensions));
        if (source && profileId) {
          const geometry = getMechanicalGeometry(profileId);
          issues.push(...validateMechanicalGeometrySource(geometry).map((issue) => `Mechanical source: ${issue}`));
          if (geometry.status !== 'verified') issues.push(`Mechanical geometry status: ${geometry.status}`);
        }
      }
      const wall = Number(selected.wallThicknessMm ?? 2.5);
      const clearance = Number(selected.clearanceMm ?? 1.5);
      const hole = Number(selected.mountingHoleDiameterMm ?? 3.2);
      if (wall < 1.5) issues.push('Wall thickness below 1.5 mm');
      if (clearance < 0.5) issues.push('Clearance below 0.5 mm');
      if (hole < 2) issues.push('Mounting hole diameter below 2 mm');
      if (d.width <= 2 * wall || d.depth <= 2 * wall || d.height <= 2 * wall) issues.push('Housing envelope is too small for its wall thickness');
      const geometryIssues = selected.sourceId ? validateHousingGeometry(selected, components.find((item) => item.id === selected.sourceId)) : [];
      issues.push(...geometryIssues);
      const inset = Number(selected.mountingHoleInsetMm ?? 4);
      if (inset <= hole / 2) issues.push('Mounting hole inset is too small');
    }
    setMessage(issues.length ? `Manufacturing check: ${issues.join(' • ')}` : 'Manufacturing check: PASS — dimensions and enclosure parameters are within the current baseline rules.');
  }, [components, selected]);

  const runClearanceCheck = useCallback(() => {
    if (!selected) return;
    if (selected.type !== 'housing' || !selected.sourceId) {
      setMessage('Clearance check: select a generated housing to check its source hardware.');
      return;
    }
    const source = components.find((c) => c.id === selected.sourceId);
    if (!source) {
      setMessage('Clearance check: source hardware is missing.');
      return;
    }
    const hd = source.dimensions || {};
    const clearance = Number(selected.clearanceMm ?? 1.5);
    const requiredW = Number(hd.width) + clearance * 2;
    const requiredD = Number(hd.depth) + clearance * 2;
    const requiredH = Number(hd.height) + clearance;
    const fit = selected.dimensions.width >= requiredW && selected.dimensions.depth >= requiredD && selected.dimensions.height >= requiredH;
    setMessage(fit ? `Clearance check: PASS — ${clearance} mm nominal clearance envelope fits the source hardware.` : `Clearance check: FAIL — housing is smaller than the required clearance envelope (${requiredW.toFixed(1)} × ${requiredD.toFixed(1)} × ${requiredH.toFixed(1)} mm).`);
  }, [components, selected]);

  const createHousing = () => {
    if (!selected || selected.type === 'housing') return;
    const fallbackDimensions = selected.dimensions || hardwareDimensions[selected.type];
    const profileId = selected.hardwareProfileId ?? resolveHardwareProfileId(selected.type);
    const geometry = profileId ? getMechanicalGeometry(profileId) : { mountingHoles: [], keepouts: [], status: 'reference', source: null, sourceUrl: null };
    const profile = hardwareProfiles[selected.type] ?? { revision: 'generic reference', mountingHoles: [], connectors: [] };
    const outlineWidth = Number(geometry?.outline?.overallWidth ?? geometry?.outline?.bottomWidth);
    const outlineDepth = Number(geometry?.outline?.overallDepth);
    const d = {
      ...fallbackDimensions,
      width: Number.isFinite(outlineWidth) ? outlineWidth : fallbackDimensions.width,
      depth: Number.isFinite(outlineDepth) ? outlineDepth : fallbackDimensions.depth
    };
    const housing = { id: 'housing-' + Date.now(), type: 'housing', value: selected.value + ' Housing', pins: [], dimensions: { width: d.width + 7, depth: d.depth + 7, height: d.height + 6 }, wallThicknessMm: 2.5, clearanceMm: 1.5, profileRevision: profile.revision, hardwareProfileId: profileId, mechanicalGeometryStatus: geometry.status, mechanicalSource: geometry.source, mountingHoles: geometry.mountingHoles, connectors: geometry.keepouts, mountingHoleDiameterMm: 3.2, mountingHoleInsetMm: 4, usbCutoutWidthMm: 12, usbCutoutHeightMm: 6, usbCutoutDepthMm: 8, usbOffsetXMm: 0, usbOffsetYMm: 0, gpioCutoutWidthMm: 30, gpioCutoutHeightMm: 5, gpioCutoutDepthMm: 8, gpioOffsetXMm: 0, gpioOffsetYMm: 0, x: selected.x, y: selected.y || 0, z: selected.z, xMm: selected.xMm || 0, yMm: selected.yMm || 0, zMm: selected.zMm || 0, rx: 0, ry: 0, rz: 0, sourceId: selected.id };
    setComponents((prev) => [...prev, housing]);
    setSelectedId(housing.id);
    setMessage('Housing envelope created from hardware dimensions.');
  };
  const updateHousingParameter = useCallback((field, rawValue) => {
    if (!selectedId) return;
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) return;
    setComponents((prev) => prev.map((c) => c.id === selectedId ? { ...c, [field]: value } : c));
  }, [selectedId]);


  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand">{t(lang, 'appName')}</div>
          <div className="subtitle">{t(lang, 'subtitle')}</div>
        </div>
        <div className="toolbar">
          <button onClick={run}>▶ {t(lang, 'run')}</button>
          <button onClick={() => setStatus('ready')}>■ {t(lang, 'stop')}</button>
          <button onClick={reset}>↻ {t(lang, 'reset')}</button>
          <button className="primary" onClick={() => setMessage(t(lang, 'validation.ready'))}>✓ {t(lang, 'test')}</button>
          <div className="lang-switch">
            <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
            <button className={lang === 'my' ? 'active' : ''} onClick={() => setLang('my')}>မြန်မာ</button>
          </div>
        </div>
      </header>

      <main className="lab-grid">
        <aside className="panel catalog">
          <h2>{t(lang, 'components')}</h2>
          <p className="hint">{t(lang, 'addHint')}</p>
          {catalog.map((type) => (
            <button key={type} className="component-card" onClick={() => addComponent(type)}>
              <span className={'component-icon ' + type}>{type === 'esp32' ? 'MCU' : type === 'ultrasonic' ? 'S' : '●'}</span>
              <span>{t(lang, 'componentTypes.' + type)}</span>
              <span className="add">＋</span>
            </button>
          ))}
        </aside>

        <section className="panel workspace-panel">
          <div className="panel-head">
            <h2>{t(lang, 'workspace')}</h2>
            <span className={'status ' + status}>{status === 'running' ? '● RUNNING' : '● READY'}</span>
          </div>
          <ThreeWorkspace components={components} onSelect={select} onPinSelect={connectPin} onTransformChange={updateComponentTransform} selectedId={selectedId} selectedPin={selectedPin} wiringRuntime={wiringRuntime} onWiringChange={setWiringRuntime} />
          <div className="console">
            <span className="console-dot" />
            {message || (components.length ? t(lang, 'connectHint') : t(lang, 'statusReady'))}
            {connections.length > 0 && <span className="connection-count">{connections.length} connection{connections.length > 1 ? 's' : ''}</span>}
            {simulationResult?.ok && <span className="connection-count">Physics: {simulationResult.solver}</span>}
          </div>
        </section>

        <aside className="panel inspector">
          <h2>{t(lang, 'inspector')}</h2>
          {!selected ? <p className="hint">{t(lang, 'noSelection')}</p> : (
            <div className="inspector-body">
              <div className="selected-title">{t(lang, 'componentTypes.' + selected.type)}</div>
              {selected.hardwareProfileId && hardwareLibrary[selected.hardwareProfileId] && <p className="hint">Model status: {hardwareLibrary[selected.hardwareProfileId]?.verification || 'unverified reference'}</p>}
              <label>{t(lang, 'inspectorFields.type')}<input readOnly value={selected.value} /></label>
              <label>{t(lang, 'inspectorFields.pin')}<input readOnly value={selected.pins.join(' • ')} /></label>
              <label>{t(lang, 'inspectorFields.value')}<input readOnly value={selected.value} /></label>
              <div className="cad-section">
                <div className="cad-title">Precision CAD <span className="mode-badge">Basic</span></div>
                <div className="transform-group">
                  <div className="transform-heading">Position <span>mm</span></div>
                  <div className="transform-grid">
                    {['x','y','z'].map((axis) => <label key={axis}><span>{axis.toUpperCase()}</span><input type="number" step="0.1" value={selected[axis + 'Mm'] ?? selected[axis] * 20 ?? 0} onChange={(e) => updateTransform(axis, e.target.value)} /></label>)}
                  </div>
                  <div className="transform-heading">Rotation <span>deg</span></div>
                  <div className="transform-grid">
                    {['rx','ry','rz'].map((axis) => <label key={axis}><span>{axis.slice(1).toUpperCase()}</span><input type="number" step="1" value={selected[axis] ?? 0} onChange={(e) => updateTransform(axis, e.target.value)} /></label>)}
                  </div>
                </div>
                <div className="dimension-grid">
                  <div><span>W</span><strong>{selected.dimensions?.width || hardwareDimensions[selected.type]?.width || '—'}</strong></div>
                  <div><span>D</span><strong>{selected.dimensions?.depth || hardwareDimensions[selected.type]?.depth || '—'}</strong></div>
                  <div><span>H</span><strong>{selected.dimensions?.height || hardwareDimensions[selected.type]?.height || '—'}</strong></div>
                </div>
                <div className="unit">millimetres (mm) • real-world reference</div>
                <div className="transform-heading">Size <span>mm</span></div>
                <div className="transform-grid">
                  {['width','depth','height'].map((axis) => <label key={axis}><span>{axis === 'width' ? 'W' : axis === 'depth' ? 'D' : 'H'}</span><input type="number" min="0.1" step="0.1" value={selected.dimensions?.[axis] ?? ''} onChange={(e) => updateTransform(axis, e.target.value)} /></label>)}
                </div>
                <div className="cad-actions"><button className="cad-secondary" onClick={measureSelected}>Measure</button><button className="cad-secondary" onClick={runClearanceCheck}>Clearance</button><button className="advanced-toggle" onClick={runManufacturingCheck}>Manufacturing Check</button></div>
                {selected.type !== 'housing' && <button className="cad-action" onClick={createHousing}>＋ Create Housing Envelope</button>}
                {selected.type === 'housing' && (
                  <div className="housing-params">
                    <div className="transform-heading">Housing <span>mm</span></div>
                    <div className="transform-grid">
                      {[
                        ['wallThicknessMm', 'Wall'],
                        ['clearanceMm', 'Clearance'],
                        ['mountingHoleDiameterMm', 'Hole Ø'],
                        ['mountingHoleInsetMm', 'Hole Inset']
                      ].map(([key, label]) => (
                        <label key={key}>
                          <span>{label}</span>
                          <input type="number" step="0.1" value={selected[key] ?? 0} onChange={(e) => {
                            const value = Number(e.target.value);
                            setComponents((prev) => prev.map((item) => item.id === selected.id ? { ...item, [key]: value } : item));
                          }} />
                        </label>
                      ))}
                    </div>
                    <div className="transform-grid">
                      {[
                        ['usbCutoutWidthMm', 'USB W'],
                        ['usbCutoutHeightMm', 'USB H'],
                        ['usbCutoutDepthMm', 'USB D'],
                        ['usbOffsetXMm', 'USB X'],
                        ['gpioCutoutWidthMm', 'GPIO W'],
                        ['gpioCutoutHeightMm', 'GPIO H'],
                        ['gpioCutoutDepthMm', 'GPIO D'],
                        ['gpioOffsetXMm', 'GPIO X']
                      ].map(([key, label]) => (
                        <label key={key}>
                          <span>{label}</span>
                          <input type="number" step="0.1" value={selected[key] ?? 0} onChange={(e) => {
                            const value = Number(e.target.value);
                            setComponents((prev) => prev.map((item) => item.id === selected.id ? { ...item, [key]: value } : item));
                          }} />
                        </label>
                      ))}
                    </div>
                    {selected.connectors?.length > 0 && (
                      <div className="housing-params">
                        <div className="transform-heading">Connector Access</div>
                        <div className="unit">Profile positions are editable in millimetres.</div>
                        {selected.connectors.map((connector, index) => (
                          <div className="transform-grid" key={connector.id || index}>
                            <label><span>{connector.id}</span><input readOnly value={connector.face || 'front'} /></label>
                            <label><span>X</span><input type="number" step="0.1" value={connector.x ?? 0} onChange={(e) => {
                              const value = Number(e.target.value);
                              setComponents((prev) => prev.map((item) => item.id === selected.id
                                ? { ...item, connectors: item.connectors.map((entry, i) => i === index ? { ...entry, x: value } : entry) }
                                : item));
                            }} /></label>
                            <label><span>Y</span><input type="number" step="0.1" value={connector.y ?? 0} onChange={(e) => {
                              const value = Number(e.target.value);
                              setComponents((prev) => prev.map((item) => item.id === selected.id
                                ? { ...item, connectors: item.connectors.map((entry, i) => i === index ? { ...entry, y: value } : entry) }
                                : item));
                            }} /></label>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="unit">Profile: {selected.profileRevision || 'generic reference'} • Geometry: {selected.mechanicalGeometryStatus || 'reference'} • {selected.mountingHoles?.length || 0} mounting holes • {selected.connectors?.length || 0} connector groups</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
