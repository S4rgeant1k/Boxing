import * as THREE from 'three';

(() => {
  const $ = (s) => document.querySelector(s);
  const layer = $('#wreck3dLayer');
  const canvas = $('#wreck3dCanvas');
  const menu = $('#menu');
  const toggle = $('#set3D');
  if (!layer || !canvas || !toggle) return;

  const STORAGE_KEY = 'wreckbox.mode3d.beta';
  try { toggle.checked = localStorage.getItem(STORAGE_KEY) === '1'; } catch (_) { toggle.checked = false; }
  toggle.addEventListener('change', () => {
    try { localStorage.setItem(STORAGE_KEY, toggle.checked ? '1' : '0'); } catch (_) {}
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#91c9ef');
  scene.fog = new THREE.Fog('#91c9ef', 34, 90);
  const camera = new THREE.OrthographicCamera(-18, 18, 10, -10, .1, 180);
  const ambient = new THREE.HemisphereLight('#f1f7ff', '#66594a', 2.2); scene.add(ambient);
  const sun = new THREE.DirectionalLight('#fff1c6', 3.0); sun.position.set(-12, 24, 14); scene.add(sun);
  const fill = new THREE.DirectionalLight('#a5d7ff', 1.4); fill.position.set(16, 9, -12); scene.add(fill);

  let renderer = null;
  let running = false;
  let lastTime = 0;
  let viewHeight = 19;
  const target = new THREE.Vector3(0, 7, 0);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const world = new THREE.Group(); scene.add(world);
  const blocks = [], buildings = [], debris = [], effects = [], meteors = [], picks = [];
  let selected = null, selectedBox = null, tool = 'select', destroyedPieces = 0, totalPieces = 0;
  let frame = 0;

  const material = (color, roughness = .85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = {
    grass: material('#657c45'), asphalt: material('#30343b'), line: material('#e7d6a1'), curb: material('#b9b4a7'),
    brick: material('#9f5140'), brick2: material('#bd6848'), wood: material('#946c46'), plaster: material('#d2c2a2'), concrete: material('#a6a49d'),
    roof: material('#37404b'), glass: material('#76bfe4', .25, .15), glassDark: material('#3e7695', .25, .18),
    trunk: material('#694329'), leaves: material('#548349'), leaves2: material('#70964e'), carRed: material('#c94736', .48), carBlue: material('#3888a6', .38), carGlass: material('#82bfd0', .22), tire: material('#202229'),
    white: material('#eee5d2'), yellow: material('#f4bd2d'), steel: material('#747c82', .5, .45),
  };
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = new THREE.CylinderGeometry(.32, .32, .18, 12);
  const blockGeo = new THREE.BoxGeometry(.92, .72, .92);
  const pickMat = new THREE.MeshBasicMaterial({ color: '#ffe05a', wireframe: true, transparent: true, opacity: .85 });

  function addBox(parent, geo, mat, pos, scale, rotY = 0) {
    const o = new THREE.Mesh(geo, mat); o.position.set(...pos); o.scale.set(...scale); o.rotation.y = rotY; parent.add(o); return o;
  }
  function createBuilding(name, x, z, cols, floors, depth, wallMat) {
    const group = new THREE.Group(); group.position.set(x, 0, z); world.add(group);
    const b = { name, group, pieces: [], original: 0, color: wallMat.color.getHexString() };
    buildings.push(b);
    const wall = wallMat;
    for (let y = 0; y < floors; y++) for (let ix = 0; ix < cols; ix++) for (let iz = 0; iz < depth; iz++) {
      const facade = iz === depth - 1 && y > 0 && (ix + y) % 2 === 0;
      const sideMats = [wall, wall, mats.roof, wall, facade ? mats.glass : wall, wall];
      const block = new THREE.Mesh(blockGeo, sideMats);
      block.position.set((ix - (cols - 1) / 2) * .98, .38 + y * .75, (iz - (depth - 1) / 2) * .98);
      block.castShadow = true; block.receiveShadow = true;
      block.userData.building = b; block.userData.isBlock = true; block.userData.detached = false;
      group.add(block); b.pieces.push(block); blocks.push(block); picks.push(block);
    }
    // Flat parapet and roof units are destructible too.
    for (let ix = 0; ix < cols; ix++) {
      const roof = new THREE.Mesh(blockGeo, [mats.roof, mats.roof, mats.roof, wall, mats.roof, mats.roof]);
      roof.scale.set(1.02, .22, depth + .04);
      roof.position.set((ix - (cols - 1) / 2) * .98, floors * .75 + .34, 0);
      roof.castShadow = true; roof.userData.building = b; roof.userData.isBlock = true; roof.userData.detached = false;
      group.add(roof); b.pieces.push(roof); blocks.push(roof); picks.push(roof);
    }
    b.original = b.pieces.length; totalPieces += b.original;
    // Small entrance awning.
    addBox(group, boxGeo, mats.wood, [0, .5, depth * .49 + .08], [1.0, .12, .28]);
    return b;
  }
  function createCar(x, z, colorMat, angle = 0) {
    const g = new THREE.Group(); g.position.set(x, .15, z); g.rotation.y = angle; world.add(g);
    addBox(g, boxGeo, colorMat, [0, .55, 0], [2.15, .58, 1.0]);
    addBox(g, boxGeo, colorMat, [-.1, .97, 0], [1.1, .48, .82]);
    addBox(g, boxGeo, mats.carGlass, [-.1, 1.0, .421], [.88, .31, .035]);
    addBox(g, boxGeo, mats.carGlass, [-.1, 1.0, -.421], [.88, .31, .035]);
    for (const wx of [-.68, .68]) for (const wz of [-.53, .53]) {
      const wheel = new THREE.Mesh(wheelGeo, mats.tire); wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, .36, wz); g.add(wheel);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  function createTree(x, z, scale = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(scale); world.add(g);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.16, .22, 1.5, 7), mats.trunk); trunk.position.y = .75; trunk.castShadow = true; g.add(trunk);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(.95, 1), Math.random() > .5 ? mats.leaves : mats.leaves2); crown.position.y = 1.85; crown.scale.set(1, 1.12, 1); crown.castShadow = true; g.add(crown);
  }
  function createPerson(x, z, color) {
    const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(.16, .68, 4, 8), material(color)); body.position.y = .65; body.castShadow = true; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), material('#d7a17a')); head.position.y = 1.2; g.add(head);
  }
  function createWorld() {
    for (const piece of debris) scene.remove(piece);
    for (const fx of effects) {
      if (fx.mesh) { scene.remove(fx.mesh); fx.mesh.geometry.dispose(); fx.mesh.material.dispose(); }
      if (fx.light) scene.remove(fx.light);
    }
    for (const m of meteors) { scene.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.material.dispose(); }
    if (selectedBox) { scene.remove(selectedBox); selectedBox.geometry.dispose(); }
    selectedBox = null;
    world.clear(); blocks.length = 0; buildings.length = 0; picks.length = 0; debris.length = 0; effects.length = 0; meteors.length = 0; totalPieces = 0; destroyedPieces = 0; selected = null;
    meshFloor();
    // A full-width road and sidewalks make the depth axis obvious from the orbit camera.
    addBox(world, boxGeo, mats.asphalt, [0, .015, 0], [50, .05, 8]);
    addBox(world, boxGeo, mats.curb, [0, .06, 4.2], [50, .12, .28]);
    addBox(world, boxGeo, mats.curb, [0, .06, -4.2], [50, .12, .28]);
    for (let x = -23; x < 24; x += 4) addBox(world, boxGeo, mats.line, [x, .052, 0], [2.0, .018, .12]);
    // Background blocks and distant skyline.
    for (let i = 0; i < 14; i++) {
      const x = -25 + i * 3.8, h = 5 + (i * 7 % 9);
      const m = material(['#8798a1', '#748b94', '#a1a8a3', '#77808a'][i % 4]);
      const tower = addBox(world, boxGeo, m, [x, h / 2, -18], [3.1, h, 2.2]); tower.castShadow = true;
      for (let wy = 1; wy < h - .5; wy += 1.4) for (let wx = -1; wx <= 1; wx++) addBox(world, boxGeo, mats.glassDark, [x + wx * .76, wy, -16.87], [.38, .52, .035]);
    }
    // Destructible buildings arranged on both sides of the boulevard.
    createBuilding('Кирпичный дом', -11, -8, 4, 4, 2, mats.brick);
    createBuilding('Жилой дом', -4, -9, 3, 5, 2, mats.plaster);
    createBuilding('Магазин', 4, -8.4, 4, 3, 2, mats.concrete);
    createBuilding('Деревянный дом', 11, -8.2, 4, 4, 2, mats.wood);
    createBuilding('Дом у дороги', -8, 8, 4, 3, 2, mats.brick2);
    createBuilding('Мастерская', 1, 8, 3, 4, 2, mats.concrete);
    createBuilding('Кафе', 9, 8, 4, 3, 2, mats.plaster);
    for (const x of [-17, -14, -1, 7, 14, 17]) createTree(x, x % 2 ? 5.3 : -5.4, .8 + (Math.abs(x) % 3) * .12);
    createCar(-3, -1.65, mats.carRed, 0);
    createCar(6, 1.65, mats.carBlue, Math.PI);
    createPerson(-12.8, -4.8, '#e7a34f'); createPerson(3.6, 5.2, '#5367a8'); createPerson(13.1, 4.9, '#bd5142');
    const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 16), new THREE.MeshBasicMaterial({ color: '#ffe28a' })); sunBall.position.set(-17, 18, -28); world.add(sunBall);
    updateStats();
  }
  function meshFloor() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), mats.grass); floor.rotation.x = -Math.PI / 2; floor.position.y = -.08; floor.receiveShadow = true; world.add(floor);
    const grid = new THREE.GridHelper(100, 50, '#61724a', '#728153'); grid.position.y = -.045; grid.material.transparent = true; grid.material.opacity = .24; world.add(grid);
  }
  function updateStats() {
    const percent = totalPieces ? Math.round(destroyedPieces / totalPieces * 100) : 0;
    const count = debris.length;
    $('#w3dStats').textContent = `Снос: ${percent}% · Обломки: ${count}`;
  }
  function setTool(next) {
    tool = next;
    document.querySelectorAll('[data-w3d-tool]').forEach(b => b.classList.toggle('active', b.dataset.w3dTool === next));
  }
  function updateCamera() {
    // Fixed near-horizontal orthographic camera: 3D geometry remains volumetric,
    // while the playfield reads as a side-on 2.5D city scene.
    camera.position.set(target.x, target.y + 8, 50);
    camera.lookAt(target.x, target.y, 0);
  }
  function resize() {
    if (!renderer) return;
    const r = layer.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.left = -viewHeight * r.width / r.height / 2;
    camera.right = viewHeight * r.width / r.height / 2;
    camera.top = viewHeight / 2; camera.bottom = -viewHeight / 2;
    camera.updateProjectionMatrix();
  }
  function selectBuilding(building) {
    selected = building;
    if (selectedBox) { scene.remove(selectedBox); selectedBox.geometry.dispose(); selectedBox = null; }
    if (building && building.pieces.some(p => !p.userData.detached)) {
      selectedBox = new THREE.BoxHelper(building.group, '#ffd34e'); scene.add(selectedBox);
    }
  }
  function detach(piece, origin, power = 1) {
    if (!piece || piece.userData.detached) return;
    const worldPos = new THREE.Vector3(); piece.getWorldPosition(worldPos);
    scene.attach(piece); piece.userData.detached = true;
    const dir = worldPos.clone().sub(origin);
    if (dir.lengthSq() < .01) dir.set(Math.random() - .5, .7, Math.random() - .5);
    dir.normalize(); dir.y = Math.max(.3, dir.y + .5); dir.normalize();
    piece.userData.velocity = dir.multiplyScalar(power * (.7 + Math.random() * 1.2));
    piece.userData.spin = new THREE.Vector3(Math.random() * 5, Math.random() * 5, Math.random() * 5);
    debris.push(piece); destroyedPieces++; updateStats();
  }
  function blastAt(position, radius = 5.3, power = 8) {
    const ring = new THREE.Mesh(new THREE.SphereGeometry(.45, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd65a', transparent: true, opacity: .8, wireframe: true }));
    ring.position.copy(position); scene.add(ring); effects.push({ mesh: ring, life: .65, max: .65 });
    const light = new THREE.PointLight('#ff922e', 35, 12); light.position.copy(position); scene.add(light); effects.push({ light, life: .28, max: .28 });
    const center = new THREE.Vector3(position.x, position.y, position.z);
    for (const block of [...picks]) {
      if (block.userData.detached) continue;
      const wp = new THREE.Vector3(); block.getWorldPosition(wp);
      const d = wp.distanceTo(center);
      if (d < radius) detach(block, center, power * (1 - d / radius) + 1.5);
    }
    if (selected && selected.pieces.every(p => p.userData.detached)) selectBuilding(null);
  }
  function strikeAt(hit) {
    const obj = hit.object;
    const p = hit.point.clone();
    if (!obj.userData.building) return;
    if (tool === 'select') { selectBuilding(obj.userData.building); return; }
    if (tool === 'hammer') {
      detach(obj, p.clone().add(new THREE.Vector3(0, 1.2, 0)), 5.5);
      for (const block of [...picks]) {
        if (!block.userData.detached && block.userData.building === obj.userData.building) {
          const wp = new THREE.Vector3(); block.getWorldPosition(wp);
          if (wp.distanceTo(p) < 1.6) detach(block, p, 3.2);
        }
      }
      selectBuilding(obj.userData.building);
    } else if (tool === 'blast') {
      selectBuilding(obj.userData.building); blastAt(p.add(new THREE.Vector3(0, .2, 0)), 5.4, 9);
    } else if (tool === 'meteor') {
      const meteor = new THREE.Mesh(new THREE.IcosahedronGeometry(.75, 1), new THREE.MeshStandardMaterial({ color: '#ff6c2f', emissive: '#d73913', emissiveIntensity: 1.8 }));
      meteor.position.set(p.x, 20, p.z); scene.add(meteor); meteors.push({ mesh: meteor, x: p.x, z: p.z, speed: 0 });
    }
  }
  function hitTest(e) {
    const r = canvas.getBoundingClientRect(); pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1; pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(picks.filter(o => !o.userData.detached), false)[0];
    if (tool === 'meteor') {
      const point = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, point)) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.75, 1), new THREE.MeshStandardMaterial({ color: '#ff6c2f', emissive: '#d73913', emissiveIntensity: 1.8 }));
        m.position.set(point.x, 20, point.z); scene.add(m); meteors.push({ mesh: m, x: point.x, z: point.z, speed: 0 });
      }
      return;
    }
    if (hit) strikeAt(hit);
    else if (tool === 'select') selectBuilding(null);
  }
  function onPointerDown(e) {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    canvas.userDataDrag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false, button: e.button };
  }
  function onPointerMove(e) {
    const d = canvas.userDataDrag; if (!d) return;
    const dx = e.clientX - d.lastX, dy = e.clientY - d.lastY;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) d.moved = true;
    if (d.moved) {
      const rect = canvas.getBoundingClientRect();
      const unitsPerPixel = viewHeight / Math.max(1, rect.height);
      target.x = THREE.MathUtils.clamp(target.x - dx * unitsPerPixel, -25, 25);
      target.y = THREE.MathUtils.clamp(target.y + dy * unitsPerPixel, 2, 15);
      updateCamera();
    }
    d.lastX = e.clientX; d.lastY = e.clientY;
  }
  function onPointerUp(e) {
    const d = canvas.userDataDrag; if (!d) return;
    if (!d.moved && d.button === 0) hitTest(e);
    canvas.userDataDrag = null;
  }
  function update(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const p = debris[i], v = p.userData.velocity;
      v.y -= 12 * dt; p.position.addScaledVector(v, dt); p.rotation.x += p.userData.spin.x * dt; p.rotation.y += p.userData.spin.y * dt; p.rotation.z += p.userData.spin.z * dt;
      if (p.position.y < .42) { p.position.y = .42; v.y *= -.22; v.x *= .83; v.z *= .83; p.userData.spin.multiplyScalar(.82); if (Math.abs(v.y) < .6) v.y = 0; }
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const fx = effects[i]; fx.life -= dt;
      if (fx.mesh) { const k = 1 - fx.life / fx.max; fx.mesh.scale.setScalar(1 + k * 7); fx.mesh.material.opacity = Math.max(0, 1 - k); }
      if (fx.light) fx.light.intensity = Math.max(0, 35 * fx.life / fx.max);
      if (fx.life <= 0) { if (fx.mesh) { scene.remove(fx.mesh); fx.mesh.geometry.dispose(); fx.mesh.material.dispose(); } if (fx.light) scene.remove(fx.light); effects.splice(i, 1); }
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i]; m.speed += 24 * dt; m.mesh.position.y -= m.speed * dt; m.mesh.rotation.x += dt * 3; m.mesh.rotation.z += dt * 2;
      if (m.mesh.position.y <= .5) { const p = new THREE.Vector3(m.x, .4, m.z); scene.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.material.dispose(); meteors.splice(i, 1); blastAt(p, 8, 14); }
    }
    if (selectedBox) { selectedBox.update(); if (!selected || selected.pieces.every(p => p.userData.detached)) selectBuilding(null); }
    updateStats();
  }
  function loop(now) {
    if (!running) return;
    const dt = Math.min((now - (lastTime || now)) / 1000, .035); lastTime = now;
    update(dt); updateCamera(); renderer.render(scene, camera); frame = requestAnimationFrame(loop);
  }
  function launch() {
    try {
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
        createWorld(); resize();
        canvas.addEventListener('pointerdown', onPointerDown); canvas.addEventListener('pointermove', onPointerMove); canvas.addEventListener('pointerup', onPointerUp);
        canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { e.preventDefault(); viewHeight = THREE.MathUtils.clamp(viewHeight + e.deltaY * .018, 13, 34); resize(); updateCamera(); }, { passive: false });
      }
      if (menu) menu.hidden = true;
      layer.hidden = false; running = true; lastTime = 0; resize(); updateCamera(); frame = requestAnimationFrame(loop); canvas.focus();
    } catch (error) {
      console.error('Wreckbox 3D beta failed to start', error);
      alert('Не удалось запустить 2.5D-режим. Проверь аппаратное ускорение в браузере.');
    }
  }
  function exit() { running = false; cancelAnimationFrame(frame); layer.hidden = true; if (menu) menu.hidden = false; }
  window.addEventListener('resize', resize);
  document.addEventListener('click', event => {
    const play = event.target.closest('#mPlay');
    if (play && toggle.checked) { event.preventDefault(); event.stopImmediatePropagation(); launch(); }
  }, true);
  $('#w3dBack').addEventListener('click', exit);
  $('#w3dReset').addEventListener('click', () => { createWorld(); selectBuilding(null); updateStats(); });
  document.querySelectorAll('[data-w3d-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.w3dTool)));
  window.addEventListener('keydown', e => {
    if (!running) return;
    if (e.code === 'Escape') { e.preventDefault(); exit(); }
    if (e.code === 'KeyR') createWorld();
    if (e.code === 'Digit1') setTool('select');
    if (e.code === 'Digit2') setTool('hammer');
    if (e.code === 'Digit3') setTool('blast');
    if (e.code === 'Digit4') setTool('meteor');
  });
  setTool('select');
})();