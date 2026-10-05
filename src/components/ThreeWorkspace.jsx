import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { hardwareDimensions } from '../cad.js';

export default function ThreeWorkspace({ components, onSelect, onPinSelect, selectedId, selectedPin }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ scene: null, camera: null, renderer: null, raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(), snap: true });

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

    stateRef.current = { scene, camera, renderer, raycaster: stateRef.current.raycaster, pointer: stateRef.current.pointer };

    const animate = () => {
      renderer.render(scene, camera);
      stateRef.current.frame = requestAnimationFrame(animate);
    };
    animate();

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
    renderer.domElement.addEventListener('click', handleClick);

    return () => {
      cancelAnimationFrame(stateRef.current.frame);
      renderer.domElement.removeEventListener('click', handleClick);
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
      const snapStep = 0.5;
      group.position.set(Math.round(rawX / snapStep) * snapStep, Math.round(rawY / snapStep) * snapStep, Math.round(rawZ / snapStep) * snapStep);
      group.rotation.set(THREE.MathUtils.degToRad(c.rx || 0), THREE.MathUtils.degToRad(c.ry || 0), THREE.MathUtils.degToRad(c.rz || 0));
      group.userData.realDimensions = d;

      const geometry = c.type === 'housing' ? new THREE.BoxGeometry(1, 0.5, 0.8)
        : c.type === 'led' ? new THREE.CylinderGeometry(0.18, 0.22, 0.45, 20)
        : c.type === 'resistor' ? new THREE.CapsuleGeometry(0.12, 0.7, 6, 12)
        : new THREE.BoxGeometry(c.type === 'breadboard' ? 3.8 : 1.7, 0.28, c.type === 'breadboard' ? 2.2 : 1.15);
      const material = new THREE.MeshStandardMaterial({ color: c.type === 'housing' ? 0x49677f : (palette[c.type] ?? 0x54708c), metalness: c.type === 'housing' ? 0.05 : 0.2, roughness: 0.65, transparent: c.type === 'housing', opacity: c.type === 'housing' ? 0.22 : 1, depthWrite: c.type !== 'housing' });
      const mesh = new THREE.Mesh(geometry, material);
      const realScale = Math.max(d.width, d.depth) / 55;
      mesh.scale.setScalar(realScale);
      if (c.type === 'housing') mesh.scale.set((d.width / 55) * 1.1, (d.height / 15) * 0.6, (d.depth / 55) * 1.1);
      mesh.userData.componentId = c.id;
      group.add(mesh);

      const pinNames = c.pins ?? [];
      pinNames.forEach((pin, i) => {
        const angle = (i / Math.max(pinNames.length, 1)) * Math.PI * 2;
        const p = new THREE.Mesh(
          new THREE.SphereGeometry(0.07, 10, 10),
          new THREE.MeshStandardMaterial({ color: selectedPin === c.id + ':' + pin ? 0xffd166 : 0x7bdff2, emissive: selectedPin === c.id + ':' + pin ? 0x8a5a00 : 0x003b4d })
        );
        p.position.set(Math.cos(angle) * 0.7, 0.25, Math.sin(angle) * 0.45);
        p.userData.pin = c.id + ':' + pin;
        group.add(p);
      });

      if (selectedId === c.id) group.scale.setScalar(1.08);
      scene.add(group);
    });
  }, [components, selectedId, selectedPin]);

  return <div className="three-workspace" ref={mountRef} aria-label="3D electronics workspace" />;
}
