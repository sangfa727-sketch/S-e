import * as THREE from 'three';

export function renderWirePreview(scene, { from, to, valid = true } = {}) {
  const existing = scene.getObjectByName('wire-preview');
  if (existing) scene.remove(existing);
  if (!from || !to) return null;

  const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
  const material = new THREE.LineBasicMaterial({ color: valid ? 0x45d483 : 0xe85d75 });
  const line = new THREE.Line(geometry, material);
  line.name = 'wire-preview';
  line.userData.generated = true;
  scene.add(line);
  return line;
}

export function clearWirePreview(scene) {
  const preview = scene.getObjectByName('wire-preview');
  if (preview) scene.remove(preview);
}

export function renderCommittedWires(scene, wires = []) {
  scene.children
    .filter((object) => object.userData.wire)
    .forEach((object) => scene.remove(object));

  for (const wire of wires) {
    if (!wire.fromPoint || !wire.toPoint) continue;
    const geometry = new THREE.BufferGeometry().setFromPoints([wire.fromPoint, wire.toPoint]);
    const material = new THREE.LineBasicMaterial({ color: 0x65b5ff });
    const line = new THREE.Line(geometry, material);
    line.name = `wire-${wire.id}`;
    line.userData.wire = true;
    scene.add(line);
  }
}
