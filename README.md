# City Sandbox

A small open-world city you explore in the browser — walk the streets, then
steal a parked car and drive it. No install, no login: open the link and
you're playing. This is the second milestone of a GTA-style sandbox; the
city is still empty of other people, which is exactly what the next
milestone brings.

## Run it locally

You need [Node.js](https://nodejs.org) and an internet connection (the 3D
engine loads from a CDN).

```bash
node serve.mjs
```

Then open **http://localhost:8080** in Chrome or Edge.

(If you prefer, `npx serve .` works too on machines where the npm registry
is reachable.)

## Controls

| Key | Action |
|---|---|
| Click the screen | Capture the mouse (look around) |
| `W` `A` `S` `D` | Walk (on foot) |
| `Shift` (hold) | Sprint |
| `E` | Get into a nearby parked car / get out (when stopped) |
| `W` / `S` (driving) | Accelerate / brake and reverse |
| `A` / `D` (driving) | Steer |
| `Space` (driving) | Handbrake |
| `Esc` | Release the mouse |

## What's in Milestone 2 (current)

- Steal parked cars: nine low-poly cars sit in the parking lot's bays near
  spawn. Walk up to one and press `E` — your character gets in and the
  camera swings behind the wheel.
- Arcade driving: quick off the line, speed-sensitive steering so it can't
  pirouette at full tilt, a gentle drift through fast corners, and a
  handbrake for slidey stops. Hard hits against buildings shake the camera.
- Cars are solid: they bump and shove each other out of the way, and you
  can't walk through the ones left parked.
- Cars persist: get out and the car stays exactly where you left it,
  pointing the way you left it.

## Carried over from Milestone 1

- A generated 5×5-block city: buildings with lit windows, roads with lane
  markings, sidewalks, and three landmarks — a plaza with a fountain, a
  park, and the parking lot.
- Third-person walking with a simple walk cycle, sprinting, and collision
  so you can't walk through buildings.
- A day/night cycle: one full day takes about 3 minutes — sun position,
  sky colour, dusk glow, stars, street lights and windows that light up.
- Fast loading (a few seconds) with a simple loading indicator.
- A plain-English message if the browser can't display 3D graphics.

## What comes next (Milestone 3)

The living city: pedestrians strolling the sidewalks and ambient traffic
flowing through the streets.

## Tech notes

- Plain static files, no build step — deployable to any static host as-is.
- Built with [three.js](https://threejs.org) (MIT licence, loaded via CDN).
- All geometry is generated in code; no third-party art assets yet.
- Driving is a hand-tuned kinematic model, not a physics engine — see
  decision #11 in DESIGN.md.
