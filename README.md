# City Sandbox

A small open-world city you explore in the browser — walk the streets in
third person while the sun arcs overhead and the street lights flick on at
dusk. No install, no login: open the link and you're walking. This is the
first milestone of a GTA-style sandbox; today the city is empty of traffic,
which is exactly where you come in — the next milestone puts stealable cars
on those roads.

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
| `W` `A` `S` `D` | Move |
| `Shift` (hold) | Sprint |
| `Esc` | Release the mouse |

## What's in Milestone 1

- A generated 5×5-block city: buildings with lit windows, roads with lane
  markings, sidewalks, and three landmarks — a plaza with a fountain, a
  park, and a parking lot (cars arrive in Milestone 2).
- Third-person walking with a simple walk cycle, sprinting, and collision
  so you can't walk through buildings.
- A day/night cycle: one full day takes about 3 minutes — sun position,
  sky colour, dusk glow, stars, street lights and windows that light up.
- Fast loading (a few seconds) with a simple loading indicator.
- A plain-English message if the browser can't display 3D graphics.

## What comes next (Milestone 2)

Stealing and driving cars — walk up to a parked car, press `E`, and drive.

## Tech notes

- Plain static files, no build step — deployable to any static host as-is.
- Built with [three.js](https://threejs.org) (MIT licence, loaded via CDN).
- All city geometry is generated in code; no third-party art assets yet.
