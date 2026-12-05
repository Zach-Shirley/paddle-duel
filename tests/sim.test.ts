import { describe, it, expect } from 'vitest';
import { newSim, step, newBot, botThink, botSpeed, predict, W, H, BALL_R, PADDLE_H, type Sim, type Level } from '../src/sim';

function seeded(seed: number) { let a = seed; return () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }
const DT = 1 / 120;

function runMatch(l0: Level | null, l1: Level | null, seed: number, target = 5, maxSec = 600): Sim {
  const rnd = seeded(seed); const s = newSim(target, seed % 2 ? 1 : -1);
  const b0 = l0 && newBot(l0), b1 = l1 && newBot(l1);
  for (let t = 0; t < maxSec / DT && !s.over; t++) {
    if (b0) botThink(s, b0, 0, DT, rnd); if (b1) botThink(s, b1, 1, DT, rnd);
    step(s, DT, rnd, [b0 ? botSpeed(b0) : 1500, b1 ? botSpeed(b1) : 1500]);
  }
  return s;
}

describe('physics', () => {
  it('serves after the timer and keeps the ball inside the walls', () => {
    const s = newSim(); const rnd = seeded(1);
    for (let i = 0; i < 600; i++) {
      step(s, DT, rnd);
      expect(s.ball.y).toBeGreaterThanOrEqual(BALL_R - 0.01); expect(s.ball.y).toBeLessThanOrEqual(H - BALL_R + 0.01);
    }
    expect(s.events).toContain('serve');
  });
  it('a paddle in the way returns the ball and speeds it up; off-centre hits change the angle', () => {
    const s = newSim(7, -1); const rnd = seeded(2);
    s.serveTimer = 0; s.ball.x = 300; s.ball.y = 300; s.ball.vx = -520; s.ball.vy = 0; s.ball.speed = 520;
    s.paddles[0].y = 300 + PADDLE_H * 0.4;   // ball will strike the paddle's upper part
    for (let i = 0; i < 400 && s.ball.vx < 0; i++) step(s, DT, rnd);
    expect(s.ball.vx).toBeGreaterThan(0);
    expect(s.ball.speed).toBeGreaterThan(520);
    expect(s.ball.vy).toBeLessThan(0);        // struck high on the paddle: heads upward
    expect(s.events).toContain('hit0');
  });
  it('a missed ball scores for the other side and play continues until the target', () => {
    const s = newSim(2, -1); const rnd = seeded(3);
    s.serveTimer = 0; s.ball.x = 300; s.ball.y = 100; s.ball.vx = -520; s.ball.vy = 0;
    s.paddles[0].y = 500;
    for (let i = 0; i < 400 && s.score[1] === 0; i++) step(s, DT, rnd);
    expect(s.score).toEqual([0, 1]);
    expect(s.over).toBe(false);
  });
  it('predict folds off the walls', () => {
    const y = predict({ x: 500, y: 300, vx: 500, vy: 500, speed: 707, hits: 0 }, 900);
    expect(y).toBeGreaterThanOrEqual(BALL_R); expect(y).toBeLessThanOrEqual(H - BALL_R);
  });
});

describe('bots', () => {
  it('every level finishes matches without stalling', { timeout: 120000 }, () => {
    for (const l of ['easy', 'medium', 'hard'] as Level[]) {
      const s = runMatch(l, 'easy', 4, 5, 1200);
      expect(s.over).toBe(true);
    }
  });
  it('hard beats easy, and medium beats easy, from both sides', { timeout: 120000 }, () => {
    for (const [a, b] of [['hard', 'easy'], ['medium', 'easy'], ['hard', 'medium']] as [Level, Level][]) {
      let aw = 0;
      for (let g = 0; g < 6; g++) {
        const s = g % 2 ? runMatch(a, b, 10 + g) : runMatch(b, a, 10 + g);
        if (s.winner === (g % 2 ? 0 : 1)) aw++;
      }
      expect(aw).toBeGreaterThanOrEqual(a === "hard" && b === "medium" ? 3 : 4);
    }
  });
  it('a human-like idle paddle loses to the bot', () => {
    const s = runMatch(null, 'medium', 21, 5, 300);
    expect(s.winner).toBe(1);
  });
  it('constants', () => { expect(W).toBe(1000); });
});

import { newSim as mk, step as stp, ORB_R } from '../src/sim';
describe('surge orbs', () => {
  it('spawns, and a hit ball grows its hitter\'s paddle', () => {
    const s = mk(7, 1, true); const rnd = () => 0.5;
    for (let i = 0; i < 120 * 8 && !s.orb; i++) stp(s, 1 / 120, rnd);
    expect(s.orb).not.toBeNull();
    s.orb!.kind = 'big'; s.lastHit = 0; s.ball.x = s.orb!.x; s.ball.y = s.orb!.y; s.ball.vx = 1; s.ball.vy = 0;
    stp(s, 1 / 120, rnd);
    expect(s.orb).toBeNull(); expect(s.paddles[0].fxKind).toBe('big');
    for (let i = 0; i < 60; i++) stp(s, 1 / 120, rnd);
    expect(s.paddles[0].h).toBeGreaterThan(110);
    void ORB_R;
  });
  it('stays off when disabled', () => {
    const s = mk(7, 1, false);
    for (let i = 0; i < 120 * 20; i++) stp(s, 1 / 120);
    expect(s.orb).toBeNull();
  });
});

describe('rally mode', () => {
  it('the wall reflects the ball back toward the player', () => {
    const s = newSim(7, 1, false, true); const rnd = seeded(3);
    s.serveTimer = 0; s.ball.x = 900; s.ball.y = 300; s.ball.vx = 520; s.ball.vy = 0;
    for (let i = 0; i < 60 && s.ball.vx > 0; i++) step(s, DT, rnd);
    expect(s.ball.vx).toBeLessThan(0); expect(s.events).toContain('wallhit'); expect(s.over).toBe(false);
  });
  it('each return counts and speeds the ball up', () => {
    const s = newSim(7, 1, false, true); const rnd = seeded(4);
    s.serveTimer = 0; s.ball.x = 200; s.ball.y = 300; s.ball.vx = -520; s.ball.vy = 0; s.ball.speed = 520; s.paddles[0].y = 300;
    for (let i = 0; i < 300 && s.rallies === 0; i++) step(s, DT, rnd);
    expect(s.rallies).toBe(1); expect(s.ball.speed).toBeGreaterThan(520); expect(s.ball.vx).toBeGreaterThan(0);
  });
  it('a miss ends the run and keeps the score', () => {
    const s = newSim(7, 1, false, true); const rnd = seeded(5);
    s.serveTimer = 0; s.rallies = 4; s.ball.x = 200; s.ball.y = 100; s.ball.vx = -520; s.ball.vy = 0; s.paddles[0].y = 500;
    for (let i = 0; i < 400 && !s.over; i++) step(s, DT, rnd);
    expect(s.over).toBe(true); expect(s.rallies).toBe(4); expect(s.events).toContain('rallyend');
  });
});
