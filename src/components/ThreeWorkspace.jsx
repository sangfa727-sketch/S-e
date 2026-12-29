import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SUBTRACTION, Brush, Evaluator } from 'three-bvh-csg';
import { hardwareDimensions, getMechanicalGeometry } from '../cad.js';
import { wireKind } from '../simulation.js';

// Pin positions around a component body — shared by pin spheres and wires.
export function pinLocalPosition(index, count) {
  const angle = (index / Math.max(count, 1)) * Math.PI * 2;
  return { x: Math.cos(angle) * 0.7, y: 0.25, z: Math.sin(angle) * 0.45 };
}

function pinWorldPosition(component, pin) {
  const index = (component.pins || []).indexOf(pin);
  const local = pinLocalPosition(Math.max(index, 0), (component.pins || []).length);
  const ry = THREE.MathUtils.degToRad(component.ry || 0);
  const cos = Math.cos(ry), sin = Math.sin(ry);
  return new THREE.Vector3(
    (component.x ?? 0) + local.x * cos + local.z * sin,
    (component.y ?? 0) + local.y,
    (component.z ?? 0) - local.x * sin + local.z * cos,
  );
}

export default function ThreeWorkspace({ components, connections = [], simState = {}, running = false, onSelect, onPinSelect, onTransformChange, selectedId, selectedPin }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ scene: null, camera: null, renderer: null, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), snap: true, drag: null });
  const componentsRef = useRef(components);
  const transformRef = useRef(onTransformChange);
  componentsRef.current = components;
  transformRef.current = onTransformChange;

  useEffect(() => {
    const mount = mountRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07111f);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 7.8, 9.5);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x0a1220, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(4, 8, 5);
    scene.add(key);

    const grid = new THREE.GridHelper(14, 28, 0x28415e, 0x14283d);
    grid.position.y = -0.55;
    scene.add(grid);
    const snapGuide = new THREE.Group();
    snapGuide.userData.generated = true;
    scene.add(snapGuide);

    const resize = () => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    window.addEventListener('resize', resize);

    stateRef.current = { scene, camera, renderer, raycaster: stateRef.current.raycaster, pointer: stateRef.current.pointer, animated: stateRef.current.animated || [] };

    const clock = new THREE.Clock();
    const animate = () => {
      const elapsed = clock.getElapsedTime();
      (stateRef.current.animated || []).forEach((item) => {
        if (item.kind === 'motor') item.object.rotation.z -= 0.25 * item.direction;
        if (item.kind === 'servo') item.object.rotation.y = Math.sin(elapsed * 2.2) * 1.1;
        if (item.kind === 'led') {
          const pulse = 0.85 + Math.sin(elapsed * 6) * 0.15;
          item.object.material.opacity = 0.32 * pulse;
          item.object.scale.setScalar(pulse);
        }
      });
      renderer.render(scene, camera);
      stateRef.current.frame = requestAnimationFrame(animate);
    };
    animate();

    const getPointer = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        ndcX: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        ndcY: -((event.clientY - rect.top) / rect.height) * 2 + 1
      };
    };

    const pick = (event) => {
      const { ndcX, ndcY } = getPointer(event);
      stateRef.current.pointer.set(ndcX, ndcY);
      stateRef.current.raycaster.setFromCamera(stateRef.current.pointer, camera);
      const hits = stateRef.current.raycaster.intersectObjects(scene.children, true);
      return hits.find((h) => h.object.userData.componentId || h.object.userData.pin);
    };

    const handlePointerDown = (event) => {
      if (event.button !== 0 && event.button !== 2) return;
      const hit = pick(event);
      if (!hit) return;
      const componentId = hit.object.userData.componentId;
      if (!componentId || hit.object.userData.pin) return;

      const component = componentsRef.current.find((c) => c.id === componentId);
      if (!component) return;

      const { ndcX, ndcY } = getPointer(event);
      stateRef.current.pointer.set(ndcX, ndcY);
      stateRef.current.raycaster.setFromCamera(stateRef.current.pointer, camera);

      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -component.y);
      const hitPoint = new THREE.Vector3();
      const hasPoint = stateRef.current.raycaster.ray.intersectPlane(plane, hitPoint);
      if (!hasPoint) return;

      stateRef.current.drag = {
        id: componentId,
        button: event.button,
        startX: event.clientX,
        startY: event.clientY,
        startRotation: component.ry || 0,
        plane,
        offsetX: component.x - hitPoint.x,
        offsetZ: component.z - hitPoint.z,
        moved: false
      };
      renderer.domElement.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    };

    const handlePointerMove = (event) => {
      const drag = stateRef.current.drag;
      if (!drag) return;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3) drag.moved = true;

      if (drag.button === 2) {
        const delta = event.clientX - drag.startX;
        const nextRy = Math.round((drag.startRotation + delta * 0.5) / 5) * 5;
        transformRef.current(drag.id, { ry: nextRy });
        return;
      }

      const { ndcX, ndcY } = getPointer(event);
      stateRef.current.pointer.set(ndcX, ndcY);
      stateRef.current.raycaster.setFromCamera(stateRef.current.pointer, camera);
      const point = new THREE.Vector3();
      if (!stateRef.current.raycaster.ray.intersectPlane(drag.plane, point)) return;

      const snapMm = 2.5;
      const xMm = Math.round(((point.x + drag.offsetX) * 20) / snapMm) * snapMm;
      const zMm = Math.round(((point.z + drag.offsetZ) * 20) / snapMm) * snapMm;
      transformRef.current(drag.id, { x: xMm / 20, z: zMm / 20, xMm, zMm });
    };

    const handlePointerUp = (event) => {
      const drag = stateRef.current.drag;
      stateRef.current.drag = null;
      if (drag) renderer.domElement.releasePointerCapture?.(event.pointerId);
      if (!drag || drag.moved) return;
      const hit = pick(event);
      if (!hit) return;
      if (hit.object.userData.pin) onPinSelect(hit.object.userData.pin);
      else if (hit.object.userData.componentId) onSelect(hit.object.userData.componentId);
    };

    const handleContextMenu = (event) => event.preventDefault();

    /* Selection is handled on pointerup to avoid duplicate click events. */
    const handleClick = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      stateRef.current.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      stateRef.current.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      stateRef.current.raycaster.setFromCamera(stateRef.current.pointer, camera);
      const hits = stateRef.current.raycaster.intersectObjects(scene.children, true);
      const hit = hits.find((h) => h.object.userData.componentId || h.object.userData.pin);
      if (!hit) return;
      if (hit.object.userData.pin) onPinSelect(hit.object.userData.pin);
      else onSelect(hit.object.userData.componentId);
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('contextmenu', handleContextMenu);
    // Keep click listener disabled; pointerup is the single selection path.

    return () => {
      cancelAnimationFrame(stateRef.current.frame);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      // no click listener to remove
      window.removeEventListener('resize', resize);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [onSelect, onPinSelect]);

  useEffect(() => {
    const { scene } = stateRef.current;
    if (!scene) return;
    scene.children
      .filter((o) => o.userData.componentId || o.userData.pin || o.userData.generated)
      .forEach((o) => scene.remove(o));

    const animated = [];
    const palette = {
      esp32: 0x334a67, arduino: 0x23634d, breadboard: 0xe7e2d2,
      led: 0xe84a5a, resistor: 0xc39b61, servo: 0x5d6680,
      ultrasonic: 0x315d88, motor: 0x4d5361
    };

    components.forEach((c) => {
      const d = c.dimensions ?? hardwareDimensions[c.type] ?? { width: 40, depth: 30, height: 15 };
      const group = new THREE.Group();
      group.userData.componentId = c.id;
      group.userData.generated = true;
      const rawX = c.x ?? (c.xMm || 0) / 20;
      const rawY = c.y ?? (c.yMm || 0) / 20;
      const rawZ = c.z ?? (c.zMm || 0) / 20;
      group.position.set(rawX, rawY, rawZ);
      group.rotation.set(THREE.MathUtils.degToRad(c.rx || 0), THREE.MathUtils.degToRad(c.ry || 0), THREE.MathUtils.degToRad(c.rz || 0));
      group.userData.realDimensions = d;

      const material = new THREE.MeshStandardMaterial({ color: c.type === 'housing' ? 0x49677f : (palette[c.type] ?? 0x54708c), metalness: c.type === 'housing' ? 0.05 : 0.2, roughness: 0.65, transparent: c.type === 'housing', opacity: c.type === 'housing' ? 0.28 : 1, depthWrite: c.type !== 'housing' });
      let mesh;
      if (c.type === 'housing') {
        const unit = 20;
        const wall = Math.max(1.5, Number(c.wallThicknessMm ?? 2.5));
        const w = d.width / unit, h = d.height / unit, dep = d.depth / unit;
        const source = componentsRef.current.find((item) => item.id === c.sourceId);
        const geometrySpec = source?.hardwareProfileId ? getMechanicalGeometry(source.hardwareProfileId) : null;
      if (c.type === 'housing' && source) {
        const housingGroup = new THREE.Group();
        housingGroup.name = 'housing-assembly';
        const boardD = source.dimensions || d;
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(Number(boardD.width) / unit, Number(boardD.height) / unit, Number(boardD.depth) / unit),
          new THREE.MeshStandardMaterial({ color: 0x1f6f5b, roughness: 0.75, metalness: 0.05 })
        );
        board.position.y = (wall + Number(c.clearanceMm ?? 1.5) + Number(boardD.height) / 2) / unit;
        housingGroup.add(board);
        const postRadius = Math.max(1.5, Number(c.mountingHoleDiameterMm ?? 3.2) / 2 - 0.4) / unit;
        (c.mountingHoles || []).forEach((hole) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(postRadius, postRadius, Math.max(2, Number(c.wallThicknessMm ?? 2.5)) / unit, 16), new THREE.MeshStandardMaterial({ color: 0x6b7280 }));
          post.position.set(Number(hole.x) / unit, Number(c.wallThicknessMm ?? 2.5) / unit / 2, Number(hole.z) / unit);
          housingGroup.add(post);
        });
        housingGroup.userData.componentId = c.id;
        group.add(housingGroup);
      }
        const sd = source?.dimensions ?? d;
        const clearance = Math.max(0, Number(c.clearanceMm ?? 1.5));
        const innerW = Math.max(1, (Number(sd.width) + clearance * 2) / unit);
        const innerH = Math.max(1, (Number(sd.height) + clearance) / unit);
        const innerD = Math.max(1, (Number(sd.depth) + clearance * 2) / unit);
        const outer = new Brush(new THREE.BoxGeometry(w, h, dep));
        const cavity = new Brush(new THREE.BoxGeometry(innerW, innerH, innerD));
        cavity.position.y = wall / unit / 2;
        const profileConnectors = Array.isArray(c.connectors) && c.connectors.length ? c.connectors : (geometrySpec?.keepouts?.length ? geometrySpec.keepouts : [
          { id: 'usb', type: 'usb', face: 'front', width: Number(c.usbCutoutWidthMm ?? 12), height: Number(c.usbCutoutHeightMm ?? 6), depth: Number(c.usbCutoutDepthMm ?? 8), x: Number(c.usbOffsetXMm ?? 0), y: Number(c.usbOffsetYMm ?? 0) },
          { id: 'gpio', type: 'gpio', face: 'rear', width: Number(c.gpioCutoutWidthMm ?? 30), height: Number(c.gpioCutoutHeightMm ?? 5), depth: Number(c.gpioCutoutDepthMm ?? 8), x: Number(c.gpioOffsetXMm ?? 0), y: Number(c.gpioOffsetYMm ?? 0) }
        ]);
        const connectorCutters = profileConnectors.map((connector) => {
          const width = Number(connector.width ?? 0), height = Number(connector.height ?? 0), depth = Number(connector.depth ?? 8);
          const cutter = new Brush(new THREE.BoxGeometry(width / unit, height / unit, depth / unit));
          const face = connector.face === 'rear' ? 1 : -1;
          cutter.position.set(Number(connector.x ?? 0) / unit, Number(connector.y ?? 0) / unit, face * dep / 2);
          return cutter;
        });
        const holeD = Number(c.mountingHoleDiameterMm ?? 3.2);
        const profileHoles = Array.isArray(c.mountingHoles) && c.mountingHoles.length ? c.mountingHoles : (geometrySpec?.mountingHoles?.length ? geometrySpec.mountingHoles : null);
        const inset = Number(c.mountingHoleInsetMm ?? 4);
        const hx = w / 2 - inset / unit, hz = dep / 2 - inset / unit;
        const holePositions = profileHoles ?? [[-hx,-hz],[hx,-hz],[-hx,hz],[hx,hz]].map(([x,z]) => ({ x: x * unit, z: z * unit }));
        const holes = holePositions.map(({x,z}) => {
          const cutter = new Brush(new THREE.CylinderGeometry(holeD / unit / 2, holeD / unit / 2, h * 1.5, 24));
          cutter.position.set(x / unit, 0, z / unit);
          return cutter;
        });
        outer.updateMatrixWorld(); cavity.updateMatrixWorld(); connectorCutters.forEach((x) => x.updateMatrixWorld());
        holes.forEach((x) => x.updateMatrixWorld());
        const evaluator = new Evaluator();
        let result = evaluator.evaluate(outer, cavity, SUBTRACTION);
        connectorCutters.forEach((connector) => { result = evaluator.evaluate(result, connector, SUBTRACTION); });
        holes.forEach((hole) => { result = evaluator.evaluate(result, hole, SUBTRACTION); });
        result.material = material;
        mesh = result;
      } else {
        const geometry = c.type === 'led' ? new THREE.CylinderGeometry(0.18, 0.22, 0.45, 20)
          : c.type === 'resistor' ? new THREE.CapsuleGeometry(0.12, 0.7, 6, 12)
          : new THREE.BoxGeometry(c.type === 'breadboard' ? 3.8 : 1.7, 0.28, c.type === 'breadboard' ? 2.2 : 1.15);
        mesh = new THREE.Mesh(geometry, material);
        const realScale = Math.max(d.width, d.depth) / 55;
        mesh.scale.setScalar(realScale);
      }
      mesh.userData.componentId = c.id;
      group.add(mesh);

      const energised = running && simState[c.id]?.on;
      if (c.type === 'led' && energised) {
        material.emissive = new THREE.Color(0xff2233);
        material.emissiveIntensity = 2.4;
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 18, 18),
          new THREE.MeshBasicMaterial({ color: 0xff5566, transparent: true, opacity: 0.3, depthWrite: false })
        );
        halo.position.y = 0.3;
        halo.userData.componentId = c.id;
        group.add(halo);
        animated.push({ kind: 'led', object: halo });
      }
      if (c.type === 'motor') {
        const shaft = new THREE.Group();
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 0.55, 12),
          new THREE.MeshStandardMaterial({ color: 0xd7dee8, metalness: 0.8, roughness: 0.3 })
        );
        rod.rotation.x = Math.PI / 2;
        const marker = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.34, 0.09),
          new THREE.MeshStandardMaterial({ color: 0xffd166 })
        );
        marker.position.set(0, 0.17, 0.24);
        shaft.add(rod, marker);
        shaft.position.set(0, 0.1, 0.55);
        shaft.traverse((o) => { o.userData.componentId = c.id; });
        group.add(shaft);
        if (energised) animated.push({ kind: 'motor', object: shaft, direction: simState[c.id].direction || 1 });
      }
      if (c.type === 'servo') {
        const arm = new THREE.Group();
        const horn = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.06, 0.16),
          new THREE.MeshStandardMaterial({ color: 0xf2f5f9, roughness: 0.5 })
        );
        horn.position.x = 0.32;
        arm.add(horn);
        arm.position.y = 0.32;
        arm.traverse((o) => { o.userData.componentId = c.id; });
        group.add(arm);
        if (energised) animated.push({ kind: 'servo', object: arm });
      }

      const pinNames = c.pins ?? [];
      pinNames.forEach((pin, i) => {
        const p = new THREE.Mesh(
          new THREE.SphereGeometry(0.07, 10, 10),
          new THREE.MeshStandardMaterial({ color: selectedPin === c.id + ':' + pin ? 0xffd166 : 0x7bdff2, emissive: selectedPin === c.id + ':' + pin ? 0x8a5a00 : 0x003b4d })
        );
        const lp = pinLocalPosition(i, pinNames.length);
        p.position.set(lp.x, lp.y, lp.z);
        p.userData.pin = c.id + ':' + pin;
        group.add(p);
      });

      if (selectedId === c.id) group.scale.setScalar(1.08);
      scene.add(group);
    });

    // Wires between connected pins, coloured by electrical role.
    const wireColors = { power: 0xe5484d, ground: 0x3a4356, signal: 0xf5c542 };
    const byId = new Map(components.map((c) => [c.id, c]));
    connections.forEach((conn) => {
      const [aId, aPin] = [conn.a.slice(0, conn.a.indexOf(':')), conn.a.slice(conn.a.indexOf(':') + 1)];
      const [bId, bPin] = [conn.b.slice(0, conn.b.indexOf(':')), conn.b.slice(conn.b.indexOf(':') + 1)];
      const aComp = byId.get(aId), bComp = byId.get(bId);
      if (!aComp || !bComp) return;
      const start = pinWorldPosition(aComp, aPin);
      const end = pinWorldPosition(bComp, bPin);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y += 0.55 + start.distanceTo(end) * 0.12;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const wire = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.028, 8),
        new THREE.MeshStandardMaterial({
          color: wireColors[wireKind(components, conn)] ?? 0x7bdff2,
          emissive: running ? (wireColors[wireKind(components, conn)] ?? 0x7bdff2) : 0x000000,
          emissiveIntensity: running ? 0.55 : 0,
          roughness: 0.45,
        })
      );
      wire.userData.generated = true;
      scene.add(wire);
    });

    stateRef.current.animated = animated;
  }, [components, connections, simState, running, selectedId, selectedPin]);

  return <div className="three-workspace" ref={mountRef} aria-label="3D electronics workspace" />;
}
