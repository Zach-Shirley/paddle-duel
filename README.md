# Afterglow Paddle Duel

**Status: Finished (v1.0, December 2026).** Playable on desktop and phones, installable, plays offline.

A neon paddle duel where everything leaves a glow: the ball, the paddles, every hit. Play a bot at three levels, or two players on one keyboard or one touchscreen. The field turns to portrait on phones.

**Play:** https://zach-shirley.github.io/paddle-duel/ · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Afterglow on a phone](docs/screenshot.png)

## Rules and feel

- First to 5, 7 or 11. The ball speeds up with every hit (up to a cap); hitting with the paddle's edge sends it at a sharper angle, and a moving paddle adds spin to the return.
- Bots: **Easy** (slow, follows the ball), **Medium** (predicts wall bounces, makes mistakes), **Hard** (quick, accurate, still beatable at top ball speed).

## Controls

- vs Bot: W / S or ↑ / ↓, or drag anywhere with a finger or the mouse.
- 2 Players, one keyboard: left W / S, right ↑ / ↓.
- 2 Players, one touchscreen: each player drags on their half of the field (multi-touch).
- P or Esc pauses.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5631
npm test
npm run build      # base "/"
BASE_PATH=/play/paddle-duel/ npm run build
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. The service worker uses relative URLs, so the same build works at `/` and under `/play/paddle-duel/` (how the Foundry Arcade hub hosts it). Music and sounds are synthesised in the browser: no audio files.

## Tech

Vite + TypeScript, canvas rendering, no runtime dependencies. The physics and bots live in a pure, fixed-timestep simulation (`src/sim.ts`) covered by tests: wall and paddle bounces, scoring, bot prediction, and bots beating weaker bots.

## License

All rights reserved; source is public to read.
