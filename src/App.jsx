import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ThreeWorkspace from './components/ThreeWorkspace.jsx';
import { t } from './i18n.js';
import { validateCircuit, hasErrors } from './simulation.js';
import { generateSketch } from './codegen.js';
import { lessons } from './lessons.js';

const STORAGE_KEY = 'stailla-electronic-lab-v1';

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data.components) || !Array.isArray(data.connections)) return null;
    return data;
  } catch { return null; }
}
import { hardwareDimensions, hardwareProfiles, hardwareLibrary, hardwareProfileAliases, resolveHardwareProfileId, getMechanicalGeometry, componentModelStatus, validateHardwareProfile, validateHousingGeometry, validateMechanicalGeometrySource } from './cad.js';

const catalog = ['esp32','arduino','breadboard','led','resistor','button','buzzer','potentiometer','dht11','relay','servo','ultrasonic','motor'];
const defaults = {
  esp32: { pins: ['3V3','GND','GPIO18','GPIO23','GPIO25'], value: 'ESP32 DevKit' },
  arduino: { pins: ['5V','GND','D13','D9','A0'], value: 'Arduino Uno' },
  breadboard: { pins: ['POWER+','POWER-','ROW-A','ROW-B'], value: 'Standard' },
  led: { pins: ['ANODE','CATHODE'], value: 'Red LED' },
  resistor: { pins: ['A','B'], value: '220 Ω' },
  servo: { pins: ['VCC','GND','SIGNAL'], value: 'SG90' },
  ultrasonic: { pins: ['VCC','TRIG','ECHO','GND'], value: 'HC-SR04' },
  motor: { pins: ['+','-'], value: 'DC Motor' },
  button: { pins: ['A','B'], value: 'Push Button', pressed: false },
  buzzer: { pins: ['+','-'], value: 'Active Buzzer' },
  potentiometer: { pins: ['VCC','GND','OUT'], value: '10kΩ Pot', value01: 0.5 },
  dht11: { pins: ['VCC','DATA','GND'], value: 'DHT11' },
  relay: { pins: ['VCC','GND','IN'], value: 'Relay Module' },
};

export default function App() {
  const [saved] = useState(loadSaved);
  const [lang, setLang] = useState(saved?.lang === 'my' ? 'my' : 'en');
  const [components, setComponents] = useState(saved?.components ?? []);
  const [connections, setConnections] = useState(saved?.connections ?? []);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedPin, setSelectedPin] = useState(null);
  const [status, setStatus] = useState('ready');
  const [message, setMessage] = useState('');
  const [showIssues, setShowIssues] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [panel, setPanel] = useState(null); // 'lessons' | 'code' | null
  const [activeLesson, setActiveLesson] = useState(null);
  const [copied, setCopied] = useState(false);

  const validation = useMemo(() => validateCircuit(components, connections), [components, connections]);
  const running = status === 'running';
  const sketch = useMemo(() => generateSketch(components, connections), [components, connections]);
  const buzzerOn = running && components.some((c) => c.type === 'buzzer' && validation.state[c.id]?.on);

  // Real buzzer tone while energised (starts from the Run tap, stops with it).
  useEffect(() => {
    if (!buzzerOn) return undefined;
    let ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2000;
      gain.gain.value = 0.015;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      return () => { osc.stop(); ctx.close(); };
    } catch { return undefined; }
  }, [buzzerOn]);

  const loadLesson = (lesson) => {
    const built = lesson.build();
    setComponents(built.components);
    setConnections(built.connections);
    setSelectedId(null);
    setSelectedPin(null);
    setStatus('ready');
    setShowIssues(false);
    setActiveLesson(lesson.id);
    setPanel(null);
    setMessage(lesson.goal[lang] || lesson.goal.en);
  };

  // Autosave the workspace so a paused project survives reloads.
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ components, connections, lang })); } catch { /* storage full/blocked */ }
  }, [components, connections, lang]);

  const addComponent = useCallback((type) => {
    const d = defaults[type];
    let n = 0;
    const slotTaken = (slot) => components.some((c) => Math.abs((c.x ?? 0) - ((slot % 4) - 1.5) * 2) < 0.9 && Math.abs((c.z ?? 0) - (Math.floor(slot / 4) - 0.5) * 1.8) < 0.9);
    while (slotTaken(n)) n += 1;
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

  const issueText = useCallback((issue) => {
    const comp = components.find((c) => c.id === issue.componentId);
    const name = comp ? `${t(lang, 'componentTypes.' + comp.type) || comp.value}` : '';
    return t(lang, 'checks.' + issue.code).replace('{name}', name).replace('{pin}', issue.pin || '');
  }, [components, lang]);

  const run = () => {
    setShowIssues(true);
    if (hasErrors(validation.issues)) {
      setStatus('ready');
      setMessage(t(lang, 'fixErrorsFirst'));
      return;
    }
    setStatus('running');
    setMessage(validation.issues.length ? t(lang, 'runningWithWarnings') : t(lang, 'simulationRunning'));
  };
  const test = () => {
    setShowIssues(true);
    setMessage(validation.issues.length ? t(lang, 'testProblems') : t(lang, 'testPassed'));
  };
  const reset = () => {
    setStatus('ready');
    setConnections([]);
    setSelectedPin(null);
    setShowIssues(false);
    setMessage(t(lang, 'statusReady'));
  };
  const deleteComponent = useCallback((id) => {
    setComponents((prev) => prev.filter((c) => c.id !== id));
    setConnections((prev) => prev.filter((c) => !c.a.startsWith(id + ':') && !c.b.startsWith(id + ':')));
    setSelectedId((prev) => (prev === id ? null : prev));
    setSelectedPin(null);
  }, []);
  const deleteConnection = useCallback((conn) => {
    setConnections((prev) => prev.filter((c) => c !== conn));
  }, []);
  const newProject = () => {
    if (!confirmNew) { setConfirmNew(true); return; }
    setConfirmNew(false);
    setComponents([]);
    setConnections([]);
    setSelectedId(null);
    setSelectedPin(null);
    setStatus('ready');
    setShowIssues(false);
    setMessage(t(lang, 'cleared'));
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
        deleteComponent(selectedId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, deleteComponent]);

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
    <div className={"app-shell" + (selected ? " has-selection" : "")}>
      <header className="topbar">
        <div>
          <div className="brand">{t(lang, 'appName')}</div>
          <div className="subtitle">{t(lang, 'subtitle')}</div>
        </div>
        <div className="toolbar">
          <button onClick={run}>▶ {t(lang, 'run')}</button>
          <button onClick={() => setStatus('ready')}>■ {t(lang, 'stop')}</button>
          <button onClick={reset}>↻ {t(lang, 'reset')}</button>
          <button className="primary" onClick={test}>✓ {t(lang, 'test')}</button>
          <button className={confirmNew ? 'danger' : ''} onClick={newProject}>{confirmNew ? t(lang, 'confirmNew') : '＋ ' + t(lang, 'newProject')}</button>
          <button onClick={() => setPanel('lessons')}>📚 {t(lang, 'lessons')}</button>
          <button onClick={() => { setCopied(false); setPanel('code'); }}>{'</>'} {t(lang, 'exportCode')}</button>
          <span className="saved-note">✓ {t(lang, 'saved')}</span>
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
              <span className="component-meta">
                <span>{t(lang, 'componentTypes.' + type)}</span>
                <small>{defaults[type].value} · {defaults[type].pins.length} pins</small>
              </span>
              <span className="add">＋</span>
            </button>
          ))}
        </aside>

        <section className="panel workspace-panel">
          <div className="panel-head">
            <h2>{t(lang, 'workspace')}</h2>
            <span className={'status ' + status}>{status === 'running' ? '● RUNNING' : '● READY'}</span>
          </div>
          <div className="workspace-stage">
          {components.length === 0 && (
            <div className="empty-hint">
              <div className="empty-hint-icon">⚡</div>
              <p>{t(lang, 'addHint')}</p>
            </div>
          )}
          <ThreeWorkspace components={components} connections={connections} simState={validation.state} running={running} onSelect={select} onPinSelect={connectPin} onTransformChange={updateComponentTransform} selectedId={selectedId} selectedPin={selectedPin} />
          </div>
          <div className="console">
            <span className="console-dot" />
            {message || (components.length ? t(lang, 'connectHint') : t(lang, 'statusReady'))}
            {connections.length > 0 && <span className="connection-count">{connections.length} connection{connections.length > 1 ? 's' : ''}</span>}
          </div>
          {showIssues && validation.issues.length > 0 && (
            <ul className="issue-list">
              {validation.issues.map((issue, i) => (
                <li key={i} className={'issue ' + issue.level}>{issue.level === 'error' ? '✕' : '⚠'} {issueText(issue)}</li>
              ))}
            </ul>
          )}
        </section>

        <aside className="panel inspector">
          <div className="inspector-head">
            <h2>{t(lang, 'inspector')}</h2>
            {selected && <button className="inspector-close" aria-label="Close inspector" onClick={() => setSelectedId(null)}>✕</button>}
          </div>
          {!selected ? <p className="hint">{t(lang, 'noSelection')}</p> : (
            <div className="inspector-body">
              <div className="selected-title">{t(lang, 'componentTypes.' + selected.type) || selected.value}</div>
              <div className="conn-section">
                <div className="transform-heading">{t(lang, 'connections')}</div>
                {connections.filter((c) => c.a.startsWith(selected.id + ':') || c.b.startsWith(selected.id + ':')).length === 0
                  ? <p className="hint">{t(lang, 'noConnectionsYet')}</p>
                  : connections.filter((c) => c.a.startsWith(selected.id + ':') || c.b.startsWith(selected.id + ':')).map((conn, i) => {
                      const label = (key) => {
                        const [id, pin] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
                        const comp = components.find((c) => c.id === id);
                        return `${comp ? (t(lang, 'componentTypes.' + comp.type) || comp.value) : id} · ${pin}`;
                      };
                      return (
                        <div className="conn-row" key={i}>
                          <span>{label(conn.a)} ↔ {label(conn.b)}</span>
                          <button aria-label="Delete wire" onClick={() => deleteConnection(conn)}>✕</button>
                        </div>
                      );
                    })}
                <button className="delete-component" onClick={() => deleteComponent(selected.id)}>🗑 {t(lang, 'deleteComponent')}</button>
              </div>
              {selected.type === 'button' && (
                <button className={"press-button" + (selected.pressed ? " pressed" : "")}
                  onClick={() => setComponents((prev) => prev.map((c) => c.id === selected.id ? { ...c, pressed: !c.pressed } : c))}>
                  {selected.pressed ? '● ' + t(lang, 'pressed') + ' — ' + t(lang, 'release') : '○ ' + t(lang, 'press')}
                </button>
              )}
              {selected.type === 'potentiometer' && (
                <label className="knob-control">{t(lang, 'knob')}: {Math.round((selected.value01 ?? 0.5) * 100)}%
                  <input type="range" min="0" max="100" value={Math.round((selected.value01 ?? 0.5) * 100)}
                    onChange={(e) => setComponents((prev) => prev.map((c) => c.id === selected.id ? { ...c, value01: Number(e.target.value) / 100 } : c))} />
                </label>
              )}
              {selected.type === 'dht11' && running && validation.state[selected.id]?.on && (
                <p className="hint">{t(lang, 'reading')}: 28.5°C · 62% RH (simulated)</p>
              )}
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

      {panel && (
        <div className="sheet-backdrop" onClick={() => setPanel(null)}>
          <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>{panel === 'lessons' ? '📚 ' + t(lang, 'lessons') : '</> ' + t(lang, 'exportCode')}</h2>
              <button className="inspector-close" aria-label={t(lang, 'close')} onClick={() => setPanel(null)}>✕</button>
            </div>
            {panel === 'lessons' ? (
              <div className="lesson-list">
                <p className="hint">{t(lang, 'lessonReplaces')}</p>
                {lessons.map((lesson) => (
                  <article key={lesson.id} className={"lesson-card" + (activeLesson === lesson.id ? " active" : "")}>
                    <h3>{lesson.title[lang] || lesson.title.en}</h3>
                    <p>{lesson.goal[lang] || lesson.goal.en}</p>
                    <ol>{(lesson.steps[lang] || lesson.steps.en).map((step, i) => <li key={i}>{step}</li>)}</ol>
                    <button className="cad-action" onClick={() => loadLesson(lesson)}>{t(lang, 'loadLesson')}</button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="code-panel">
                <pre>{sketch}</pre>
                <div className="code-actions">
                  <button className="cad-action" onClick={async () => {
                    try { await navigator.clipboard.writeText(sketch); setCopied(true); } catch { setCopied(false); }
                  }}>{copied ? t(lang, 'copied') : t(lang, 'copyCode')}</button>
                  <button className="cad-secondary" onClick={() => {
                    const blob = new Blob([sketch], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = 'stailla-electronic-lab.ino'; a.click();
                    URL.revokeObjectURL(url);
                  }}>{t(lang, 'downloadIno')}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
