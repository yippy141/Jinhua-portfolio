# Phase 2 · Continuous spatial ocean

The English and Simplified Chinese labs open on a moving sea at low sun. **Dive in** takes the same camera through a wave and down to a kelp-lined shelf. Four project organisms occupy the water column. The complete, server-rendered project index sits below the scene.

Branch `feat/sea-of-consciousness-v3`. Phase 1 remains at `e3c6c2e61b86370a58426a73c845676893ad83f7`. The historical stash remains at `f77e6c6afabfe29a484d1bb28172cb0c04b7b1f6`. The implementation is in the working tree for visual review.

## Open the lab

In a Terminal window, run these two lines and leave the window open while reviewing.

```sh
cd /Users/jinhuayip/Developer/jinhua-portfolio
npm run dev -- --hostname localhost --port 3045
```

| Destination | Local address |
| --- | --- |
| English ocean | [http://localhost:3045/lab/ocean](http://localhost:3045/lab/ocean) |
| Simplified Chinese ocean | [http://localhost:3045/zh/lab/ocean](http://localhost:3045/zh/lab/ocean) |
| Direct project index | [http://localhost:3045/lab/ocean#ocean-index](http://localhost:3045/lab/ocean#ocean-index) |
| Existing globe and Phase 1 dive | [http://localhost:3045/?intro=force](http://localhost:3045/?intro=force) |

The lab uses procedural materials and local editorial records. It requires no Mapbox token. Both pages set `noindex, nofollow`. The sitemap and public navigation continue to list the existing destinations. The new exact proxy matcher sends English ocean requests through the same locale middleware as the rest of the portfolio. The older `/lab/sea-intro` spike keeps its separate layout.

## What to try

1. Watch a crest against the horizon before choosing **Dive in**. During entry, watch a project or the kelp through the lower part of the view as the underside of the wave moves overhead.
2. At rest, compare IR Worldview's near bell with PSII farther along the shelf. Drag to look, then scroll down to swim forward or up to move back. Small cursor movements shift the view slightly. Select a project by its label or the bell immediately below it. **Project index** jumps directly to all nine editorial records.
3. With the scene focused, use W/S or up/down to swim, A/D to move sideways, left/right to turn, and R to recenter. On touch screens, drag the scene and tap **Forward** or **Back**. The controls act inside the scene. **Recenter** restores the arrival pose.
4. Open **Lab**. Switch **Project form** between **Jellyfish** and **Pearl** while holding the viewpoint. Compare wave height and water clarity, replay the dive or enter directly underwater. The panel reports frame intervals, draw calls, triangles and current pixel ratio. **Pause motion** holds the ambient clock while retaining deliberate camera input.
5. With Reduce Motion enabled, the page opens as a reading index. JavaScript-disabled visitors receive the index in the original HTML. The index is also available if a graphics context cannot start or is lost.

## Review evidence

| Scene | Stills | Motion |
| --- | --- | --- |
| Approach, immediate contact, air bubbles and settlement | [Four entry frames](review/phase-2/crossing.jpg) | [Desktop dive](review/phase-2/dive.webm) |
| Forward, backward, passing a thought and approaching IR Worldview | [Four exploration frames](review/phase-2/exploration.jpg) | [Swim out, return, then approach IR Worldview](review/phase-2/swim.webm) |
| Two treatments at the arrival viewpoint | [Jellyfish](review/phase-2/jellyfish.jpg) · [Pearls](review/phase-2/pearls.jpg) | |
| 390 × 844 portrait composition | [Portrait frame](review/phase-2/phone.jpg) | [Portrait dive](review/phase-2/phone.webm) |

These are **offscreen scene renders**. The review harness mounted the lab's R3F components, stepped their actual camera, simulation and material updates, and rasterized the resulting geometry, uniforms and matrices with ANGLE OpenGL ES and SwiftShader. Text uses the computed label projections with a substitute review serif. The browser's HTML controls and CSS typography are outside these captures. The clips sample every third simulated 60 Hz frame and play at 20 frames per second.

The first visual pass exposed a dark plate at contact, equally bright bubble rims and a sky coverage defect. The revised surface transmits more of the scene within two metres of the eye. Fewer, smaller bubbles break at the contact point, and a directional sky backdrop covers the viewport. A further pass corrected the transparent drawing order so a distant wave cannot paint over a nearer jellyfish. Edge labels stay measurable while hidden, and the camera floor follows the raised western shelf.

## Choreography and composition

- The camera starts at `(0, 3.4, 12.4)` and reaches `(0, -4.8, 3.8)` in **1.86 seconds**. A cubic Hermite curve sets position and arrival velocity. Exploration inherits the pose and the terminal velocity of `(0, -0.22, -0.42)` world units per second. Water resistance dissipates it. The roll stays level.
- The surface is a two-sided, displaced mesh. Four travelling waves control geometry and collision height. Finer ripples perturb reflection and transmission. The grid is denser around the approach and expands toward the horizon. An expanding local disturbance and a small world-space air burst originate at contact. The descent crossed a crest at 0.77 s in the fixed-clock capture. A visitor who waits on the moving surface meets a different part of the swell.
- The shelf has a continuous height field, sand ripples, moving caustic patterns, bent kelp blades and faint light shafts. Direction, depth and distance affect the water colour. Grounded vegetation supplies a scale reference while the camera moves between the organisms.
- The four spatial entities use the available IR Worldview, PSII, Private Influence and Writing records. Slugs fix their locations independently of the index order. The rest of the records retain their current titles and statuses in the index. Seven curated thoughts occupy different positions, including Orca, Blue whale and Megaptera novaeangliae. The Chinese lab translates common names and retains scientific names.
- **Jellyfish is the default.** The ribbed translucent bell, folded inner arms and fine trails have different silhouettes from above and below. Pearls reuse the anchors, tethers, label projection and selection logic, with a shorter profile and a layered nacre material.
- Nearby snow, ambient bubbles and thoughts acquire a small outward velocity and recover towards moving tethers. Projects yield within a camera exclusion zone and hold still under focus or hover. A maximum simulation step of 1/24 second limits impulses after a stall. Rendering suspends when the document is hidden or the viewport has scrolled off the scene.
- **Proposed homepage palette exception for review.** Use warm low-sun reflections, slate blue at depth, muted olive kelp and ivory nacre in the rendered ocean. The lab's controls and project index use the existing site typography and UI tokens. Adoption of these scene colours on the homepage is an owner decision.

## Files

| Path | Responsibility |
| --- | --- |
| `proxy.ts`, `app/[locale]/lab/ocean/page.tsx` | Exact route match, locale resolution, metadata, localized data selection and server-rendered project links. |
| `components/ocean-lab/config.ts`, `copy.ts` | Typed timing, bounds, anchor maps, seeded placement, treatment defaults and bilingual interface text. |
| `lab.tsx`, `ocean.module.css` in the lab component directory | Visitor controls, native links, capability and motion preferences, error recovery and the collapsed lab panel. |
| `scene.tsx`, `camera.tsx`, `dynamics.ts` | Persistent scene and active perspective camera, scoped input, dive sampling, collision clearance, tethers, renderer lifecycle and instrumentation. |
| `water-math.ts`, `environment.tsx`, `habitat.tsx` | Shared wave and shelf equations, sky, optical surface, seabed, kelp and shafts. |
| `organisms.tsx`, `plankton.tsx`, `projections.tsx` | Shared organic geometry, particle buffers, thought motion, label placement and overlap suppression. |
| `tests/ocean-lab-review.mjs` | Browser interaction, recording, link and fallback checks for a running local site. |
| `docs/sea-v3/review/phase-2/` | Review images and clips. |

## Validation and limits

| Check | Result |
| --- | --- |
| Localization, TypeScript and scoped ESLint | Passed. The browser review script also passed Node's syntax check. |
| Repository-wide ESLint | Identical output before and after. Six existing errors in the two reference JSX files under `design-source/`, plus 270 existing warnings. |
| Production build | Blocked fetching the existing Libre Franklin and Spectral assets from Google Fonts. Font configuration was preserved. |
| Routing and HTML | In-process checks executed the real proxy and sitemap. Both lab pages rendered all nine localized links and returned noindex metadata. Home and IR Worldview detail components rendered in both locales with their expected heading, video markup and links. The component harness supplied the locale messages and router context. |
| Simulation | Verified curve endpoints and terminal derivative, maximum step, escape from exact overlap, tether recovery, pause, forward/back travel, keyboard turn, project approach and direct entry. Compiled and rendered both surface sides and both entity materials. |
| Browser and geography | The environment denied the local HTTP listener and headless browser launch. The in-app browser also declined a local file URL. Live pointer/touch selection, browser focus, actual CJK typography, video playback, graphics context loss and tab suspension still need an end-to-end run. Mapbox satellite imagery and globe interaction have no new visual verification. |

**Performance.** The capture machine was an eight-core Apple M1 Pro MacBook Pro running macOS 26.5.1. The table measures synchronous offscreen draw submission through pixel readback on the software renderer, after five warm-up samples. The harness excludes image encoding and text compositing from these numbers. Native browser frame intervals, GPU presentation, physical phone performance and Safari remain unmeasured.

| Software-rendered viewport | Samples | p50 | p95 | Longest | Samples over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1000 × 650, entry and exploration | 122 | 31.8 ms | 36.9 ms | 40.6 ms | 0 |
| 390 × 844, entry and settlement | 56 | 17.3 ms | 18.4 ms | 18.8 ms | 0 |

At the jellyfish viewpoint the desktop scene contained 154,152 mesh triangles and 659 point slots. The compact scene contained 101,032 triangles and 359 point slots. The browser caps DPR at 1.65 or 1.25 according to viewport width and adjusts it down to 0.75 under sustained slow frames. For an end-to-end measurement the review script times eight seconds of browser animation callbacks in a separate context before recording. With the local server running, this command uses the Playwright Core installation and matching encoder found on the review machine.

```sh
BASE_URL=http://localhost:3045 PLAYWRIGHT_CORE="$HOME/.npm/_npx/705bc6b22212b352/node_modules/playwright-core" node tests/ocean-lab-review.mjs
```

**Visual limitations.** The most convincing depth cue is the different apparent motion of the near bell, distant projects and planted shelf. Grazing reflections can still look metallic, particularly in the tall composition. The pearl treatment is quieter and can read as a pale stone at distance. Fine tentacles can shimmer at low DPR. The projected text avoids other labels and nearby bells, but does not test visibility against individual kelp blades. The shelf uses procedural caustics and the crossing uses approximate transmission.

## Later homepage handoff

Keep the existing Mapbox geographic flight and destination preparation. Near the end of that flight, warm the ocean renderer, align its horizon, heading and lighting to the final map view, and transfer ownership only after the ocean has painted a complete surface frame. Run the short crossing and interactive depths in that renderer, then retire Mapbox for the underwater session. Retain the current HTML reading path for reduced motion, graphics failure and direct project links. A later integration pass should add versioned viewpoint restoration on return from a project and verify the geographic alignment with permitted satellite imagery.

**Proposed commit message**

`feat(sea): prototype a continuous spatial ocean in the localized lab`
