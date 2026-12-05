// Afterglow: deterministic paddle-ball simulation in a fixed 1000x600 field. No DOM here.
export const W = 1000, H = 600;
export const PADDLE_W = 16, PADDLE_H = 110, BALL_R = 10;
export const PADDLE_X = [44, W - 44];
export const START_SPEED = 520, MAX_SPEED = 1250, SPEEDUP = 1.075;
export type Level = 'easy' | 'medium' | 'hard';

export interface Paddle { y: number; vy: number; target: number | null; dir: number; h: number; fx: number; fxKind: 'big' | 'small' | null }  // dir: keyboard -1,0,1
export interface Ball { x: number; y: number; vx: number; vy: number; speed: number; hits: number }
export interface Sim {
  ball: Ball; paddles: [Paddle, Paddle]; score: [number, number];
  serveTimer: number; serveDir: 1 | -1; over: boolean; winner: 0 | 1 | null; target: number; rallies: number; longest: number;
  events: string[];                   // 'wall' | 'hit0' | 'hit1' | 'score0' | 'score1' | 'serve' | 'win'
  time: number;
  rally: boolean;                     // solo mode: right side is a wall, a miss ends the run
  orbsOn: boolean; orb: Orb | null; orbTimer: number; lastHit: 0 | 1 | null;
}
export type OrbKind = 'big' | 'small' | 'slow';
export interface Orb { x: number; y: number; kind: OrbKind; life: number }
export const ORB_R = 24, FX_TIME = 8;
export interface BotState { level: Level; timer: number; aim: number; err: number }

export const newPaddle = (): Paddle => ({ y: H / 2, vy: 0, target: null, dir: 0, h: PADDLE_H, fx: 0, fxKind: null });
export const WALL_X = W - 30;         // rally-mode wall face
export function newSim(target = 7, serveDir: 1 | -1 = 1, orbsOn = false, rally = false): Sim {
  return {
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: START_SPEED, hits: 0 },
    paddles: [newPaddle(), newPaddle()], score: [0, 0], serveTimer: 1.0, serveDir, over: false, winner: null, target, rallies: 0, longest: 0, events: [], time: 0,
    rally, orbsOn: rally ? false : orbsOn, orb: null, orbTimer: 5, lastHit: null,
  };
}
export const drain = (s: Sim) => { const e = s.events; s.events = []; return e; };

function launch(s: Sim, rnd: () => number) {
  const ang = (rnd() * 2 - 1) * 0.45;      // radians off horizontal
  s.ball.speed = START_SPEED; s.ball.hits = 0;
  s.ball.vx = Math.cos(ang) * START_SPEED * s.serveDir; s.ball.vy = Math.sin(ang) * START_SPEED;
  s.ball.x = W / 2; s.ball.y = H / 2;
  s.events.push('serve');
}

const KEY_SPEED = 780, FOLLOW_SPEED = 1500;
function movePaddle(p: Paddle, dt: number, maxSpeed: number) {
  const prev = p.y;
  if (p.target !== null) {
    const d = p.target - p.y, step = Math.min(Math.abs(d), maxSpeed * dt);
    p.y += Math.sign(d) * step;
  } else p.y += p.dir * KEY_SPEED * dt;
  p.y = Math.max(p.h / 2, Math.min(H - p.h / 2, p.y));
  p.vy = (p.y - prev) / dt;
}

/** Advance by dt seconds (use small fixed steps, <= 1/120). `speeds` caps how fast each paddle can follow its target. */
export function step(s: Sim, dt: number, rnd: () => number = Math.random, speeds: [number, number] = [FOLLOW_SPEED, FOLLOW_SPEED]) {
  if (s.over) return;
  s.time += dt;
  movePaddle(s.paddles[0], dt, speeds[0]); movePaddle(s.paddles[1], dt, speeds[1]);
  for (const q of s.paddles) {
    const goal = q.fx > 0 ? (q.fxKind === 'big' ? PADDLE_H * 1.6 : PADDLE_H * 0.62) : PADDLE_H;
    if (q.fx > 0) { q.fx -= dt; if (q.fx <= 0) q.fxKind = null; }
    q.h += (goal - q.h) * Math.min(1, dt * 10);
  }
  const b = s.ball;
  if (s.orbsOn && s.serveTimer <= 0) {
    if (s.orb) {
      s.orb.life -= dt; if (s.orb.life <= 0) s.orb = null;
    } else { s.orbTimer -= dt; if (s.orbTimer <= 0) {
      const kinds: OrbKind[] = ['big', 'big', 'small', 'slow'];
      s.orb = { x: 360 + rnd() * 280, y: 110 + rnd() * 380, kind: kinds[Math.floor(rnd() * kinds.length)], life: 9 };
      s.orbTimer = 6 + rnd() * 4; s.events.push('orbspawn');
    } }
    if (s.orb && s.lastHit !== null && Math.hypot(b.x - s.orb.x, b.y - s.orb.y) < BALL_R + ORB_R) {
      const k = s.orb.kind, me = s.lastHit, other = (1 - me) as 0 | 1;
      if (k === 'big') { s.paddles[me].fx = FX_TIME; s.paddles[me].fxKind = 'big'; }
      else if (k === 'small') { s.paddles[other].fx = FX_TIME; s.paddles[other].fxKind = 'small'; }
      else { b.speed = Math.max(START_SPEED, b.speed * 0.7); const m = Math.hypot(b.vx, b.vy) || 1; b.vx *= b.speed / m; b.vy *= b.speed / m; }
      s.events.push(`orb${k}`); s.orb = null;
    }
  }
  if (s.serveTimer > 0) { s.serveTimer -= dt; if (s.serveTimer <= 0) launch(s, rnd); return; }
  b.x += b.vx * dt; b.y += b.vy * dt;
  // walls
  if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); s.events.push('wall'); }
  if (b.y > H - BALL_R) { b.y = H - BALL_R; b.vy = -Math.abs(b.vy); s.events.push('wall'); }
  // rally wall
  if (s.rally && b.vx > 0 && b.x + BALL_R >= WALL_X) { b.x = WALL_X - BALL_R; b.vx = -Math.abs(b.vx); s.events.push('wallhit'); }
  // paddles
  for (let i = 0; i < (s.rally ? 1 : 2); i++) {
    const p = s.paddles[i], px = PADDLE_X[i];
    const movingToward = i === 0 ? b.vx < 0 : b.vx > 0;
    if (!movingToward) continue;
    const front = px + (i === 0 ? PADDLE_W / 2 : -PADDLE_W / 2);
    const crossed = i === 0 ? b.x - BALL_R <= front && b.x + BALL_R >= px - PADDLE_W / 2 : b.x + BALL_R >= front && b.x - BALL_R <= px + PADDLE_W / 2;
    if (crossed && Math.abs(b.y - p.y) <= p.h / 2 + BALL_R * 0.8) {
      const off = Math.max(-1, Math.min(1, (b.y - p.y) / (p.h / 2 + BALL_R)));
      const ang = off * 0.95 + Math.max(-0.35, Math.min(0.35, p.vy / 4000));
      b.hits++; s.rallies++;
      s.longest = Math.max(s.longest, b.hits);
      b.speed = Math.min(MAX_SPEED, b.speed * SPEEDUP);
      const dir = i === 0 ? 1 : -1;
      b.vx = Math.cos(ang) * b.speed * dir; b.vy = Math.sin(ang) * b.speed;
      b.x = i === 0 ? front + BALL_R + 0.5 : front - BALL_R - 0.5;
      s.lastHit = i as 0 | 1;
      s.events.push(`hit${i}`);
    }
  }
  // rally: a miss ends the run (score = s.rallies)
  if (s.rally) {
    if (b.x < -BALL_R) { s.over = true; s.winner = null; s.events.push('rallyend'); }
    return;
  }
  // goals
  if (b.x < -BALL_R || b.x > W + BALL_R) {
    const scorer = b.x > W / 2 ? 0 : 1;
    s.score[scorer]++; s.events.push(`score${scorer}`);
    if (s.score[scorer] >= s.target) { s.over = true; s.winner = scorer as 0 | 1; s.events.push('win'); return; }
    s.serveDir = scorer === 0 ? 1 : -1;      // serve toward the player who just lost the point
    // wait: serveDir 1 sends the ball right, toward player 1; player 0 scored so player 1 receives
    b.vx = 0; b.vy = 0; b.x = W / 2; b.y = H / 2; s.serveTimer = 0.9;
    s.orb = null; s.lastHit = null; s.orbTimer = 5;
    for (const q of s.paddles) { q.fx = 0; q.fxKind = null; }
  }
}

// ---------- bot ----------
const BOT = {
  easy: { think: 0.34, err: 95, speed: 330, lookahead: false },
  medium: { think: 0.16, err: 55, speed: 520, lookahead: true },
  hard: { think: 0.06, err: 16, speed: 760, lookahead: true },
};
export function newBot(level: Level): BotState { return { level, timer: 0, aim: H / 2, err: 0 }; }
export const botSpeed = (b: BotState) => BOT[b.level].speed;

/** Where the ball will cross x = targetX, folding over the top and bottom walls. */
export function predict(b: Ball, targetX: number): number {
  if (b.vx === 0) return b.y;
  const t = (targetX - b.x) / b.vx; if (t < 0) return b.y;
  let y = b.y + b.vy * t;
  const span = H - 2 * BALL_R;
  y = ((y - BALL_R) % (2 * span) + 2 * span) % (2 * span);
  if (y > span) y = 2 * span - y;
  return y + BALL_R;
}
export function botThink(s: Sim, bot: BotState, side: 0 | 1, dt: number, rnd: () => number = Math.random) {
  const cfg = BOT[bot.level]; const p = s.paddles[side];
  bot.timer -= dt;
  if (bot.timer > 0) return;
  bot.timer = cfg.think * (0.8 + rnd() * 0.4);
  const toward = side === 0 ? s.ball.vx < 0 : s.ball.vx > 0;
  if (!toward || s.serveTimer > 0) { bot.aim = H / 2 + (s.ball.y - H / 2) * 0.25; p.target = bot.aim; return; }
  const raw = cfg.lookahead ? predict(s.ball, PADDLE_X[side]) : s.ball.y;
  // aim to hit with an off-centre part of the paddle sometimes to vary angles
  const offset = cfg.lookahead ? (rnd() - 0.5) * PADDLE_H * 0.5 : 0;
  bot.aim = raw + (rnd() * 2 - 1) * cfg.err + offset;
  p.target = bot.aim;
}
