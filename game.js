import * as THREE from 'three';

(() => {
  const $ = (selector) => document.querySelector(selector);
  const home = $('#home-screen');
  const fight = $('#fight-screen');
  const canvas = $('#game');
  const roundFlash = $('#round-flash');
  const hitMessage = $('#hit-message');
  const modeButtons = [...document.querySelectorAll('.mode-card')];
  let mode = 'boxing';
  let active = false;
  let ended = false;
  let frameId = 0;
  let previousTime = 0;
  let elapsed = 0;
  let timeLeft = 90;
  let player;
  let rival;
  const keys = Object.create(null);
  const touch = Object.create(null);
  const impactFX = [];

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090b12');
  scene.fog = new THREE.Fog('#090b12', 14, 31);
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 60);
  // Low side-on 2.5D camera: both ring axes remain playable, but the bout reads like a side view.
  camera.position.set(0, 3.65, 12.2);
  camera.lookAt(0, 1.18, 0);
  let renderer;
  let webglError = '';
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
  } catch (error) {
    console.error('WebGL не запустился:', error);
    webglError = 'Для 3D-боя включи аппаратное ускорение в браузере.';
  }

  const mat = (color, roughness = 0.78, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = {
    floor: mat('#20242e'), matBlack: mat('#11141c'), steel: mat('#717783', .42, .72), cage: new THREE.LineBasicMaterial({ color: '#79808a', transparent: true, opacity: .26 }),
    ropeRed: mat('#bb3430', .55), ropeWhite: mat('#d6d1c7', .6), skin: mat('#be8065'), skinLight: mat('#d99a76'), skinRival: mat('#986d5b'), skinRivalLight: mat('#bd8970'), hair: mat('#211b22'), hairRival: mat('#3a2928'), shorts: mat('#db3c32', .46), shortsRival: mat('#292e3c', .55), gold: mat('#e1b953', .45), glove: mat('#ed483b', .36), gloveRival: mat('#d7d4ce', .4), gloveDark: mat('#8d211f', .45), white: mat('#f0eee8', .42), eyes: mat('#292323'), floorMark: mat('#73322e', .6), bannerRed: mat('#b9342f'), bannerDark: mat('#181b23'),
  };
  scene.add(new THREE.HemisphereLight('#b9c5dd', '#17131b', 2.0));
  const keyLight = new THREE.DirectionalLight('#ffe4c1', 3.1); keyLight.position.set(-4, 9, 6); scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight('#ff5143', 2.0); rimLight.position.set(6, 6, -4); scene.add(rimLight);
  const coolLight = new THREE.PointLight('#718aff', 10, 20); coolLight.position.set(-6, 4, -1); scene.add(coolLight);
  const topLight = new THREE.PointLight('#fff0d8', 13, 18); topLight.position.set(0, 7, 0); scene.add(topLight);

  function mesh(geometry, material, parent, position, scale) {
    const object = new THREE.Mesh(geometry, material);
    if (position) object.position.set(...position);
    if (scale) object.scale.set(...scale);
    parent.add(object);
    return object;
  }
  function makeLine(points, material, parent = scene, closed = false) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    const line = new THREE.Line(geometry, material);
    if (closed) line.geometry.setFromPoints([...points, points[0]].map(p => new THREE.Vector3(...p)));
    parent.add(line);
    return line;
  }
  function canvasLabel(title, subtitle, background) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = background; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#f7f3ec'; g.font = '900 45px Arial'; g.fillText(title, 24, 60);
    g.fillStyle = '#f5b454'; g.font = '700 18px Arial'; g.fillText(subtitle, 26, 96);
    const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
  }
  function buildArena() {
    mesh(new THREE.PlaneGeometry(100, 100), mats.matBlack, scene, [0, -.23, 0]).rotation.x = -Math.PI / 2;
    mesh(new THREE.CylinderGeometry(5.1, 5.1, .28, 8), mats.matBlack, scene, [0, -.03, 0]);
    mesh(new THREE.CircleGeometry(5, 8), mats.floor, scene, [0, .115, 0]).rotation.x = -Math.PI / 2;
    // Octagon outline and floor markings.
    const corners = Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI / 8 + i * Math.PI / 4;
      return [4.72 * Math.cos(a), .14, 3.55 * Math.sin(a)];
    });
    makeLine(corners, new THREE.LineBasicMaterial({ color: '#a3413b', transparent: true, opacity: .65 }), scene, true);
    const centerMark = mesh(new THREE.CircleGeometry(1.5, 48), mats.floorMark, scene, [0, .125, 0]);
    centerMark.rotation.x = -Math.PI / 2; centerMark.material = new THREE.MeshBasicMaterial({ color: '#542d32', transparent: true, opacity: .48, side: THREE.DoubleSide });
    makeLine(Array.from({ length: 48 }, (_, i) => [1.54 * Math.cos(i * Math.PI / 24), .14, 1.16 * Math.sin(i * Math.PI / 24)]), new THREE.LineBasicMaterial({ color: '#a9443d', transparent: true, opacity: .42 }), scene, true);
    // Eight steel posts with three padded rails around the cage.
    corners.forEach(([x, , z], index) => {
      mesh(new THREE.CylinderGeometry(.075, .1, 3.05, 8), mats.steel, scene, [x, 1.58, z]);
      const next = corners[(index + 1) % corners.length];
      for (const y of [.72, 1.28, 1.84]) {
        const lineMaterial = (index === 0 || index === 1) && y === 1.28 ? mats.ropeRed : mats.ropeWhite;
        const bar = mesh(new THREE.CylinderGeometry(.026, .026, Math.hypot(next[0] - x, next[2] - z), 7), lineMaterial, scene, [(x + next[0]) / 2, y, (z + next[2]) / 2]);
        bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(next[0] - x, 0, next[2] - z).normalize());
      }
      // Fine wire lines, kept translucent so they don't hide either fighter.
      for (let t = .12; t < .96; t += .12) {
        const px = THREE.MathUtils.lerp(x, next[0], t), pz = THREE.MathUtils.lerp(z, next[2], t);
        makeLine([[px, .18, pz], [px, 3.0, pz]], mats.cage);
      }
    });
    for (const z of [-4.05, 4.05]) {
      const boardMat = canvasLabel('КЛЕТКА', 'АРЕНА · БОЙ НАЧИНАЕТСЯ', z < 0 ? '#9b2e2b' : '#232631');
      const board = mesh(new THREE.PlaneGeometry(2.55, .67), boardMat, scene, [0, 2.25, z]);
      if (z > 0) board.rotation.y = Math.PI;
    }
    // Crowd: a single instanced mesh keeps the arena lively without a heavy draw call cost.
    const crowdGeo = new THREE.SphereGeometry(.075, 7, 5);
    const crowdMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, vertexColors: true });
    const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, 260);
    const dummy = new THREE.Object3D(); const color = new THREE.Color();
    for (let i = 0; i < 260; i++) {
      const row = Math.floor(i / 52), col = i % 52;
      const x = -8.8 + col * .345 + (row % 2) * .12;
      const z = -4.8 - row * .22;
      dummy.position.set(x, 1.9 + (i % 3) * .28, z); dummy.scale.setScalar(.7 + (i % 4) * .12); dummy.updateMatrix(); crowd.setMatrixAt(i, dummy.matrix);
      color.set(['#555662', '#51454b', '#67616a', '#3c414b', '#694340'][i % 5]); crowd.setColorAt(i, color);
    }
    scene.add(crowd);
    // Lightbox rig above the fence.
    for (const x of [-5.5, -2.8, 0, 2.8, 5.5]) {
      const lamp = mesh(new THREE.BoxGeometry(.72, .12, .24), mats.white, scene, [x, 5.6, -2.7]);
      const light = new THREE.PointLight(x === 0 ? '#fff0db' : '#e1e5ff', x === 0 ? 7 : 4, 9);
      light.position.set(x, 5.1, -1.4); scene.add(light);
      const glow = new THREE.MeshBasicMaterial({ color: '#fff3db', transparent: true, opacity: .2 });
      mesh(new THREE.ConeGeometry(1.15, 4.8, 20, 1, true), glow, scene, [x, 3.15, -.7]).rotation.x = Math.PI;
      lamp.material = new THREE.MeshBasicMaterial({ color: '#fff4e2' });
    }
  }

  function makeFighter(team) {
    const isPlayer = team === 'player';
    const root = new THREE.Group(); scene.add(root);
    const skin = isPlayer ? mats.skinLight : mats.skinRivalLight;
    const skinShade = isPlayer ? mats.skin : mats.skinRival;
    const shorts = isPlayer ? mats.shorts : mats.shortsRival;
    const glove = isPlayer ? mats.glove : mats.gloveRival;
    const hair = isPlayer ? mats.hair : mats.hairRival;
    const body = new THREE.Group(); root.add(body);
    mesh(new THREE.SphereGeometry(1, 18, 14), skin, body, [0, 1.39, 0], [.38, .58, .28]);
    mesh(new THREE.SphereGeometry(1, 14, 10), skin, body, [0, 1.72, -.005], [.36, .28, .27]);
    mesh(new THREE.CylinderGeometry(.105, .13, .2, 10), skinShade, body, [0, 1.92, 0]);
    mesh(new THREE.SphereGeometry(.25, 18, 14), skin, body, [0, 2.16, .015], [1, 1.07, .88]);
    mesh(new THREE.SphereGeometry(.254, 16, 10, 0, Math.PI * 2, 0, Math.PI * .58), hair, body, [0, 2.23, .015], [1, .9, .92]);
    // Face is turned toward local +Z; facial features stay readable from the camera.
    mesh(new THREE.SphereGeometry(.025, 8, 6), mats.eyes, body, [-.085, 2.19, .224]);
    mesh(new THREE.SphereGeometry(.025, 8, 6), mats.eyes, body, [.085, 2.19, .224]);
    mesh(new THREE.BoxGeometry(.1, .018, .018), mats.eyes, body, [0, 2.07, .235]);
    mesh(new THREE.BoxGeometry(.035, .05, .03), skinShade, body, [-.25, 2.15, .015]);
    mesh(new THREE.BoxGeometry(.035, .05, .03), skinShade, body, [.25, 2.15, .015]);
    mesh(new THREE.BoxGeometry(.72, .36, .45), shorts, body, [0, .88, 0]);
    mesh(new THREE.BoxGeometry(.74, .055, .47), mats.gold, body, [0, 1.08, 0]);
    // Tiny corner patch on shorts.
    mesh(new THREE.BoxGeometry(.13, .1, .025), isPlayer ? mats.white : mats.glove, body, [.22, .87, .235]);
    const legs = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(side * .19, .77, 0); body.add(leg); legs.push(leg);
      mesh(new THREE.CapsuleGeometry(.13, .45, 4, 9), skinShade, leg, [0, -.34, 0]);
      mesh(new THREE.BoxGeometry(.28, .13, .43), mats.matBlack, leg, [0, -.66, .1]);
      mesh(new THREE.BoxGeometry(.2, .045, .08), isPlayer ? mats.gloveDark : mats.steel, leg, [0, -.69, .28]);
    }
    const arms = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(side * .36, 1.67, .015); body.add(arm);
      mesh(new THREE.CapsuleGeometry(.12, .3, 4, 9), skin, arm, [0, -.18, .015]);
      mesh(new THREE.SphereGeometry(.125, 12, 10), skinShade, arm, [0, -.38, .08]);
      mesh(new THREE.CapsuleGeometry(.115, .3, 4, 9), skin, arm, [0, -.52, .11]);
      mesh(new THREE.CylinderGeometry(.125, .135, .11, 12), mats.white, arm, [0, -.69, .15]);
      const fist = mesh(new THREE.SphereGeometry(.18, 14, 12), glove, arm, [0, -.82, .17], [1, .88, 1.08]);
      mesh(new THREE.BoxGeometry(.18, .035, .025), isPlayer ? mats.gloveDark : mats.white, arm, [0, -.83, .33]);
      arms.push({ group: arm, fist });
    }
    const startX = isPlayer ? -1.55 : 1.55;
    const startZ = isPlayer ? .35 : -.35;
    root.position.set(startX, 0, startZ);
    return { team, root, body, arms, legs, hp: 100, cooldown: [0, 0], actions: [null, null], block: false, hit: 0, idle: Math.random() * 4, aiWait: 1.1, x: startX, z: startZ };
  }

  function resize() {
    if (!renderer) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  buildArena();

  modeButtons.forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    modeButtons.forEach(item => { const selected = item === button; item.classList.toggle('active', selected); item.setAttribute('aria-pressed', selected); });
  }));
  $('#start-button').addEventListener('click', startFight);
  $('#back-button').addEventListener('click', goHome);
  $('#menu-button').addEventListener('click', goHome);
  $('#rematch-button').addEventListener('click', startFight);

  document.addEventListener('keydown', event => {
    const code = event.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) event.preventDefault();
    keys[code] = true;
    if (code === 'Enter' && !active && !home.classList.contains('hidden')) startFight();
    if (!active || event.repeat) return;
    if (code === 'KeyQ') attack(player, 0);
    if (code === 'KeyW') attack(player, 1);
    if (code === 'KeyE' && mode === 'mma') kick(player);
  });
  document.addEventListener('keyup', event => { keys[event.code] = false; });
  window.addEventListener('blur', () => { for (const code of Object.keys(keys)) keys[code] = false; for (const action of Object.keys(touch)) touch[action] = false; });
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (!active) return;
    event.preventDefault();
    if (event.button === 0) attack(player, 0);
    else if (event.button === 2) attack(player, 1);
    canvas.focus?.();
  });
  canvas.tabIndex = 0;
  document.querySelectorAll('.mobile-controls button').forEach(button => {
    const action = button.dataset.action;
    const down = event => {
      event.preventDefault(); touch[action] = true;
      if (action === 'leftPunch') attack(player, 0);
      if (action === 'rightPunch') attack(player, 1);
      if (action === 'kick') kick(player);
    };
    const up = event => { event.preventDefault(); touch[action] = false; };
    button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up); button.addEventListener('pointerleave', up);
  });

  function startFight() {
    if (!renderer) { alert(webglError || 'Не удалось запустить 3D-графику.'); return; }
    cancelAnimationFrame(frameId);
    if (player) { scene.remove(player.root); scene.remove(rival.root); }
    player = makeFighter('player'); rival = makeFighter('rival');
    home.classList.add('hidden'); fight.classList.remove('hidden');
    $('#result-overlay').classList.add('hidden');
    $('#mode-in-fight').textContent = mode === 'boxing' ? 'БОКС · 3D' : 'MMA · 3D';
    $('#round-label').textContent = 'РАУНД 1';
    $('#mobile-controls .control-kick').classList.toggle('hidden', mode !== 'mma');
    document.querySelector('.kick-hint').classList.toggle('hidden', mode !== 'mma');
    elapsed = 0; timeLeft = 90; active = true; ended = false; previousTime = 0;
    updateHud(); resize(); showFlash('БОЙ!'); frameId = requestAnimationFrame(loop);
  }
  function goHome() {
    active = false; ended = false; cancelAnimationFrame(frameId); fight.classList.add('hidden'); home.classList.remove('hidden');
  }
  function showFlash(text) { roundFlash.textContent = text; roundFlash.classList.remove('show'); void roundFlash.offsetWidth; roundFlash.classList.add('show'); }
  function popHit(text) { hitMessage.textContent = text; hitMessage.classList.remove('show'); void hitMessage.offsetWidth; hitMessage.classList.add('show'); }

  function attack(fighter, side) {
    if (!active || !fighter || fighter.block || fighter.cooldown[side] > 0 || fighter.hp <= 0) return;
    fighter.actions[side] = { time: 0, duration: side === 0 ? .39 : .52, type: side === 0 ? 'jab' : 'cross', hitDone: false };
    fighter.cooldown[side] = side === 0 ? .43 : .62;
  }
  function kick(fighter) {
    if (!active || mode !== 'mma' || fighter.cooldown[0] > 0 || fighter.block) return;
    fighter.actions[0] = { time: 0, duration: .67, type: 'kick', hitDone: false };
    fighter.cooldown[0] = .84;
  }
  function updateFighter(fighter, dt) {
    fighter.idle += dt;
    fighter.cooldown[0] = Math.max(0, fighter.cooldown[0] - dt); fighter.cooldown[1] = Math.max(0, fighter.cooldown[1] - dt);
    fighter.hit = Math.max(0, fighter.hit - dt);
    if (fighter === rival) fighter.block = fighter.hp < 35 && Math.random() < dt * .7;
    fighter.body.position.y = Math.sin(fighter.idle * 4.2) * .025 + (fighter.hit > 0 ? .05 : 0);
    fighter.root.position.set(fighter.x, 0, fighter.z);
    const opponent = fighter === player ? rival : player;
    fighter.root.rotation.y = Math.atan2(opponent.x - fighter.x, opponent.z - fighter.z);
    fighter.arms.forEach(({ group }, side) => {
      const action = fighter.actions[side];
      if (action) {
        action.time += dt;
        const p = Math.min(1, action.time / action.duration);
        const reach = Math.sin(Math.PI * p);
        if (action.type === 'kick') {
          fighter.legs[1].rotation.x = -reach * 1.22;
          fighter.legs[1].rotation.z = -.16;
        } else {
          group.rotation.x = -.35 - reach * (action.type === 'jab' ? .82 : 1.08);
          group.rotation.z = (side === 0 ? -.10 : .10) + (side === 0 ? -.16 : .16) * reach;
        }
        if (!action.hitDone && p > .42 && p < .68) { action.hitDone = true; tryHit(fighter, action); }
        if (p >= 1) { fighter.actions[side] = null; group.rotation.set(0, 0, 0); fighter.legs[1].rotation.set(0, 0, 0); }
      } else {
        group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, -.35, dt * 8);
        group.rotation.z = THREE.MathUtils.lerp(group.rotation.z, side === 0 ? -.1 : .1, dt * 8);
      }
    });
    if (fighter === player) fighter.block = !!(keys.Space || keys.ShiftLeft || keys.ShiftRight || touch.block);
    if (fighter.block) fighter.arms.forEach(({ group }, i) => { if (!fighter.actions[i]) { group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, -1.12, dt * 8); group.rotation.z = THREE.MathUtils.lerp(group.rotation.z, i === 0 ? -.34 : .34, dt * 8); } });
  }
  function tryHit(attacker, action) {
    const defender = attacker === player ? rival : player;
    const distance = Math.hypot(attacker.x - defender.x, attacker.z - defender.z);
    const range = action.type === 'kick' ? 2.75 : 2.28;
    if (distance > range) return;
    const damage = action.type === 'kick' ? 20 : action.type === 'jab' ? 11 : 16;
    const landed = defender.block ? damage * .18 : damage * (.88 + Math.random() * .24);
    defender.hp = Math.max(0, defender.hp - landed); defender.hit = .22;
    spawnImpact((attacker.x + defender.x) / 2, action.type === 'kick' ? 1.0 : 1.58, (attacker.z + defender.z) / 2);
    if (attacker === player) popHit(defender.block ? 'БЛОК!' : action.type === 'kick' ? 'ЛОУ-КИК!' : action.type === 'jab' ? 'ЛЕВЫЙ!' : 'ПРАВЫЙ!');
    updateHud();
    if (defender.hp <= 0) finish(attacker === player ? 'win' : 'lose', 'НОКАУТ');
  }
  function keepInsideRing(fighter) {
    // Ellipse fits inside the octagon, leaving a small safety margin from the cage.
    const rx = 3.55, rz = 2.48;
    const radius = Math.hypot(fighter.x / rx, fighter.z / rz);
    if (radius > 1) { fighter.x /= radius; fighter.z /= radius; }
  }
  function updateHud() {
    if (!player || !rival) return;
    $('#player-health').style.width = `${player.hp}%`; $('#enemy-health').style.width = `${rival.hp}%`;
    $('#player-health-text').textContent = Math.ceil(player.hp); $('#enemy-health-text').textContent = Math.ceil(rival.hp);
  }
  function finish(result, reason) {
    if (ended) return; ended = true; active = false;
    $('#result-title').textContent = result === 'win' ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ';
    $('#result-title').style.color = result === 'win' ? '#c5f36a' : '#f34c3c';
    $('#result-copy').textContent = reason === 'НОКАУТ' ? (result === 'win' ? 'Красиво. Этот октагон теперь твой.' : 'Тяжёлый бой. Реванш ждёт.') : (result === 'win' ? 'Ты забираешь раунд по очкам.' : 'Соперник оказался точнее по очкам.');
    $('#result-overlay').classList.remove('hidden');
  }
  function spawnImpact(x, y, z) {
    const group = new THREE.Group(); group.position.set(x, y, z); scene.add(group);
    const material = new THREE.MeshBasicMaterial({ color: '#ffb04d' });
    for (let i = 0; i < 8; i++) {
      const bit = mesh(new THREE.SphereGeometry(.045 + Math.random() * .04, 6, 5), material, group, [0, 0, 0]);
      const a = Math.random() * Math.PI * 2, speed = .8 + Math.random() * 2.1;
      bit.userData.velocity = new THREE.Vector3(Math.cos(a) * speed, Math.sin(a) * speed, (Math.random() - .5) * 1.4);
    }
    impactFX.push({ group, life: .36 });
  }
  function updateEffects(dt) {
    for (let i = impactFX.length - 1; i >= 0; i--) {
      const fx = impactFX[i]; fx.life -= dt;
      fx.group.children.forEach(bit => { bit.position.addScaledVector(bit.userData.velocity, dt); bit.userData.velocity.y -= 5 * dt; });
      if (fx.life <= 0) { scene.remove(fx.group); fx.group.children.forEach(bit => { bit.geometry.dispose(); }); impactFX.splice(i, 1); }
    }
  }
  function update(dt) {
    elapsed += dt; timeLeft -= dt;
    const speed = 2.75;
    const moveX = Number(!!(keys.ArrowRight || keys.KeyD || touch.right)) - Number(!!(keys.ArrowLeft || keys.KeyA || touch.left));
    const moveZ = Number(!!(keys.ArrowDown || keys.KeyS || touch.down)) - Number(!!(keys.ArrowUp || keys.KeyW || touch.up));
    const moveLength = Math.hypot(moveX, moveZ);
    if (!player.block && moveLength > 0) {
      // Normalize the direction so diagonal movement is not faster than straight movement.
      player.x += (moveX / moveLength) * speed * dt;
      player.z += (moveZ / moveLength) * speed * dt;
      keepInsideRing(player);
    }
    const dx = player.x - rival.x, dz = player.z - rival.z;
    const distance = Math.hypot(dx, dz);
    rival.aiWait -= dt;
    if (distance > 1.82) { rival.x += dx / distance * 1.25 * dt; rival.z += dz / distance * 1.25 * dt; keepInsideRing(rival); }
    else if (distance < 1.22 && distance > .001) { rival.x -= dx / distance * .58 * dt; rival.z -= dz / distance * .58 * dt; keepInsideRing(rival); }
    if (rival.aiWait <= 0 && distance < 2.9) {
      if (mode === 'mma' && Math.random() < .24) kick(rival);
      else attack(rival, Math.random() < .5 ? 0 : 1);
      rival.aiWait = .65 + Math.random() * .68;
    } else if (rival.aiWait <= 0) rival.aiWait = .22;
    updateFighter(player, dt); updateFighter(rival, dt); updateEffects(dt);
    timeLeft = Math.max(0, timeLeft);
    $('#timer').textContent = `${String(Math.floor(timeLeft / 60)).padStart(2, '0')}:${String(Math.floor(timeLeft % 60)).padStart(2, '0')}`;
    if (timeLeft <= 0 && !ended) finish(player.hp >= rival.hp ? 'win' : 'lose', 'ВРЕМЯ ВЫШЛО');
  }
  function loop(now) {
    if (fight.classList.contains('hidden')) return;
    if (!previousTime) previousTime = now;
    const dt = Math.min((now - previousTime) / 1000, .04); previousTime = now;
    if (active) update(dt);
    if (renderer) renderer.render(scene, camera);
    frameId = requestAnimationFrame(loop);
  }

  if (webglError) {
    const message = document.createElement('div'); message.className = 'webgl-warning'; message.textContent = webglError; canvas.parentElement.append(message);
  }
})();