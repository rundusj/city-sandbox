# ASHLEYCRAFT: The World of Ashley

An Ashley-branded open-world game in the browser — walk a low-poly city,
get in your Ashley delivery truck at the HomeStore loading dock, and drive.
No install, no login: open the link and you're playing.

> Unofficial fan project — not affiliated with Ashley Furniture Industries.

Access is by shift code — share the code itself, or a `?key=<shift code>` link.
Wrong codes are rate-limited: 3 tries within 5 minutes locks the gate for
15 minutes.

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
| START SHIFT | Begin (captures the mouse) |
| Click the screen | Capture the mouse (look around) |
| `W` `A` `S` `D` | Walk (on foot) |
| `Shift` (hold) | Sprint |
| `E` | Get into a nearby vehicle / get out (when stopped) |
| `W` / `S` (driving) | Accelerate / brake and reverse |
| `A` / `D` (driving) | Steer |
| `Space` (driving) | Handbrake |
| `Esc` | Release the mouse |

## What's new in the World of Ashley (W1)

- **The ASHLEYCRAFT rebrand**: the game's identity is now orange (#F68C2C)
  on charcoal — title screen, gate, HUD, store signage, truck livery,
  delivery beacons and the driver's cap.
- **The highway billboard campaign**: eight slogans on big two-sided pylons
  around the perimeter ring — WELCOME TO ASHLEY WORLD, THIS IS HOME., GOOD
  IS NEVER GOOD ENOUGH., ONE ASHLEY. ONE WORLD., BUILD BIG. DREAM BIGGER.,
  YOUR NEXT ADVENTURE IS FURNISHED., CAUTION: FURNITURE EMPIRE AHEAD, and
  YOU CAN'T SPELL FURNITURE WITHOUT FUN. Each lights up at dusk.
- **Workplace humour**: ten joke signs mounted around town — from
  ANOTHER MEETING COULD HAVE BEEN AN EMAIL by the plaza to NO PARKING.
  TODD'S SPOT. (painted reserved bay included) at the parking lot.
- **Six department plaques** foreshadowing the districts to come: Product
  Kingdom, Finance Fortress, HR Village, The IT Dungeon, The Data Mine and
  Operations Central.
- **One Ashley Way**: a proper street signpost beside spawn and the
  WELCOME TO ASHLEY WORLD gateway arch over the main road north of spawn.

## What's in Milestone 3a (current)

- The Ashley HomeStore: a big-box furniture store on the city's east side
  with a giant glowing ASHLEY sign, storefront glass and a loading dock on
  its west side — where your delivery truck waits, facing out for an easy
  pull onto the road.
- The Ashley delivery truck: a proper box truck with "Ashley Home Delivery"
  livery on both sides and six wheels. It drives like a truck — sluggish
  off the line, ~11.5 top speed, a wide turning circle and planted grip —
  while every parked car keeps its original quick, slidey feel.
- Title screen rebrand: **ASHLEYCRAFT — The World of Ashley** on charcoal
  with a big orange START SHIFT button.
- HUD shell: an objective banner up top and a DELIVERIES counter — the
  stage for the delivery loop arriving in the next update.
- Driver uniform: dark navy jacket and an orange company cap.
- You might spot the wandering executive performing around the city — dancing,
  breathing fire, and other acts — turning up in new places as you deliver.

## Carried over from Milestones 1–2

- A generated 5×5-block city: buildings with lit windows, roads with lane
  markings, sidewalks, and landmarks — a plaza with a fountain, a park, and
  the parking lot.
- Nine stealable parked cars in the lot near spawn: walk up, press `E`, and
  the camera swings behind the wheel.
- Arcade driving: quick off the line, speed-sensitive steering, a gentle
  drift through fast corners, a handbrake, and camera shake on hard hits.
- Cars are solid: they bump and shove each other out of the way, and you
  can't walk through the ones left parked. Cars persist where abandoned.
- Third-person walking with a simple walk cycle, sprinting, and collision.
- A day/night cycle: one full day takes about 3 minutes — sun position,
  sky colour, dusk glow, stars, street lights, windows and the HomeStore
  sign that lights up at dusk.
- Fast loading (a few seconds) with a themed loading indicator.
- A plain-English message if the browser can't display 3D graphics.

## What comes next (Milestone 3b)

The delivery loop: load furniture at the HomeStore dock, see it stacked in
the truck bed, follow delivery beacons to homes across the city, deliver
with `E`, and return for the next load.

## Tech notes

- Plain static files, no build step — deployable to any static host as-is.
- Built with [three.js](https://threejs.org) (MIT licence, loaded via CDN).
- All geometry and branding (wordmarks, livery) are generated in code via
  canvas textures; no third-party art assets.
- Driving is a hand-tuned kinematic model, not a physics engine — see
  decision #11 in DESIGN.md. Vehicles differ through per-vehicle driving
  profiles (the car vs. the heavy delivery truck).
