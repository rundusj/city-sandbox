# City Sandbox — Design Document

**Status**: Approved · **Date**: 2026-12-17 · **Pivoted**: 2026-12-22 → **Grand Delivery Ashley** (see Pivot section at the end) · **Repo codename**: `city-sandbox`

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

---

## PIVOT — 2026-12-22 (owner decision, creative authority delegated to the agent)

The game pivots from a neutral GTA-style sandbox to **Grand Delivery Ashley** — an
Ashley-branded furniture-delivery game. All Milestone 1 + 2 systems (city, player,
cars, driving model, camera, day/night, collision grid) are retained unchanged —
nothing built is discarded. This section supersedes the milestone table above.

**The new loop**: get the Ashley delivery truck → drive it to the Ashley HomeStore
loading dock → load furniture (visible stacked in the truck bed) → deliver to
marked homes across the city → return to the store for the next load. Endless
delivery shifts, count-based satisfaction. "Raiding the store" = loading furniture
at the dock — comedic and wholesome, nothing criminal.

**Branding — heavy by explicit request**: Ashley yellow (~#F6BE00) on near-black;
giant yellow ASHLEY wordmark signage on the store; truck livery reading
"Ashley Home Delivery"; title screen **GRAND DELIVERY ASHLEY**; Ashley-yellow HUD
objective banner and delivery counter; the driver character recolored into an
Ashley uniform (dark polo, yellow cap). All marks rendered in-engine (canvas
textures / HTML overlay) — no external logo assets. README carries a one-line
"unofficial fan project, not affiliated with Ashley Furniture Industries" note;
the game stays private and non-commercial.

**Superseding milestones**:
| # | Milestone | Content |
|---|---|---|
| 3a | The Store & The Truck | Ashley HomeStore big-box building + signage on block (3,3); Ashley box truck as a new vehicle class with its own heavy-truck driving profile; title screen rebrand; HUD objective banner + delivery counter |
| 3b | The Delivery Loop | Loading-dock state machine, procedural furniture meshes visible in the truck bed, home delivery beacons with distance readout, deliver-with-E, endless shift loop |
| 4 | Living city | Pedestrians, ambient traffic, borrowable traffic cars (carried over from the prior plan) |
| 5 | Polish pass | Audio, minimap, tuning from owner feedback |

**Decision log #12**: Pivot to the Ashley delivery theme — alternatives: keep the
neutral sandbox; generic unbranded courier theme. Why chosen: owner's direct
request with delegated judgment; it converts the free sandbox into a purposeful
gameplay loop at near-zero engine cost (every system reused); the branding gives
the game identity the neutral version never had. Anti-goal noted: crime framing
is deliberately removed.

**Decision log #13**: Title screen ships early (pulled forward from milestone 4)
— rebranding mid-pivot without a title screen would leave the game nameless in
its biggest identity change.

---

## EXPANSION — 2026-12-22: ASHLEYCRAFT — The World of Ashley (owner's master direction)

The owner supplied a full creative brief: a living, explorable Ashley universe —
Minecraft-inspired voxel energy, unmistakably Ashley. Grand Delivery Ashley is
NOT discarded: the delivery loop becomes the founding gameplay inside the
growing world, and everything built keeps working while districts rise around it.

**Identity change**: primary **Ashley orange #F68C2C**, secondary **charcoal
#363534**, accents white / warm wood / glass / steel. Orange supersedes the
yellow accent across title, gate, HUD, signage, truck livery and beacons.

**Planned districts** (owner's table, verbatim intent): One Ashley Plaza (HQ
tower) · Arcadia Origins (Founder's Workshop, sawmill) · Wanek Way (Legacy
Hall) · Factory District (manufacturing) · Distribution Valley (DC) · Retail
Row (the store — our HomeStore grows into this) · Outlet Alley · Dreamland
(Hope to Dream Pavilion) · Innovation Island (AI & Technology) · Domination
Mountain (summit hall) · Angels Park · Logistics Loop (trucking terminal).

**Signature attractions**: Giant Recliner (climbable, lever → secret passage) ·
Sofa Speedway · Distribution Maze · 1982 Portal · Domination Tower (rooftop:
GOOD IS NEVER GOOD ENOUGH) · Legacy Systems Dungeon.

**Easter eggs**: 1945 block · 1982 golden key · hidden Ashley A symbols · One
Ashley Way sign · Sunrise newspaper stand · Angels donation tree · Hope to
Dream chest · AshleyOS control room · AshleyCode terminal · secret executive
conference room. Billboards and joke signs: verbatim from the owner's brief.

**Phased build order (agent's judgment, joy-per-effort)**:
| Phase | Content |
|---|---|
| W1 | Rebrand to ASHLEYCRAFT + orange identity; highway billboard campaign (8 slogans verbatim); joke signs (10 verbatim); department plaques (6); One Ashley Way street sign; WELCOME TO ASHLEY WORLD gateway |
| W2 | District landmarks around the grid: One Ashley Plaza HQ, Wanek Legacy Hall, Manufacturing Plant, Distribution Center, Outlet, Hope to Dream Pavilion, Angels Park, Trucking Terminal |
| W3 | Signature attractions: Giant Recliner (climbable + lever + passage), Domination Tower, 1982 Portal, small easter eggs (1945 block, golden key, hidden A's, donation tree, treasure chest, AshleyCode terminal) |
| W4 | Terrain expansion: Wisconsin hills, forests, river, highway loop — the districts get land to breathe |
| W5 | Activity layer: Sofa Speedway, Distribution Maze, Legacy Dungeon, plus the living-city NPCs (employees, shoppers) from the old Milestone 4 |

**Decision log #15**: Adopt ASHLEYCRAFT as the umbrella vision; delivery loop
is founding gameplay, not a discard. Alternatives: rebuild from scratch as a
voxel game (rejected — throws away a verified engine and loop); keep the
delivery game and treat the brief as PR only (rejected — the brief describes a
world to explore, and the engine can grow into it). Build order chosen by
joy-per-effort: signage and identity first (immediate world-transformation at
low risk), landmarks next, attractions, then terrain and activities.
**Decision log #16**: Palette shifts yellow → orange #F68C2C (owner's visual
identity table supersedes the earlier yellow accent).

**Decision log #14**: Richard, the wandering executive performer — the fifth
leadership caricature (the sandy-haired Operator once parked on the lot)
leaves the store and becomes the city's wandering performer, turning up at
curated spots all over the map (plaza, park, lot apron, store corners, wide
sidewalk corners) to dance, breathe fire, do jumping jacks and spin. Purely
decorative cameo: no interaction, no collision; he relocates every 20–35 s.

## Open questions

- ~~Final name and theme~~ — **resolved by the pivot**: Grand Delivery Ashley.
