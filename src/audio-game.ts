import { initAudio, sfx, tone, noise, mtof } from './audio';

// Original synthwave-ish loop: driving minor progression, plucky arpeggio, sparse lead.
initAudio('afterglow', {
  bpm: 112,
  chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
  lead: [[0, 0, 81, 0, 0, 76, 0, 0], [0, 0, 77, 0, 81, 0, 0, 72], [0, 0, 79, 0, 0, 84, 0, 79], [0, 74, 0, 0, 79, 0, 71, 0]],
  wave: 'sawtooth',
  vol: 0.2,
});
export type Fx = 'hit' | 'hitfast' | 'wall' | 'score' | 'lose' | 'win' | 'serve' | 'click' | 'orb' | 'pick';
export function play(k: Fx, pitch = 0) {
  sfx(t => {
    switch (k) {
      case 'hit': tone(t, 420 + pitch * 4, 0.16, 0.09, 'square', 260 + pitch * 2); noise(t, 0.05, 0.04, 3200); break;
      case 'hitfast': tone(t, 640 + pitch * 4, 0.16, 0.09, 'square', 380); noise(t, 0.08, 0.05, 4200); break;
      case 'wall': tone(t, 220, 0.1, 0.06, 'triangle', 160); break;
      case 'score': [64, 67, 71].forEach((m, i) => tone(t + i * 0.07, mtof(m), 0.1, 0.3, 'triangle')); break;
      case 'lose': [60, 56, 52].forEach((m, i) => tone(t + i * 0.1, mtof(m), 0.1, 0.4, 'sawtooth')); break;
      case 'win': [64, 67, 71, 76, 79, 83].forEach((m, i) => tone(t + i * 0.09, mtof(m), 0.1, 0.6, 'triangle')); break;
      case 'serve': tone(t, 300, 0.05, 0.08, 'sine', 600); break;
      case 'orb': tone(t, 880, 0.06, 0.12, 'sine', 1320); tone(t + 0.08, 1320, 0.05, 0.12, 'sine'); break;
      case 'pick': [72, 76, 79, 84].forEach((m, i) => tone(t + i * 0.05, mtof(m), 0.09, 0.25, 'triangle')); break;
      case 'click': tone(t, 880, 0.05, 0.05, 'sine'); break;
    }
  });
}
export { unlock, getPrefs, setMusic, setSfx } from './audio';
