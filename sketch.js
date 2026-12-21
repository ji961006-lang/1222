let LIMIT = 950;
const keys = {};
let stage = 1; // 1: 新手公園(惡魔), 2: 高樓城市(居民與流浪漢)
let player, yaw, pitch, bullets, demons, npcs, buildings, streetlights, cars, particles = [];
let wrong, wrongList, state = 'menu'; // menu | play | paused | quiz | review | celebrate | traffic | traffic_lesson | end
let showGuide = false;
let shakeTimer = 0;
let cheerTimer = 0;
let carCooldown = 0;
let carHits = 0;
let audioCtx = null;

// 2D 像素交通小遊戲狀態
let trafficPlayer = { x: 110, y: 290, speed: 4.5 };
let trafficCars = [];
let trafficLessons = [];
let trafficLessonIdx = 0;

const TRAFFIC_DATA = [
  {
    id: 'crosswalk',
    label: '斑馬線',
    title: '教學 1/5：安全通過斑馬線',
    x: 480, y: 290, r: 62,
    desc: '行人穿越馬路請走斑馬線（枕木紋），保持直線快步通過，不要在斑馬線上嬉戲或折返。',
    icon: 'zebra'
  },
  {
    id: 'look',
    label: '左右察看',
    title: '教學 2/5：過馬路前左右察看',
    x: 240, y: 120, r: 56,
    desc: '踏出人行道前先停、看、聽，確認左方與右方都沒有逼近的車輛再起步。',
    icon: 'eyes'
  },
  {
    id: 'light',
    label: '號誌燈',
    title: '教學 3/5：辨識行人號誌',
    x: 720, y: 120, r: 56,
    desc: '小綠人亮起且時間充裕再通過；小紅人亮起或閃爍時請停在緣石後等待。',
    icon: 'light'
  },
  {
    id: 'blindspot',
    label: '大型車盲區',
    title: '教學 4/5：遠離大型車與內輪差',
    x: 240, y: 465, r: 56,
    desc: '公車、貨車轉彎時前後輪軌跡不同（內輪差），務必退後保持安全距離。',
    icon: 'truck'
  },
  {
    id: 'phone',
    label: '專心行走',
    title: '教學 5/5：過馬路不滑手機',
    x: 720, y: 465, r: 56,
    desc: '戴耳機或盯著手機會聽不見喇叭聲與引擎聲，收起手機才能即時閃避危險。',
    icon: 'phone'
  }
];

const $ = id => document.getElementById(id);
const locked = () => !!document.pointerLockElement;

function getAudioCtx() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) audioCtx = new AudioCtx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function playCorrectSound() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.08;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  } catch (e) {}
}

function playWarningSound() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(190, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch (e) {}
}

function triggerCelebration(x, y, z) {
  shakeTimer = 22;
  cheerTimer = 65;
  playCorrectSound();
  const colors = ['#FFD966', '#FF4F8B', '#22C55E', '#38BDF8', '#A855F7', '#F97316', '#FFFFFF'];
  for (let i = 0; i < 75; i++) {
    const angle = Math.random() * TWO_PI;
    const speed = 4 + Math.random() * 14;
    particles.push({
      x, y: y - 40, z,
      vx: cos(angle) * speed,
      vy: -(9 + Math.random() * 15),
      vz: sin(angle) * speed,
      rotX: Math.random() * TWO_PI,
      rotY: Math.random() * TWO_PI,
      vRot: (Math.random() - 0.5) * 0.35,
      size: 6 + Math.random() * 10,
      col: colors[Math.floor(Math.random() * colors.length)],
      life: 65 + Math.random() * 45
    });
  }
}

function ensureTrafficButton() {
  const bar = $('toolbar');
  if (!bar || $('btn-traffic')) return;
  const btn = document.createElement('button');
  btn.id = 'btn-traffic';
  btn.type = 'button';
  btn.textContent = '🚦 交安小遊戲 (T)';
  btn.onclick = () => {
    if (locked()) document.exitPointerLock();
    initTrafficGame();
  };
  bar.insertBefore(btn, $('btn-pause'));
}

function bindUI() {
  ensureTrafficButton();
  $('btn-review').onclick = () => openReview();
  $('btn-guide').onclick = () => {
    if (stage !== 2) return;
    showGuide = !showGuide;
    updateToolbar();
  };
  $('btn-pause').onclick = () => {
    if (state === 'play') openPause();
  };

  document.addEventListener('pointerlockchange', () => {
    if (!locked() && state === 'play') openPause();
  });
}

function updateToolbar() {
  const isTraffic = state === 'traffic' || state === 'traffic_lesson';
  $('btn-review').textContent = `📚 錯題 (${wrongList.length})`;
  $('btn-guide').style.display = (!isTraffic && stage === 2) ? 'inline-block' : 'none';
  $('btn-guide').textContent = `🧭 指引: ${showGuide ? '開' : '關'} (G)`;
  $('minimap').style.display = (!isTraffic && stage === 2 && (state === 'play' || state === 'celebrate')) ? 'block' : 'none';
  if ($('traffic-canvas')) $('traffic-canvas').style.display = isTraffic ? 'block' : 'none';
  if ($('traffic-hud')) $('traffic-hud').style.display = isTraffic ? 'block' : 'none';
}

function setup() {
  const c = createCanvas(windowWidth, windowHeight, WEBGL);
  noStroke();
  bindUI();

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyR' && state === 'play') openReview();
    if (e.code === 'KeyG' && state === 'play' && stage === 2) {
      showGuide = !showGuide;
      updateToolbar();
    }
    if (e.code === 'KeyT' && state !== 'traffic_lesson') {
      if (locked()) document.exitPointerLock();
      initTrafficGame();
    }
  });
  addEventListener('keyup', e => keys[e.code] = false);
  addEventListener('blur', () => Object.keys(keys).forEach(k => keys[k] = false));
  addEventListener('mousemove', e => {
    if (state !== 'play' || !locked()) return;
    yaw += e.movementX * 0.0025;
    pitch = constrain(pitch + e.movementY * 0.0025, -0.3, 0.6);
  });
  c.elt.addEventListener('mousedown', e => {
    if (state !== 'play' || e.button !== 0) return;
    locked() ? shoot() : lock();
  });

  reset();

  const params = new URLSearchParams(window.location.search);
  if (params.get('stage') === '2') {
    initCityStage();
    show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>拒毒大冒險 3D（第二地區展示模式）</h1>
      <p>已直接進入<strong>高樓林立的大城市</strong>！<br>右上角附有即時小地圖，走近碰觸居民或流浪漢即可接受進階考驗。</p>
      <p><strong>是否需要開啟指引箭頭？</strong></p>`);
    addButton('需要指引（開啟箭頭）', () => { showGuide = true; start(); });
    addButton('不需要指引（自行探索）', () => { showGuide = false; start(); });
    return;
  }

  show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>拒毒大冒險 3D</h1>
    <p>【第一地區】碰觸或射中五隻惡魔並答對問題，惡魔就會消失！<br>全部消滅後將進入【第二地區：高樓林立城市】！<br>角色移動速度已加快 20%，答錯自動收錄至錯題複習。</p>
    <p>WASD／方向鍵：移動 滑鼠：轉視角 左鍵：射擊 R鍵：錯題 G鍵：指引 T鍵：交安小遊戲 Esc：暫停</p>`, '開始遊戲', start);
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); }
function lock() { const p = document.querySelector('canvas').requestPointerLock(); if (p) p.catch(() => {}); }

function reset() {
  stage = 1;
  LIMIT = 950;
  player = { x: 0, z: 200 };
  yaw = 0; pitch = 0.1;
  bullets = [];
  particles = [];
  wrong = 0;
  wrongList = [];
  showGuide = false;
  shakeTimer = 0;
  cheerTimer = 0;
  carCooldown = 0;
  carHits = 0;
  demons = DEMONS.map((d, i) => ({ ...d, id: i, n: 0, alive: true, y: -110 }));
  npcs = [];
  buildings = [];
  streetlights = [];
  cars = [];
  updateToolbar();
}

function initCityStage() {
  stage = 2;
  LIMIT = 3600;
  player = { x: 0, z: 320 };
  yaw = 0; pitch = 0.12;
  bullets = [];
  particles = [];
  wrong = 0;
  showGuide = false;
  carCooldown = 0;
  carHits = 0;

  npcs = CITY_NPCS.map((n, i) => ({
    ...n, id: i, x: n.x * 1.45, z: n.z * 1.45, n: 0, done: false, y: -65
  }));

  buildings = [];
  const palette = ['#DCE4EE', '#B8C6D8', '#E9EFF5', '#9CC5F8', '#B4C2FA', '#FDE8A6', '#F8D4E6', '#A7F3D0'];
  const glassLit = ['#FEF08A', '#FDE68A', '#E0F2FE'];
  const glassDim = ['#334155', '#475569', '#64748B'];

  for (let gx = -3300; gx <= 3300; gx += 520) {
    for (let gz = -3300; gz <= 3300; gz += 520) {
      if (Math.abs(gx) < 340 || Math.abs(gz) < 340) continue;
      const w = 220 + Math.random() * 140;
      const d = 220 + Math.random() * 140;
      const h = 380 + Math.random() * 920;
      const col = palette[Math.floor(Math.random() * palette.length)];
      const floors = Math.max(4, Math.floor(h / 88));
      const litPattern = Array.from({ length: floors }, () =>
        Math.random() > 0.62 ? glassLit[Math.floor(Math.random() * glassLit.length)] : glassDim[Math.floor(Math.random() * glassDim.length)]
      );
      const hasSpire = Math.random() > 0.45;
      const hasTank = Math.random() > 0.35;
      const hasWing = Math.random() > 0.55;
      if (npcs.some(npc => dist(gx, gz, npc.x, npc.z) < 330)) continue;
      buildings.push({ x: gx, z: gz, w, h, d, col, litPattern, floors, hasSpire, hasTank, hasWing });
    }
  }

  streetlights = [];
  for (let i = -3200; i <= 3200; i += 640) {
    if (Math.abs(i) < 360) continue;
    streetlights.push({ x: 240, z: i, axis: 'z', dir: 1 });
    streetlights.push({ x: -240, z: i, axis: 'z', dir: -1 });
    streetlights.push({ x: i, z: 240, axis: 'x', dir: 1 });
    streetlights.push({ x: i, z: -240, axis: 'x', dir: -1 });
  }

  const carCols = ['#EF4444', '#3B82F6', '#F59E0B', '#10B981', '#F8FAFC'];
  cars = [
    { axis: 'z', lane: 85, pos: -2600, speed: 9.5, col: carCols[0] },
    { axis: 'z', lane: -85, pos: 2400, speed: -8.5, col: carCols[1] },
    { axis: 'x', lane: 85, pos: -1800, speed: 10.2, col: carCols[2] },
    { axis: 'x', lane: -85, pos: 2900, speed: -9.0, col: carCols[3] },
    { axis: 'z', lane: 85, pos: 400, speed: 9.5, col: carCols[4] }
  ];

  updateToolbar();
}

function start() {
  $('screen').style.display = 'none';
  $('card').classList.remove('pop');
  state = 'play';
  updateToolbar();
  lock();
}

function show(html, label, action, isPop = false) {
  $('card').innerHTML = html;
  $('card').classList.toggle('pop', isPop);
  if (label) addButton(label, action);
  $('screen').style.display = 'flex';
  updateToolbar();
}

function addButton(label, action) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = action;
  $('card').appendChild(b);
}

function openPause() {
  if (state === 'paused' || state === 'traffic' || state === 'traffic_lesson') return;
  state = 'paused';
  Object.keys(keys).forEach(k => keys[k] = false);
  if (locked()) document.exitPointerLock();
  show(`<h2>遊戲已暫停</h2><p>目前進度：${stage === 1 ? '第一地區（公園惡魔）' : '第二地區（高樓城市）'}</p>`);
  addButton('繼續遊戲', start);
  addButton(`查看錯題複習 (${wrongList.length} 題)`, () => openReview());
  addButton('開啟 2D 像素交通小遊戲', () => initTrafficGame());
  if (stage === 2) {
    addButton(`切換指引箭頭（目前：${showGuide ? '開啟' : '關閉'}）`, () => {
      showGuide = !showGuide;
      start();
    });
  }
  addButton('重新開始遊戲', () => { reset(); start(); });
}

function view() {
  const d = createVector(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch));
  const eyeHeight = stage === 2 ? -115 : -135;
  const eyeDist = stage === 2 ? 235 : 270;
  const eye = createVector(player.x, eyeHeight, player.z).sub(p5.Vector.mult(d, eyeDist));
  eye.y = min(eye.y, -25);
  return { eye, d };
}

function shoot() {
  const { eye, d } = view();
  let distMax = 2000;
  const targets = stage === 1 ? demons.filter(m => m.alive) : npcs.filter(n => !n.done);
  const hitRadius = stage === 1 ? 80 : 74;
  for (const m of targets) {
    const to = createVector(m.x, m.y, m.z).sub(eye), t = to.dot(d);
    if (t > 0 && t < distMax && to.magSq() - t * t < hitRadius * hitRadius) distMax = t;
  }
  const pos = createVector(player.x, -56, player.z);
  const v = p5.Vector.add(eye, p5.Vector.mult(d, distMax)).sub(pos).setMag(28);
  bullets.push({ pos, v, life: 80 });
}

function updateParticles(k) {
  for (const p of particles) {
    p.x += p.vx * k; p.y += p.vy * k; p.z += p.vz * k;
    p.vy += 0.45 * k; p.rotX += p.vRot * k; p.rotY += p.vRot * k; p.life -= k;
  }
  particles = particles.filter(p => p.life > 0 && p.y < 10);
}

function updateCars(k) {
  for (const c of cars) {
    c.pos += c.speed * k;
    if (c.pos > 3650) c.pos = -3650;
    if (c.pos < -3650) c.pos = 3650;
  }
}

function hitsBuilding(x, z) {
  if (stage !== 2) return false;
  for (const b of buildings) {
    if (Math.abs(x - b.x) < b.w / 2 + 28 && Math.abs(z - b.z) < b.d / 2 + 28) return true;
  }
  return false;
}

function getCarBox(c) {
  if (c.axis === 'z') return { x: c.lane, z: c.pos, halfW: 54, halfL: 82 };
  return { x: c.pos, z: c.lane, halfW: 82, halfL: 54 };
}

function teleportToSidewalk(c) {
  const candidates = c.axis === 'z'
    ? [{ x: 225, z: constrain(player.z, -LIMIT, LIMIT) }, { x: -225, z: constrain(player.z, -LIMIT, LIMIT) }]
    : [{ x: constrain(player.x, -LIMIT, LIMIT), z: 225 }, { x: constrain(player.x, -LIMIT, LIMIT), z: -225 }];
  let best = candidates[0], bestDist = Infinity;
  for (const pt of candidates) {
    if (hitsBuilding(pt.x, pt.z)) continue;
    const d = dist(player.x, player.z, pt.x, pt.z);
    if (d < bestDist) { bestDist = d; best = pt; }
  }
  player.x = best.x;
  player.z = best.z;
}

// ---------- 2D 像素交通小遊戲 ----------
function initTrafficGame() {
  $('screen').style.display = 'none';
  Object.keys(keys).forEach(k => keys[k] = false);
  trafficPlayer = { x: 110, y: 290, speed: 4.5 };
  trafficLessons = TRAFFIC_DATA.map((item, i) => ({ ...item, idx: i, done: false }));
  trafficLessonIdx = 0;
  trafficCars = [
    { x: 180, y: 225, w: 46, h: 24, vx: 3.4, col: '#EF4444' },
    { x: 760, y: 335, w: 46, h: 24, vx: -3.6, col: '#38BDF8' },
    { x: 540, y: 225, w: 46, h: 24, vx: 3.0, col: '#FACC15' }
  ];
  state = 'traffic';
  updateToolbar();
}

function buildLessonIconSVG(type) {
  if (type === 'zebra') {
    return `<svg width="88" height="88" viewBox="0 0 16 16" style="image-rendering:pixelated">
      <rect width="16" height="16" fill="#334155"/><rect x="2" y="2" width="12" height="2" fill="#f8fafc"/>
      <rect x="2" y="7" width="12" height="2" fill="#f8fafc"/><rect x="2" y="12" width="12" height="2" fill="#f8fafc"/>
      <rect x="7" y="4" width="2" height="4" fill="#22c55e"/></svg>`;
  }
  if (type === 'eyes') {
    return `<svg width="88" height="88" viewBox="0 0 16 16" style="image-rendering:pixelated">
      <rect width="16" height="16" fill="#0f172a"/><rect x="1" y="5" width="6" height="6" fill="#f8fafc"/>
      <rect x="3" y="7" width="2" height="2" fill="#0f172a"/><rect x="9" y="5" width="6" height="6" fill="#f8fafc"/>
      <rect x="11" y="7" width="2" height="2" fill="#0f172a"/></svg>`;
  }
  if (type === 'light') {
    return `<svg width="88" height="88" viewBox="0 0 16 16" style="image-rendering:pixelated">
      <rect x="5" y="1" width="6" height="14" fill="#1e293b"/><rect x="7" y="3" width="2" height="2" fill="#ef4444"/>
      <rect x="7" y="7" width="2" height="2" fill="#facc15"/><rect x="7" y="11" width="2" height="2" fill="#22c55e"/></svg>`;
  }
  if (type === 'truck') {
    return `<svg width="88" height="88" viewBox="0 0 16 16" style="image-rendering:pixelated">
      <rect width="16" height="16" fill="#1e293b"/><rect x="2" y="4" width="8" height="7" fill="#f59e0b"/>
      <rect x="10" y="6" width="4" height="5" fill="#fbbf24"/><rect x="3" y="11" width="2" height="2" fill="#0f172a"/>
      <rect x="11" y="11" width="2" height="2" fill="#0f172a"/></svg>`;
  }
  return `<svg width="88" height="88" viewBox="0 0 16 16" style="image-rendering:pixelated">
    <rect width="16" height="16" fill="#1e293b"/><rect x="5" y="2" width="6" height="12" fill="#38bdf8"/>
    <rect x="2" y="7" width="12" height="2" fill="#ef4444"/></svg>`;
}

function showTrafficLesson(lesson) {
  state = 'traffic_lesson';
  Object.keys(keys).forEach(k => keys[k] = false);
  playCorrectSound();
  show(`<div class="lesson-icon">${buildLessonIconSVG(lesson.icon)}</div>
    <h2>${lesson.title}</h2>
    <p>${lesson.desc}</p>`, '完成此教學，繼續移動', () => {
    lesson.done = true;
    trafficLessonIdx = trafficLessons.findIndex(l => !l.done);
    if (trafficLessonIdx === -1) {
      state = 'end';
      updateToolbar();
      show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>交通安全特訓完成！</h1>
        <p style="font-size:23px;color:#059669;"><strong>我想你已經知道交通安全了讓我們回到拒毒大冒險吧。</strong></p>`,
        '回到第二關（高樓城市）', () => {
          carHits = 0;
          carCooldown = 120;
          if (stage !== 2) initCityStage();
          teleportToSidewalk(cars[0] || { axis: 'z' });
          start();
        }, true);
    } else {
      $('screen').style.display = 'none';
      state = 'traffic';
      updateToolbar();
    }
  }, true);
}

function updateTrafficGame() {
  const cv = $('traffic-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;

  let dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  if (dx && dy) { dx *= 0.707; dy *= 0.707; }
  trafficPlayer.x = constrain(trafficPlayer.x + dx * trafficPlayer.speed, 28, W - 28);
  trafficPlayer.y = constrain(trafficPlayer.y + dy * trafficPlayer.speed, 28, H - 28);

  ctx.fillStyle = '#4ADE80';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 195, W, 190);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 175, W, 20);
  ctx.fillRect(0, 385, W, 20);

  ctx.fillStyle = '#FACC15';
  for (let x = 0; x < W; x += 48) ctx.fillRect(x, 286, 26, 8);

  ctx.fillStyle = '#F8FAFC';
  for (let y = 202; y < 380; y += 26) ctx.fillRect(435, y, 90, 14);

  for (const c of trafficCars) {
    c.x += c.vx;
    if (c.x > W + 50) c.x = -50;
    if (c.x < -50) c.x = W + 50;
    ctx.fillStyle = c.col;
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(c.x + 8, c.y + 4, 14, 16);
    if (Math.hypot(trafficPlayer.x - (c.x + c.w / 2), trafficPlayer.y - (c.y + c.h / 2)) < 32) {
      playWarningSound();
      trafficPlayer.x = 110;
      trafficPlayer.y = 290;
    }
  }

  for (const l of trafficLessons) {
    const isNext = l.idx === trafficLessonIdx;
    ctx.strokeStyle = l.done ? '#22C55E' : (isNext ? '#FACC15' : '#94A3B8');
    ctx.lineWidth = 4;
    ctx.strokeRect(l.x - 32, l.y - 32, 64, 64);

    ctx.fillStyle = l.done ? '#166534' : (isNext ? '#0F172A' : '#1E293B');
    ctx.fillRect(l.x - 28, l.y - 28, 56, 56);

    ctx.fillStyle = l.done ? '#86EFAC' : '#FDE047';
    ctx.font = 'bold 13px Huninn, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(l.done ? '✓' : `${l.idx + 1}`, l.x, l.y - 4);
    ctx.font = '12px Huninn, sans-serif';
    ctx.fillText(l.label, l.x, l.y + 18);

    if (!l.done && Math.hypot(trafficPlayer.x - l.x, trafficPlayer.y - l.y) < l.r) {
      showTrafficLesson(l);
      return;
    }
  }

  const px = trafficPlayer.x, py = trafficPlayer.y;
  ctx.fillStyle = '#3B2E5A';
  ctx.fillRect(px - 16, py - 18, 32, 36);
  ctx.fillStyle = '#FFD966';
  ctx.fillRect(px - 13, py - 15, 26, 26);
  ctx.fillStyle = '#3B2E5A';
  ctx.fillRect(px - 7, py - 7, 4, 4);
  ctx.fillRect(px + 3, py - 7, 4, 4);
  ctx.fillStyle = '#D62F4F';
  ctx.fillRect(px + 6, py - 16, 9, 9);

  const doneCount = trafficLessons.filter(l => l.done).length;
  if ($('traffic-hud')) {
    $('traffic-hud').textContent = `🚦 交通規則像素小遊戲 進度 ${doneCount}/5 用 WASD／方向鍵移動前往發光教學點`;
  }
}

function handleCarHit(c) {
  carHits++;
  bullets = [];
  carCooldown = 90;
  shakeTimer = 18;
  playWarningSound();
  teleportToSidewalk(c);
  if (locked()) document.exitPointerLock();

  if (carHits > 5) {
    state = 'quiz';
    show(`<h2>🚦 交通安全特訓</h2>
      <p style="font-size:23px;color:#C2366B;"><strong>我覺得在學習防毒之前你應該學一些交通規則。</strong></p>
      <p>你已被車撞到 ${carHits} 次！接下來進入 2D 像素道路小遊戲，完成 5 個交通教學後再回到第二關。</p>`,
      '進入交通像素小遊戲', initTrafficGame, true);
    return;
  }

  state = 'quiz';
  show(`<h2>⚠️ 交通安全提醒（已撞車 ${carHits} / 5 次）</h2>
    <p style="font-size:24px;color:#C2366B;"><strong>馬路很危險不要隨便在馬路上走呦</strong></p>
    <p>已將你平安傳送到人行道上，過馬路請走斑馬線並注意來車！</p>`, '我知道了，繼續探索', start, true);
}

function pushBackFromTarget(target) {
  const dx = player.x - target.x, dz = player.z - target.z, len = Math.hypot(dx, dz) || 1;
  const nx = constrain(target.x + (dx / len) * 135, -LIMIT, LIMIT);
  const nz = constrain(target.z + (dz / len) * 135, -LIMIT, LIMIT);
  if (!hitsBuilding(nx, nz)) { player.x = nx; player.z = nz; }
}

function update() {
  const k = min(deltaTime / 16.7, 3);
  if (carCooldown > 0) carCooldown -= k;

  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const len = Math.hypot(f, r) || 1;
  const s = (6 * 1.2) * k / len;
  const nextX = constrain(player.x + (sin(yaw) * f + cos(yaw) * r) * s, -LIMIT, LIMIT);
  const nextZ = constrain(player.z + (-cos(yaw) * f + sin(yaw) * r) * s, -LIMIT, LIMIT);

  if (!hitsBuilding(nextX, player.z)) player.x = nextX;
  if (!hitsBuilding(player.x, nextZ)) player.z = nextZ;

  if (stage === 1) {
    const touchDemon = demons.find(d => d.alive && dist(player.x, player.z, d.x, d.z) < 95);
    if (touchDemon) { ask(touchDemon, false); return; }
  } else {
    if (carCooldown <= 0) {
      const hitCar = cars.find(c => {
        const box = getCarBox(c);
        return Math.abs(player.x - box.x) < box.halfW && Math.abs(player.z - box.z) < box.halfL;
      });
      if (hitCar) { handleCarHit(hitCar); return; }
    }
    const touchNpc = npcs.find(n => !n.done && dist(player.x, player.z, n.x, n.z) < 84);
    if (touchNpc) { ask(touchNpc, true); return; }
  }

  for (const b of bullets) {
    for (let i = 0; i < 4 && b.life > 0; i++) {
      b.pos.add(p5.Vector.mult(b.v, k / 4));
      if (stage === 1) {
        const hit = demons.find(m => m.alive && dist(b.pos.x, b.pos.y, b.pos.z, m.x, m.y, m.z) < 80);
        if (hit) { b.life = 0; ask(hit, false); return; }
      } else {
        const hit = npcs.find(n => !n.done && dist(b.pos.x, b.pos.y, b.pos.z, n.x, n.y, n.z) < 74);
        if (hit) { b.life = 0; ask(hit, true); return; }
      }
    }
    b.life -= k;
  }
  bullets = bullets.filter(b => b.life > 0);
}

function ask(target, isCity) {
  state = 'quiz';
  bullets = [];
  if (locked()) document.exitPointerLock();
  const q = target.qs[target.n % target.qs.length];
  const tag = isCity ? (target.type === 'homeless' ? '【流浪漢】' : '【城市居民】') : '';
  show(`<h2>${tag}${target.name}的${isCity ? '進階防毒考驗' : '問題'}</h2><p>${q.q}</p>`);
  q.opts.forEach((text, i) => addButton(`${i + 1}. ${text}`, () => answer(target, q, i === q.ans, isCity)));
}

function answer(target, q, ok, isCity) {
  if (ok) {
    if (isCity) target.done = true;
    else target.alive = false;
    wrong = 0;
    state = 'celebrate';
    $('screen').style.display = 'none';
    triggerCelebration(player.x, -40, player.z);
    updateToolbar();

    const remain = isCity ? npcs.filter(n => !n.done).length : demons.filter(d => d.alive).length;
    setTimeout(() => {
      state = 'quiz';
      show(`<h1 class="correct-title">🎉 太棒了！答對了！</h1>
        <p><strong>${target.name}${isCity ? '的宣導已完成！' : '被打倒消失了！'}</strong><br>${q.why}</p>`, '繼續', () => {
        if (remain > 0) {
          start();
        } else if (!isCity) {
          initCityStage();
          show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>進入第二地區！</h1>
            <p>五隻惡魔已全部消滅！<br>你來到<strong>更龐大、高樓林立的大城市</strong>，右上角已開啟即時小地圖。<br>走近碰觸（或射擊）<strong>居民與流浪漢</strong>即可接受進階毒品防制考驗！</p>
            <p><strong>是否需要開啟指引箭頭？</strong><br><small>（開啟後頭頂會有箭頭指向最近的可觸碰對象，遊戲中也可按 <strong>G</strong> 鍵切換）</small></p>`);
          addButton('需要指引（開啟箭頭）', () => { showGuide = true; start(); });
          addButton('不需要指引（自行探索）', () => { showGuide = false; start(); });
        } else {
          endMaster();
        }
      }, true);
    }, 650);
  } else {
    target.n++;
    wrong++;
    pushBackFromTarget(target);
    if (!wrongList.some(item => item.q === q.q)) {
      wrongList.push({ source: target.name, q: q.q, ansText: q.opts[q.ans], why: q.why });
    }
    show(`<h2>答錯了（已加入錯題複習）</h2><p>正確答案：<strong>${q.opts[q.ans]}</strong><br>${q.why}</p><p>連續答錯 ${wrong} / 3</p>`);
    addButton(wrong >= 3 ? '重新挑戰' : '我知道了，繼續', () => wrong >= 3 ? endFail() : start());
    addButton(`查看錯題複習 (${wrongList.length} 題)`, () => openReview());
  }
}

function openReview() {
  state = 'review';
  if (locked()) document.exitPointerLock();
  let html = `<h2>📚 錯題複習本 (${wrongList.length} 題)</h2>`;
  if (wrongList.length === 0) html += `<p>目前沒有答錯的題目，繼續保持！</p>`;
  else {
    html += `<div class="review-list">`;
    wrongList.forEach((item, idx) => {
      html += `<div class="review-item"><strong>${idx + 1}. [${item.source}]</strong> ${item.q}<br><span class="ans">正解：${item.ansText}</span><br><small>${item.why}</small></div>`;
    });
    html += `</div>`;
  }
  show(html, '返回遊戲', start);
}

function endFail() {
  state = 'end';
  if (locked()) document.exitPointerLock();
  show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>差一點點！</h1><p>沒關係，複習錯題後一定可以過關！<br>需要幫助可撥戒毒成功專線 0800-770-885</p>`);
  if (stage === 2) addButton('從第二地區（高樓城市）重試', () => { initCityStage(); start(); });
  addButton('從頭再挑戰一次', () => { reset(); start(); });
}

function endMaster() {
  state = 'end';
  if (locked()) document.exitPointerLock();
  show(`<img src="mascot.svg" alt="防毒小尖兵"><h1>🎉 恭喜成為防毒大師！</h1>
    <p>你成功打倒所有惡魔，並通過高樓城市中所有居民與流浪漢的進階毒品防制考驗！<br>記住：<strong>堅定說不、馬上離開、告訴信任的大人</strong>。<br>（本次共收錄 ${wrongList.length} 題錯題）</p>`, null, null, true);
  if (wrongList.length > 0) addButton('先複習錯題', () => openReview());
  addButton('再玩一次', () => { reset(); start(); });
}

function drawMinimap() {
  const cv = $('minimap');
  if (stage !== 2 || (state !== 'play' && state !== 'celebrate')) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, mapScale = (W / 2 - 8) / LIMIT;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#334155'; ctx.fillRect(cx - 8, 0, 16, H); ctx.fillRect(0, cy - 8, W, 16);
  ctx.fillStyle = '#EF4444';
  for (const c of cars) {
    const x = c.axis === 'z' ? c.lane : c.pos, z = c.axis === 'z' ? c.pos : c.lane;
    ctx.fillRect(cx + x * mapScale - 2.5, cy + z * mapScale - 2.5, 5, 5);
  }
  for (const n of npcs) {
    ctx.beginPath(); ctx.arc(cx + n.x * mapScale, cy + n.z * mapScale, n.done ? 3.5 : 5, 0, Math.PI * 2);
    ctx.fillStyle = n.done ? '#94A3B8' : (n.type === 'homeless' ? '#F59E0B' : '#38BDF8'); ctx.fill();
  }
  ctx.save(); ctx.translate(cx + player.x * mapScale, cy + player.z * mapScale); ctx.rotate(yaw);
  ctx.fillStyle = '#FACC15'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
}

function draw() {
  if (state === 'traffic') {
    updateTrafficGame();
    $('tip').style.display = 'none';
    $('cross').style.display = 'none';
    return;
  }
  if (state === 'traffic_lesson') {
    $('tip').style.display = 'none';
    $('cross').style.display = 'none';
    return;
  }

  const k = min(deltaTime / 16.7, 3);
  if (state === 'play' && locked()) update();
  if (stage === 2 && state !== 'paused') updateCars(k);
  updateParticles(k);
  if (shakeTimer > 0) shakeTimer -= k;
  if (cheerTimer > 0) cheerTimer -= k;

  background(stage === 1 ? '#C7E8FF' : '#9EC2DF');
  const { eye, d } = view();
  perspective(PI / 3, width / height, 5, 14000);

  const sx = shakeTimer > 0 ? (Math.random() - 0.5) * 14 : 0;
  const sy = shakeTimer > 0 ? (Math.random() - 0.5) * 14 : 0;
  camera(eye.x + sx, eye.y + sy, eye.z, eye.x + d.x + sx, eye.y + d.y + sy, eye.z + d.z, 0, 1, 0);

  ambientLight(155);
  directionalLight(165, 160, 148, -0.45, 1, -0.55);
  pointLight(255, 240, 190, player.x, -220, player.z);

  if (stage === 1) { drawWorld(); demons.filter(m => m.alive).forEach(drawDemon); }
  else { drawCityWorld(); drawCars(); npcs.forEach(drawNPC); }

  drawHero();
  if (stage === 2 && showGuide) drawGuideArrow();
  drawParticles();
  drawMinimap();

  for (const b of bullets) ball(b.pos.x, b.pos.y, b.pos.z, 7, '#FF4F8B');

  if (stage === 1) {
    $('hud').textContent = `【第一地區】剩餘惡魔 ${demons.filter(m => m.alive).length}/5 連續答錯 ${wrong}/3 移速+20%`;
  } else {
    $('hud').textContent = `【高樓城市】待挑戰 ${npcs.filter(n => !n.done).length}/${npcs.length} 撞車 ${carHits}/5 連續答錯 ${wrong}/3`;
  }
  $('tip').style.display = state === 'play' && !locked() ? 'block' : 'none';
  $('cross').style.display = state === 'play' ? 'block' : 'none';
}

function drawShadowDisc(x, z, r) { push(); translate(x, -1.5, z); rotateX(HALF_PI); fill(15, 23, 42, 95); circle(0, 0, r * 2); pop(); }
function drawCars() {
  for (const c of cars) {
    push();
    if (c.axis === 'z') translate(c.lane, -24, c.pos); else { translate(c.pos, -24, c.lane); rotateY(HALF_PI); }
    block(0, 0, 0, 56, 24, 112, c.col); block(0, -18, -6, 46, 18, 62, '#E2E8F0');
    block(-16, 4, 57, 12, 8, 4, '#FEF08A'); block(16, 4, 57, 12, 8, 4, '#FEF08A');
    block(-16, 4, -57, 12, 8, 4, '#EF4444'); block(16, 4, -57, 12, 8, 4, '#EF4444');
    pop();
  }
}
function drawParticles() { for (const p of particles) { push(); translate(p.x, p.y, p.z); rotateX(p.rotX); rotateY(p.rotY); fill(p.col); box(p.size, p.size * 0.45, p.size * 0.45); pop(); } }
function drawGuideArrow() {
  const remaining = npcs.filter(n => !n.done); if (remaining.length === 0) return;
  let nearest = remaining[0], bestD = dist(player.x, player.z, nearest.x, nearest.z);
  for (const n of remaining) { const d = dist(player.x, player.z, n.x, n.z); if (d < bestD) { bestD = d; nearest = n; } }
  const angle = atan2(nearest.x - player.x, nearest.z - player.z), bob = sin(frameCount * 0.14) * 8;
  push(); translate(player.x, -155 + bob, player.z); rotateY(angle); fill('#FACC15');
  push(); translate(0, 0, 8); box(10, 10, 32); pop(); push(); translate(0, 0, 32); rotateX(HALF_PI); cone(16, 28, 12); pop(); pop();
}
function at(x, y, z, fn) { push(); translate(x, y, z); fn(); pop(); }
function ball(x, y, z, r, col, sx = 1, sy = 1, sz = 1) { at(x, y, z, () => { fill(col); scale(sx, sy, sz); sphere(r, 16, 12); }); }
function block(x, y, z, w, h, l, col, rz = 0) { at(x, y, z, () => { rotateZ(rz); fill(col); box(w, h, l); }); }
function spike(x, y, z, r, h, col, rz = 0) { at(x, y, z, () => { rotateZ(rz); fill(col); cone(r, -h, 12); }); }
function drawWorld() {
  at(0, 2, 0, () => { fill('#B9E8A8'); box(2200, 2, 2200); });
  for (let i = -1000; i <= 1000; i += 250) { block(i, 0, 0, 5, 2, 2000, '#A3D990'); block(0, 0, i, 2000, 2, 5, '#A3D990'); }
  for (let i = -1000; i <= 1000; i += 400) for (const [x, z] of [[i, -1060], [i, 1060], [-1060, i], [1060, i]]) { drawShadowDisc(x, z, 52); block(x, -30, z, 25, 60, 25, '#9C6B45'); spike(x, -120, z, 65, 140, '#4FA870'); }
}
function drawCityWorld() {
  at(0, 2, 0, () => { fill('#3B495E'); box(8600, 2, 8600); });
  block(0, 0, 0, 380, 2, 7600, '#273244'); block(0, 0, 0, 7600, 2, 380, '#273244');
  for (const s of [-1, 1]) { block(s * 225, -4, 0, 70, 8, 7600, '#CBD5E1'); block(0, -4, s * 225, 7600, 8, 70, '#CBD5E1'); block(s * 255, -18, 0, 8, 22, 7600, '#94A3B8'); block(0, -18, s * 255, 7600, 22, 8, '#94A3B8'); }
  for (let z = -150; z <= 150; z += 42) { block(245, -1, z, 75, 2, 18, '#F8FAFC'); block(-245, -1, z, 75, 2, 18, '#F8FAFC'); }
  for (let x = -150; x <= 150; x += 42) { block(x, -1, 245, 18, 2, 75, '#F8FAFC'); block(x, -1, -245, 18, 2, 75, '#F8FAFC'); }
  for (let i = -3500; i <= 3500; i += 240) { if (Math.abs(i) < 300) continue; block(0, -1, i, 12, 2, 100, '#F8FAFC'); block(i, -1, 0, 100, 2, 12, '#F8FAFC'); }
  for (const sl of streetlights) {
    at(sl.x, 0, sl.z, () => {
      const poleH = 306; block(0, -14, 0, 22, 28, 22, '#1E293B'); block(0, -poleH / 2, 0, 9, poleH, 9, '#334155');
      if (sl.axis === 'z') { block(-sl.dir * 24, -poleH, 0, 52, 8, 8, '#334155'); block(-sl.dir * 46, -poleH + 6, 0, 28, 12, 18, '#FEF08A'); ball(-sl.dir * 46, -poleH + 10, 0, 16, '#FEF9C3', 1.3, 0.5, 1.2); }
      else { block(0, -poleH, -sl.dir * 24, 8, 8, 52, '#334155'); block(0, -poleH + 6, -sl.dir * 46, 18, 12, 28, '#FEF08A'); ball(0, -poleH + 10, -sl.dir * 46, 16, '#FEF9C3', 1.2, 0.5, 1.3); }
      const tx = sl.axis === 'z' ? sl.dir * 42 : 0, tz = sl.axis === 'x' ? sl.dir * 42 : 0, trunkH = 85;
      block(tx, -trunkH / 2, tz, 16, trunkH, 16, '#78350F'); ball(tx, -trunkH - 24, tz, 42, '#16A34A', 1.15, 1.35, 1.15); ball(tx + 16, -trunkH - 48, tz - 10, 32, '#22C55E', 1.05, 1.25, 1.05); ball(tx - 14, -trunkH - 58, tz + 12, 28, '#4ADE80', 1, 1.2, 1);
    });
  }
  const blink = sin(frameCount * 0.16) > 0;
  for (const b of buildings) {
    push(); translate(b.x, 0, b.z); block(0, -b.h / 2, 0, b.w, b.h, b.d, b.col);
    if (b.hasWing) block(b.w * 0.36, -b.h * 0.32, 0, b.w * 0.45, b.h * 0.64, b.d * 0.72, b.col);
    block(0, -35, 0, b.w + 14, 70, b.d + 14, '#1E293B'); block(0, -72, 0, b.w + 26, 8, b.d + 26, '#475569');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(sx * (b.w / 2 + 2), -b.h / 2, sz * (b.d / 2 + 2), 14, b.h, 14, '#334155');
    const floorStep = (b.h - 100) / b.floors;
    for (let f = 0; f < b.floors; f++) {
      const fy = -110 - f * floorStep, winCol = b.litPattern[f % b.litPattern.length];
      block(0, fy, b.d / 2 + 1, b.w - 28, floorStep * 0.48, 3, winCol); block(0, fy, -b.d / 2 - 1, b.w - 28, floorStep * 0.48, 3, winCol);
      block(b.w / 2 + 1, fy, 0, 3, floorStep * 0.48, b.d - 28, winCol); block(-b.w / 2 - 1, fy, 0, 3, floorStep * 0.48, b.d - 28, winCol);
      if (f % 4 === 0) block(0, fy - floorStep * 0.55, 0, b.w + 10, 6, b.d + 10, '#64748B');
    }
    block(0, -b.h - 12, 0, b.w + 12, 24, b.d + 12, '#64748B');
    if (b.hasTank) { block(-b.w * 0.2, -b.h - 36, -b.d * 0.15, b.w * 0.35, 36, b.d * 0.35, '#94A3B8'); at(b.w * 0.22, -b.h - 42, b.d * 0.18, () => { fill('#E2E8F0'); cylinder(22, 40, 12); }); }
    if (b.hasSpire) { block(0, -b.h - 70, 0, 8, 120, 8, '#334155'); ball(0, -b.h - 135, 0, 8, blink ? '#EF4444' : '#7F1D1D'); }
    pop();
  }
}
function drawNPC(n) {
  drawShadowDisc(n.x, n.z, 46);
  const bob = sin(frameCount * 0.08 + n.id) * 6, breath = sin(frameCount * 0.06 + n.id) * 1.5;
  push(); translate(n.x, 0, n.z); rotateY(atan2(player.x - n.x, player.z - n.z)); scale(0.84);
  const isHomeless = n.type === 'homeless';
  for (const s of [-1, 1]) { block(s * 14, -18, 0, 16, 36, 18, isHomeless ? '#3F3F46' : '#1E293B'); block(s * 14, -4, 6, 18, 10, 26, isHomeless ? '#27272A' : '#0F172A'); }
  block(0, -66 + breath, 0, 52, 64, 32, n.shirt); block(0, -40 + breath, 0, 54, 7, 34, '#27272A');
  const armSwing = sin(frameCount * 0.05 + n.id) * 0.08;
  for (const s of [-1, 1]) { at(s * 34, -72 + breath, 0, () => { rotateZ(s * 0.08 + armSwing * s); block(0, 18, 0, 14, 46, 14, isHomeless ? '#57534E' : n.shirt); ball(0, 44, 0, 8, '#FDE68A'); }); }
  block(0, -100 + breath, 0, 16, 14, 16, '#FCD34D'); ball(0, -124 + breath, 0, 25, '#FDE68A');
  for (const s of [-1, 1]) { ball(s * 9, -126 + breath, 22, 3.5, '#1E293B'); ball(s * 15, -118 + breath, 20, 4, '#FDA4AF', 1, 0.6, 0.4); }
  block(0, -113 + breath, 22, 10, 3, 2, '#92400E');
  if (isHomeless) {
    block(0, -88 + breath, 12, 38, 12, 12, '#44403C'); block(14, -62 + breath, 17, 14, 14, 2, '#78716C');
    block(0, -145 + breath, 0, 62, 7, 62, '#44403C'); block(0, -159 + breath, 0, 36, 22, 36, '#57534E'); block(0, -150 + breath, 0, 38, 5, 38, '#78350F');
    block(0, -112 + breath, 19, 28, 16, 12, '#78716C'); block(-52, -22, -10, 44, 44, 34, '#B45309'); block(-52, -44, -10, 46, 4, 36, '#D97706'); ball(46, -16, -8, 18, '#52525B', 1.2, 0.9, 1);
  } else {
    ball(0, -138 + breath, -2, 26, '#27272A', 1, 0.72, 1);
    if (n.id === 0) { block(0, -70 + breath, 17, 8, 36, 2, '#DC2626'); block(42, -32, 0, 12, 28, 36, '#451A03'); }
    else block(0, -68 + breath, -21, 34, 42, 14, '#0EA5E9');
  }
  ball(0, -210 + (n.done ? 0 : bob), 0, n.done ? 10 : 14, n.done ? '#22C55E' : (isHomeless ? '#F59E0B' : '#0EA5E9'));
  pop();
}
function drawHero() {
  drawShadowDisc(player.x, player.z, 36);
  push();
  const jumpY = cheerTimer > 0 ? -abs(sin(cheerTimer * 0.25)) * 55 : 0, spinY = cheerTimer > 0 ? cheerTimer * 0.35 : 0;
  translate(player.x, jumpY, player.z); rotateY(-yaw + spinY); scale(0.56);
  const pts = [[0,-75],[35,-55],[70,-55],[68,0],[45,45],[0,75],[-45,45],[-68,0],[-70,-55],[-35,-55]];
  translate(0, -100, 0); fill('#FFD966');
  for (const z of [-18, 18]) { beginShape(); pts.forEach(p => vertex(p[0], p[1], z)); endShape(CLOSE); }
  beginShape(TRIANGLE_STRIP); [...pts, pts[0]].forEach(p => { vertex(p[0], p[1], -18); vertex(p[0], p[1], 18); }); endShape();
  for (const s of [-1, 1]) { block(s * 26, 82, 0, 12, 40, 12, '#3B2E5A'); block(s * 82, 2, 0, 40, 10, 10, '#3B2E5A', s * -0.5); ball(s * 100, -10, 0, 13, '#FFD966'); ball(s * 24, -18, -20, 9, '#3B2E5A', 1, 0.7, 0.4); ball(s * 40, 4, -19, 12, '#FF9DBD', 1, 0.6, 0.3); }
  ball(0, 14, -19, 14, '#FF7FA8', 1, 0.8, 0.3); at(0, -4, 21, () => { fill('#D62F4F'); torus(27, 6); rotateZ(PI / 4); box(52, 9, 8); });
  pop();
}
function drawDemon(m) {
  drawShadowDisc(m.x, m.z, 54); m.y = -110 + sin(frameCount * 0.05 + m.id) * 15;
  push(); translate(m.x, m.y, m.z); rotateY(atan2(player.x - m.x, player.z - m.z));
  const horns = (col, y) => { for (const s of [-1, 1]) spike(s * 30, y, 0, 13, 48, col, s * 0.35); };
  const face = z => { for (const s of [-1, 1]) { ball(s * 22, -12, z, 12, '#FFF200'); ball(s * 22, -12, z + 11, 5, '#200000'); block(s * 22, -30, z + 6, 30, 7, 6, '#200000', s * -0.4); spike(s * 12, 24, z + 3, 5, -16, '#FFFFFF'); } block(0, 18, z, 40, 8, 6, '#200000'); };
  if (m.id === 0) { ball(0, 0, 0, 58, '#FF6FA5'); horns('#FFFFFF', -70); for (const s of [-1, 1]) spike(s * 85, 0, 0, 32, 55, '#FFB3D1', s * -HALF_PI); face(54); }
  else if (m.id === 1) { block(0, 0, 0, 100, 125, 55, '#8B5A2B'); block(0, -68, 0, 112, 14, 20, '#D9B38C'); block(0, 45, 28, 100, 22, 2, '#7CFC00'); horns('#3A1F0B', -95); face(34); }
  else if (m.id === 2) { for (const [x, y, r] of [[0,0,55],[-52,15,36],[52,12,38],[-28,-38,34],[30,-40,30],[0,58,24],[18,86,14]]) ball(x, y, 0, r, '#8D8A99'); horns('#4A4658', -78); face(54); }
  else if (m.id === 3) { for (const [y, col] of [[-32, '#E53950'], [32, '#F4F0FF']]) { at(0, y, 0, () => { fill(col); cylinder(48, 64, 24, 1, false, false); }); ball(0, y * 2, 0, 48, col); } horns('#7A0E1F', -116); face(48); }
  else { const flap = sin(frameCount * 0.15) * 0.3; for (const s of [-1, 1]) { block(s * 92, -10, -15, 90, 12, 8, '#3D1466', s * (-0.3 + flap)); for (const x of [70, 105]) spike(s * x, 18, -15, 16, -48, '#5B2A8C', s * flap); } ball(0, 0, 0, 55, '#8E44C9'); horns('#FF3355', -68); face(52); spike(0, 72, 0, 16, -40, '#8E44C9'); }
  pop();
}