import './style.css';
import { W, H, WALL_X, PADDLE_W, PADDLE_H, PADDLE_X, BALL_R, newSim, step, drain, newBot, botThink, botSpeed, type Sim, type Level, type BotState } from './sim';
import { play, unlock, getPrefs, setMusic, setSfx } from './audio-game';

type Mode = 'bot' | 'two' | 'rally';
interface Settings { mode: Mode; level: Level; target: number; orbs: boolean }
const SKEY = 'afterglow.settings', RKEY = 'afterglow.record', RALLYKEY = 'afterglow.rallybest';
const rallyBest = () => Number(localStorage.getItem(RALLYKEY)) || 0;
const settings: Settings = { mode: 'bot', level: 'medium', target: 7, orbs: false, ...JSON.parse(localStorage.getItem(SKEY) || '{}') };
const record: Record<string, { w: number; l: number }> = JSON.parse(localStorage.getItem(RKEY) || '{}');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $('scene') as unknown as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
let cw = 0, ch = 0, dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cw = window.innerWidth; ch = window.innerHeight;
  canvas.width = Math.floor(cw * dpr); canvas.height = Math.floor(ch * dpr);
}
window.addEventListener('resize', resize); resize();

// ---------- state ----------
let sim: Sim = newSim(7);
let bot: BotState | null = null;
let running = false;      // a match is in progress (may be paused)
let paused = false;
let ended = false;
const keys = new Set<string>();
const trail: { x: number; y: number; t: number }[] = [];
const ptrail: [{ y: number; t: number }[], { y: number; t: number }[]] = [[], []];
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string; r: number }
let particles: Particle[] = [];
let shake = 0;
let flash = 0;
let flashColor = '#fff';
let lastTime = 0, acc = 0;
let ready = 0;           // fades the "get ready" text

const COLORS = ['#ff3df0', '#3de6ff'];

function banner(text: string, color = '#fff') { const b = $('banner'); b.textContent = text; b.style.color = color; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function startMatch() {
  sim = settings.mode === 'rally' ? newSim(1, 1, false, true) : newSim(settings.target, Math.random() < 0.5 ? 1 : -1, settings.orbs, false);
  bot = settings.mode === 'bot' ? newBot(settings.level) : null;
  trail.length = 0; ptrail[0].length = 0; ptrail[1].length = 0; particles = []; shake = 0; ended = false; paused = false; running = true; acc = 0; ready = 1;
  $('hud').hidden = false; $('menu').hidden = true; $('paused').hidden = true; $('over').hidden = true;
  $('info').textContent = settings.mode === 'rally' ? `Rally · best ${rallyBest()}` : settings.mode === 'bot' ? `vs ${settings.level} bot · first to ${settings.target}${settings.orbs ? ' · orbs' : ''}` : `2 players · first to ${settings.target}`;
  if (settings.mode === 'two' ? false : false) void 0;
  const h = $('hint'); h.hidden = false; h.textContent = settings.mode !== 'two' ? 'Drag, or use W / S' : 'Left: W/S or drag left half · Right: ↑/↓ or drag right half';
  h.style.animation = 'none'; void h.offsetWidth; h.style.animation = '';
}

// ---------- layout / coordinates ----------
interface View { s: number; portrait: boolean }
function view(): View { const portrait = ch > cw * 1.05; return { s: portrait ? Math.min(cw / H, ch / W) : Math.min(cw / W, ch / H), portrait }; }
function toLogical(px: number, py: number): [number, number] {
  const v = view(); const dx = px - cw / 2, dy = py - ch / 2;
  if (!v.portrait) return [dx / v.s + W / 2, dy / v.s + H / 2];
  return [-dy / v.s + W / 2, dx / v.s + H / 2];
}

// ---------- input ----------
const pointers = new Map<number, 0 | 1>();
canvas.addEventListener('pointerdown', e => {
  unlock();
  if (!running || paused) return;
  const [lx, ly] = toLogical(e.clientX, e.clientY);
  const side: 0 | 1 = settings.mode !== 'two' ? 0 : lx < W / 2 ? 0 : 1;
  pointers.set(e.pointerId, side); canvas.setPointerCapture(e.pointerId);
  sim.paddles[side].target = ly; $('hint').hidden = true;
});
canvas.addEventListener('pointermove', e => {
  const side = pointers.get(e.pointerId);
  if (side === undefined && !(e.pointerType === 'mouse' && running && !paused)) return;
  const [lx, ly] = toLogical(e.clientX, e.clientY);
  if (side !== undefined) { sim.paddles[side].target = ly; return; }
  // mouse hover: moves the paddle on the pointer's side (or the human's in bot mode)
  const s: 0 | 1 = settings.mode !== 'two' ? 0 : lx < W / 2 ? 0 : 1;
  sim.paddles[s].target = ly;
});
const endPtr = (e: PointerEvent) => { pointers.delete(e.pointerId); };
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (!$('how').hidden) { $('how').hidden = true; return; } if (running && !ended && $('menu').hidden) togglePause(); else if (!$('menu').hidden && running && !ended) { restoreMatchSettings(); $('menu').hidden = true; paused = true; $('paused').hidden = false; } }
  if (running && !paused && !ended) { sim.paddles[0].target = null; if (settings.mode === 'two') sim.paddles[1].target = null; $('hint').hidden = true; }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); if (running && !ended && !paused) togglePause(); });
function applyKeys() {
  const up = (k: string[]) => k.some(x => keys.has(x)), dn = (k: string[]) => k.some(x => keys.has(x));
  if (settings.mode !== 'two') {
    const d = (up(['w', 'arrowup']) ? -1 : 0) + (dn(['s', 'arrowdown']) ? 1 : 0);
    if (d !== 0) { sim.paddles[0].target = null; sim.paddles[0].dir = d; } else sim.paddles[0].dir = 0;
  } else {
    const d0 = (keys.has('w') ? -1 : 0) + (keys.has('s') ? 1 : 0), d1 = (keys.has('arrowup') ? -1 : 0) + (keys.has('arrowdown') ? 1 : 0);
    if (d0 !== 0) sim.paddles[0].target = null; sim.paddles[0].dir = d0;
    if (d1 !== 0) sim.paddles[1].target = null; sim.paddles[1].dir = d1;
  }
}

function togglePause() {
  if (!running || ended) return;
  paused = !paused; $('paused').hidden = !paused; if (!paused) { lastTime = performance.now(); acc = 0; }
}
$('pause').addEventListener('click', () => { unlock(); togglePause(); });
$('resume').addEventListener('click', () => { play('click'); togglePause(); });
$('restart').addEventListener('click', () => { play('click'); startMatch(); });
$('to-menu').addEventListener('click', () => { $('paused').hidden = true; openMenu(); });
$('again').addEventListener('click', () => { unlock(); play('click'); startMatch(); });
$('over-menu').addEventListener('click', () => { $('over').hidden = true; running = false; openMenu(); });

// ---------- effects ----------
function burst(x: number, y: number, c: string, n: number, speed: number) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, max: 0.9, c, r: 2 + Math.random() * 3 });
  }
}

function handleEvents() {
  for (const ev of drain(sim)) {
    const b = sim.ball;
    if (ev === 'hit0' || ev === 'hit1') {
      const i = ev === 'hit0' ? 0 : 1;
      play(b.speed > 900 ? 'hitfast' : 'hit', Math.min(60, b.hits * 4)); burst(b.x, b.y, COLORS[i], 12, 260); shake = Math.max(shake, 3 + b.hits * 0.25);
    } else if (ev === 'wallhit') { play('wall'); burst(b.x, b.y, COLORS[1], 10, 220); shake = Math.max(shake, 2); }
    else if (ev === 'rallyend') { play('lose'); burst(0, b.y, COLORS[0], 40, 420); shake = 14; flash = 0.35; flashColor = COLORS[0]; ended = true; endMatch(); }
    else if (ev === 'orbspawn') { play('orb'); }
    else if (ev.startsWith('orb')) { play('pick'); burst(b.x, b.y, ev === 'orbsmall' ? '#ff7d7d' : ev === 'orbslow' ? '#7dd3ff' : '#7dffb0', 26, 320); banner(ev === 'orbbig' ? 'Bigger paddle!' : ev === 'orbsmall' ? 'Shrunk the other side!' : 'Slow ball', '#ffffff'); }
    else if (ev === 'wall') { play('wall'); burst(b.x, b.y, '#ffffff', 5, 140); }
    else if (ev === 'score0' || ev === 'score1') {
      const i = ev === 'score0' ? 0 : 1;
      const humanScored = settings.mode === 'bot' ? i === 0 : true;
      play(humanScored ? 'score' : 'lose'); burst(i === 0 ? W : 0, b.y, COLORS[i], 40, 420); shake = 14; flash = 0.35; flashColor = COLORS[i];
      if (!sim.over) banner(settings.mode === 'bot' ? (i === 0 ? 'Point!' : 'Bot scores') : (i === 0 ? 'Left scores' : 'Right scores'), COLORS[i]);
    } else if (ev === 'serve') { play('serve'); ready = 0; }
    else if (ev === 'win') {
      ended = true; endMatch();
    }
  }
}
function endMatch() {
  if (settings.mode === 'rally') {
    const score = sim.rallies, prev = rallyBest(), fresh = score > prev;
    if (fresh) localStorage.setItem(RALLYKEY, String(score));
    $('over-title').textContent = fresh && score > 0 ? 'New best!' : 'Run over';
    $('over-sub').textContent = `${score} return${score === 1 ? '' : 's'} · best ${Math.max(score, prev)}`;
    if (fresh && score > 0) play('win');
    setTimeout(() => { $('over').hidden = false; ($('again') as HTMLElement).focus(); }, 900);
    return;
  }
  const w = sim.winner!;
  let title: string, sub: string;
  if (settings.mode === 'bot') {
    const key = settings.level; const r = record[key] ?? { w: 0, l: 0 };
    if (w === 0) { r.w++; title = 'You win!'; play('win'); } else { r.l++; title = 'Bot wins'; play('lose'); }
    record[key] = r; localStorage.setItem(RKEY, JSON.stringify(record));
    sub = `${sim.score[0]} – ${sim.score[1]} · longest rally ${sim.longest} hits`;
  } else { title = w === 0 ? 'Left player wins!' : 'Right player wins!'; play('win'); sub = `${sim.score[0]} – ${sim.score[1]} · longest rally ${sim.longest} hits`; }
  $('over-title').textContent = title; $('over-sub').textContent = sub;
  setTimeout(() => { $('over').hidden = false; ($('again') as HTMLElement).focus(); }, 900);
}

// ---------- loop ----------
const DT = 1 / 120;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0); lastTime = now;
  if (running && !paused) {
    acc += dt;
    applyKeys();
    let guard = 0;
    while (acc >= DT && guard++ < 20) {
      acc -= DT;
      if (bot) botThink(sim, bot, 1, DT);
      step(sim, DT, Math.random, [1500, bot ? botSpeed(bot) : 1500]);
      handleEvents();
      if (settings.mode === 'rally' && !ended) $('info').textContent = `Rally ${sim.rallies} · best ${Math.max(rallyBest(), sim.rallies)}`;
      if (!ended || sim.over) { /* keep trails flowing */ }
      trail.push({ x: sim.ball.x, y: sim.ball.y, t: sim.time });
      for (const i of [0, 1] as const) if (guard % 2 === 0) ptrail[i].push({ y: sim.paddles[i].y, t: sim.time });
    }
    while (trail.length && sim.time - trail[0].t > 0.35) trail.shift();
    for (const i of [0, 1] as const) while (ptrail[i].length && sim.time - ptrail[i][0].t > 0.3) ptrail[i].shift();
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; p.vx *= 0.96; p.vy *= 0.96; }
  particles = particles.filter(p => p.life > 0);
  shake *= 0.88; flash *= 0.9;
  draw(now / 1000);
}
requestAnimationFrame(t => { lastTime = t; frame(t); });

function glowRect(x: number, y: number, w: number, h: number, r: number, color: string, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.shadowColor = color; ctx.shadowBlur = 24; ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.restore();
}

function draw(t: number) {
  const v = view();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#07040f'; ctx.fillRect(0, 0, cw, ch);
  // field transform
  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  ctx.translate(sx * v.s * 0.5, sy * v.s * 0.5);
  if (v.portrait) ctx.rotate(-Math.PI / 2);
  ctx.scale(v.s, v.s); ctx.translate(-W / 2, -H / 2);

  // field
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1a0b3a'); g.addColorStop(0.5, '#0d0620'); g.addColorStop(1, '#0b1a33');
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28); ctx.fill();
  ctx.save(); ctx.clip();
  // moving grid
  ctx.strokeStyle = 'rgba(155, 92, 255, 0.10)'; ctx.lineWidth = 1.5;
  const off = (t * 20) % 50;
  for (let x = -50 + off; x < W + 50; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // side glows
  const gl = ctx.createLinearGradient(0, 0, 260, 0); gl.addColorStop(0, 'rgba(255,61,240,0.18)'); gl.addColorStop(1, 'rgba(255,61,240,0)');
  ctx.fillStyle = gl; ctx.fillRect(0, 0, 260, H);
  const gr = ctx.createLinearGradient(W, 0, W - 260, 0); gr.addColorStop(0, 'rgba(61,230,255,0.18)'); gr.addColorStop(1, 'rgba(61,230,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(W - 260, 0, 260, H);
  // big scores (drawn in the field, rotated with it, so counter-rotate for portrait)
  ctx.save();
  ctx.font = '800 220px ui-rounded, "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const i of (sim.rally ? [0] : [0, 1]) as (0 | 1)[]) {
    ctx.save(); ctx.translate(sim.rally ? W * 0.5 : i === 0 ? W * 0.25 : W * 0.75, H / 2); if (v.portrait) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = i === 0 ? 'rgba(255,61,240,0.16)' : 'rgba(61,230,255,0.16)';
    ctx.fillText(String(sim.rally ? sim.rallies : sim.score[i]), 0, 0); ctx.restore();
  }
  ctx.restore();
  if (sim.rally) {
    ctx.save(); ctx.shadowColor = COLORS[1]; ctx.shadowBlur = 24; ctx.fillStyle = COLORS[1]; ctx.beginPath(); ctx.roundRect(WALL_X, 14, 14, H - 28, 7); ctx.fill(); ctx.restore();
  } else {
  // centre line
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.setLineDash([16, 18]); ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2, 20); ctx.lineTo(W / 2, H - 20); ctx.stroke(); ctx.setLineDash([]);
  }

  ctx.globalCompositeOperation = 'lighter';
  // paddle afterglow
  for (const i of (sim.rally ? [0] : [0, 1]) as (0 | 1)[]) {
    const px = PADDLE_X[i];
    for (const pt of ptrail[i]) {
      const a = Math.max(0, 1 - (sim.time - pt.t) / 0.3) * 0.22;
      ctx.fillStyle = COLORS[i]; ctx.globalAlpha = a;
      ctx.beginPath(); ctx.roundRect(px - PADDLE_W / 2 + (i === 0 ? -8 : 8) * (1 - a * 4), pt.y - sim.paddles[i].h / 2, PADDLE_W, sim.paddles[i].h, 8); ctx.fill();
    }
  }
  // ball trail
  for (const tp of trail) {
    const a = Math.max(0, 1 - (sim.time - tp.t) / 0.35);
    ctx.globalAlpha = a * 0.5; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tp.x, tp.y, BALL_R * (0.4 + a * 0.6), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  // paddles
  for (const i of (sim.rally ? [0] : [0, 1]) as (0 | 1)[]) {
    const p = sim.paddles[i];
    glowRect(PADDLE_X[i] - PADDLE_W / 2, p.y - p.h / 2, PADDLE_W, p.h, 8, p.fxKind ? (p.fxKind === 'big' ? '#7dffb0' : '#ff7d7d') : COLORS[i]);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.roundRect(PADDLE_X[i] - PADDLE_W / 2 + 3, p.y - p.h / 2 + 6, 4, p.h - 12, 2); ctx.fill();
  }
  // surge orb
  if (sim.orb) {
    const o = sim.orb, col = o.kind === 'big' ? '#7dffb0' : o.kind === 'small' ? '#ff7d7d' : '#7dd3ff';
    const pul = 1 + Math.sin(t * 6) * 0.12, fade = Math.min(1, o.life / 1.5);
    ctx.save(); ctx.globalAlpha = fade; ctx.shadowColor = col; ctx.shadowBlur = 28; ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(o.x, o.y, 24 * pul, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = col; ctx.globalAlpha = fade * 0.35; ctx.beginPath(); ctx.arc(o.x, o.y, 18 * pul, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = fade; ctx.fillStyle = '#fff'; ctx.font = '800 20px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.kind === 'big' ? '+' : o.kind === 'small' ? '−' : '◔', o.x, o.y + 1); ctx.restore();
  }
  // ball
  const b = sim.ball;
  if (sim.serveTimer <= 0 || sim.time < 0.01 || true) {
    ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 26; ctx.fillStyle = '#fff';
    const pulse = sim.serveTimer > 0 ? 1 + Math.sin(t * 14) * 0.15 : 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R * pulse, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  // particles
  ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (flash > 0.01) { ctx.globalAlpha = flash * 0.5; ctx.fillStyle = flashColor; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  ctx.restore();   // clip
  // border
  ctx.strokeStyle = 'rgba(155,92,255,0.5)'; ctx.lineWidth = 3; ctx.shadowColor = '#9b5cff'; ctx.shadowBlur = 20;
  ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28); ctx.stroke(); ctx.shadowBlur = 0;
  ctx.restore();
}

// ---------- menu ----------
function seg(id: string, key: keyof Settings, parse: (v: string) => unknown = v => v) {
  const el = $(id);
  const sync = () => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(String(settings[key]) === b.dataset.v)));
  el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; (settings as unknown as Record<string, unknown>)[key] = parse(b.dataset.v!); play('click'); refreshMenu(); });
  return sync;
}
const syncs = [seg('seg-mode', 'mode'), seg('seg-level', 'level'), seg('seg-target', 'target', Number), seg('seg-orbs', 'orbs', v => v === 'true')];
function refreshMenu() {
  syncs.forEach(f => f());
  $('level-wrap').hidden = settings.mode !== 'bot';
  $('target-wrap').hidden = settings.mode === 'rally'; $('orbs-wrap').hidden = settings.mode === 'rally';
  const r = record[settings.level];
  $('records').textContent = settings.mode === 'rally' ? `Rally best: ${rallyBest()} returns` : settings.mode === 'bot' ? (r ? `Vs ${settings.level} bot: ${r.w} won · ${r.l} lost` : 'No matches against this bot yet.') : 'Two players share one screen.';
  const pr = getPrefs(); $('music').setAttribute('aria-pressed', String(pr.music)); $('sfx').setAttribute('aria-pressed', String(pr.sfx));
  const live = running && !ended;
  $('menu-resume').hidden = !live;
  $('play').textContent = live ? 'New match with these settings' : 'Play';
  $('play').classList.toggle('primary', !live);
  localStorage.setItem(SKEY, JSON.stringify(settings));
}
let snapshot: Settings | null = null;
/** Going back to a match restores the settings it was started with. */
function restoreMatchSettings() { if (snapshot) { Object.assign(settings, snapshot); snapshot = null; localStorage.setItem(SKEY, JSON.stringify(settings)); } }
function openMenu() { if (running && !ended) { paused = true; snapshot = { ...settings }; } refreshMenu(); $('menu').hidden = false; $('hud').hidden = !running; ($(running && !ended ? 'menu-resume' : 'play') as HTMLElement).focus(); }
$('menu-resume').addEventListener('click', () => { restoreMatchSettings(); unlock(); play('click'); $('menu').hidden = true; $('hud').hidden = false; paused = true; togglePause(); });
$('play').addEventListener('click', () => { snapshot = null; unlock(); play('click'); startMatch(); localStorage.setItem('afterglow.seenHow', '1'); });
$('how-btn').addEventListener('click', () => { $('how').hidden = false; });
$('how-close').addEventListener('click', () => { $('how').hidden = true; });
$('music').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); refreshMenu(); });
$('sfx').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); play('click'); refreshMenu(); });

openMenu();
if (!localStorage.getItem('afterglow.seenHow')) $('how').hidden = false;
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
(window as unknown as Record<string, unknown>).__afterglow = { get sim() { return sim; }, get running() { return running; }, get paused() { return paused; }, settings };
void ready;
