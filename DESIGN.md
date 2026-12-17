# City Sandbox — Design Document

**Status**: Approved · **Date**: 2026-12-17 · **Working codename**: `city-sandbox` (final name chosen at milestone 4)

A browser-playable, low-poly, GTA-style open-world sandbox. Josh makes every product
decision and learns how games are built; the AI agent writes all code.

---

## Understanding summary

- **What**: A small 3D open-world sandbox in the GTA mold — a low-poly city explored on foot and by stolen car. Original name, art, and characters (Rockstar's IP is off-limits; gameplay style is not).
- **Why**: Josh's vehicle for learning game development. No prior dev skills; the agent writes code, Josh decides.
- **Who plays**: Josh first, then friends — anyone with a browser and a link.
- **Version 1 core**: Walk a living city (pedestrians, ambient traffic, day/night), steal any car, drive it.
- **Platform**: Browser, instant-play link, no install, no login.
- **Style**: Low-poly with free asset packs.

## Non-goals for v1

Police/wanted system · missions · weapons/combat · multiplayer · mobile · money/shops · audio · save system · custom-made art.

These are roadmap items, not omissions.

## Assumptions

- Played on a Windows PC with keyboard + mouse (WASD, mouse look, Shift sprint, E enter/exit).
- Target: smooth framerate on an ordinary mid-range laptop; graphics kept modest to guarantee it.
- No accounts, no data storage, runs entirely client-side in the browser tab.
- Small milestones, each ending in a playable link; Josh never reads code unless he wants to.
- All tooling and assets are free; only permissively-licensed asset packs are used, credited in-game.

## Final design

### Architecture
One static web page, three layers:
1. **Stage** — WebGL renderer, camera, sun/sky lighting; redraws ~60 fps.
2. **World** — city geometry and assets, loaded once at page load (seconds).
3. **Simulation** — independent systems ticking each frame: player, cars, pedestrians, camera, day/night. Systems share state through simple, explicit data — no cross-dependencies. Adding police later = adding one system.

**Failure handling**: no WebGL or failed asset download ⇒ plain-English message, never a black screen.

### The city
Procedurally generated grid (~5×5 blocks): buildings per block, roads between, sidewalks on edges. Free low-poly packs (Quaternius/Kenney-class) provide buildings, props, cars, and the player character. A few landmarks — plaza, park, parking lot with stealable cars near spawn. Mild distance fog hides the world edge and adds mood.

### Player (on foot)
Third-person camera behind the character. WASD + mouse orbit + Shift sprint. Basic walk cycle. No health/combat in v1.

### Stealing & driving
Walk near a car → "Press E" prompt → camera swings behind car, driving begins. Parked cars freely stealable; slow traffic cars jackable (driver exits and walks off). E exits; cars persist where abandoned. Generous parking lot near spawn ⇒ first theft within seconds. Arcade driving physics from a proven library (Rapier/Cannon-class), tuned for fun over realism: quick acceleration, slidey corners, forgiving. Buildings stop the car with a small camera shake; car-to-car makes the other car swerve and react; pedestrians dodge and scatter. No gore.

### Living city
Pedestrians walk sidewalk loops and scatter from oncoming cars. Ambient traffic flows in lanes, pauses at intersections, reacts when blocked. Slow day/night cycle (a few minutes per full day): sun position, sky color, street lights.

### Milestones
| # | Milestone | Playable result |
|---|---|---|
| 1 | City to walk | Generated city, third-person movement, day/night begins |
| 2 | First theft | Steal parked cars, drive, collide. The GTA moment |
| 3 | Life support | Pedestrians, ambient traffic, full living city |
| 4 | Title & polish | Loading screen, minimap, title screen with chosen name, performance tuning |

### Hosting & quality gates
- Free static hosting (agent-managed); same link serves the newest milestone. Setup may need one login from Josh.
- Gates before any milestone is shown: zero console errors in a real browser, smooth framerate on ordinary hardware, load time in seconds.
- Code in version control; every change reversible; nothing can be lost.

### Learning layer
Each milestone ships with a plain-language explanation of the concepts behind it (game loop, systems separation, physics tuning). No code reading required.

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| Scope creep (exciting ideas get pulled into v1) | Milestones frozen; new ideas go to a roadmap list, not the sprint |
| Poor performance on modest laptops | Hard city-size cap, low-poly assets, fog; 60 fps is a gate, not a hope |
| Asset licensing mistakes | Only permissive licenses (CC0/MIT-class); credits in-game |
| Driving feel disappoints | Proven physics library tuned early in milestone 2, before anything builds on it |
| Browser compatibility issues | Target modern Chrome/Edge; graceful failure message elsewhere |
| Hosting disruption | Pure static site — redeployable anywhere in minutes |

## Decision log

| # | Decision | Alternatives considered | Why chosen |
|---|---|---|---|
| 1 | Small 3D sandbox | 2D top-down (GTA 1 style); full GTA scale | Full scale infeasible for any individual; 3D gives the real GTA feel |
| 2 | Purpose: learning by building | Personal fun; monetizable product | Josh's stated goal; game is the textbook |
| 3 | Platform: browser | Windows app; phone/tablet | Instant play, fastest iteration, zero install; mobile too costly for 3D |
| 4 | v1 core: steal/drive + living city | Police first; missions first | The signature GTA loop; police/missions are versions 2+ |
| 5 | Low-poly visual style | Realistic-ish; blocky/minimal | Free assets everywhere, fast in browser, charming not cheap |
| 6 | Web-native 3D stack (Three.js-class) | Godot web export; Unity WebGL | Only approach where instant-link play is effortless; no heavyweight tooling |
| 7 | Procedural city from free packs | Hand-modeled city | Speed, cohesion, no art pipeline needed |
| 8 | Milestone delivery, playable link each time | One big-bang release | Learning loop and visible progress demand it |
| 9 | No audio in v1 | Include sound effects | Keep v1 focused; audio is a later polish pass |
| 10 | Name/theme chosen at milestone 4 | Decide up front | Choose once the game's personality is visible |
| 11 | Arcade driving: kinematic model, no physics engine (milestone 2) | Rapier/Cannon-class physics library as first written in the design; full rigid-body simulation | Keeps the instant-load promise — no new dependency or WASM download; car collision reuses the existing AABB grid the player already uses; the tuning the design asks for (quick acceleration, slidey corners, forgiving) is exactly what a kinematic model does well; a physics engine can still be swapped in later behind the same interface if crash feel ever demands it |

## Open questions

- Final **name and theme** of the game (agent to bring a shortlist at milestone 4).

## Roadmap (post-v1, unprioritized)

Wanted-level/police system · missions · audio · save system · gamepad support · more districts · interior locations · car contact shoves the player aside.
