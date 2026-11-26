# Phase 1 · Geographic dive and water entry

The homepage at `/` and `/zh` runs this sequence. The older `/lab/sea-intro` spike runs a different implementation. Baseline commit `2d4e79b` on `feat/sea-of-consciousness-v3`.

## Choreography

| Cue | Desktop | Phone | What to look for |
| --- | ---: | ---: | --- |
| Activate Dive in | 0.00 s | 0.00 s | The camera picks up the globe where the visitor left it and turns toward the selected water. |
| Water approach | 2.24 s | 2.04 s | The shoreline grows faster. Surface reflections begin to read across the geographic image. |
| Lens crosses water | 2.83 s | 2.57 s | A tilted, irregular swell crosses the lens. Light catches the lip. Air passes the sides. |
| Map fully covered and released | 3.00 s | 2.73 s | The water fills the viewport. The desktop particle background can now start. |
| Homepage begins to show | 3.14 s | 2.85 s | The heading and projects become legible as the remaining descent slows. |
| Arrival | 3.80 s | 3.45 s | The transition renderer closes. Focus moves to the welcome heading. |

These are clock settings. The final water segment is 1.56 s on desktop and 1.41 s below 768 px. One animation clock drives the camera, water and reveal. The debug panel can pause it at any cue. The palette, resolution cap, bubble density, camera settings and cue points live in `components/sea-intro/sea-intro-config.ts`.

The camera starts with the live position, completes its turn while the globe is still wide, and continues increasing zoom through contact. A small sample of the rendered map bends in the wave. The shader uses the same downward travel for light and bubbles, with velocity tapering to zero at arrival. An opaque CSS backing covers the map even if a second WebGL context cannot start. The existing homepage lays out behind the dive, with its controls disabled until arrival. Reduced motion uses the still globe and immediate entry.

## Slow and unavailable imagery

The globe requests one shoreline view ahead of time after its initial imagery loads. Mapbox can use its coarser tiles while detail arrives. A dive activated before any raster tile is ready allows up to 650 ms for imagery. If the globe is present but imagery is still missing, the water segment plays directly over that view. If the map has not initialized, entry opens the homepage. Localhost intentionally replays the intro on refresh. On an ordinary site origin, completion is remembered for the tab session.

## Historical reference

The preserved experiment is `stash@{0}`, object `f77e6c6`, named `WIP: preserve Shanghai and sea intro changes before V3`. Its nine tracked implementation changes and untracked `PORTFOLIO.md` were inspected using read-only Git commands. The experiment retained the 6,800 ms desktop clock, moved map removal from 84% to 25%, and faded the project nodes in from 45%.

Phase 1 uses its ideas of measuring the homepage early, keeping it inert during the dive, and responding to a motion preference change. The 25% cutoff eliminated most of the geographic descent. Its stationary overlay, node scaling and portfolio planning notes were left out. No stash files were restored.

## Validation on the local production build

The following are single runs in headless Chrome with a 1200 × 800 desktop viewport and a 390 × 844 touch viewport. Timings run from button activation to focus on the welcome heading. Frame intervals come from browser animation callbacks. They do not measure physical display latency.

| Run | Arrival | Map gone | 95th percentile frame interval | Longest sampled interval |
| --- | ---: | ---: | ---: | ---: |
| Baseline desktop, local grid tiles | 7.14 s | 6.09 s | 16.8 ms | Unmeasured |
| Phase 1 desktop, local grid tiles | 3.83 s | 3.03 s | 16.8 ms | 33.4 ms |
| Phase 1 phone width, local grid tiles | 3.47 s | 2.76 s | 16.7 ms | 16.8 ms |
| Phase 1 desktop, live denied tiles | 2.22 s | 1.42 s | 16.8 ms | Unmeasured |

A separate run while another browser test was active released the map later, at 3.52 s. These runs establish timing and show how scheduling can vary. Mapbox served the style but returned HTTP 403 for its satellite tiles on this machine. For the full-flight tests the browser supplied a local test grid for the satellite tile requests. The app itself contains no substitute imagery. Both configured target coordinates were verified in Mapbox. The Shanghai shoreline, tile sharpness on an ordinary connection, Safari and physical phone performance still need owner review.

- Localization, TypeScript, the production build (35 pages), the sea-intro component lint check, and the existing IR video-playback test passed.
- Repository-wide lint returned the same six errors and 270 warnings before and after the change. The errors are undefined components in the two JSX reference files under `design-source/`.
- Chrome exercised markers, the dragged globe, keyboard entry and Skip, surface Skip, replay, both targets, paused and reverse scrubbing, motion preference changes, no WebGL, no JavaScript in both languages, and failure of the transition renderer alone. A local test origin also exercised session completion, refresh and replay. No uncaught page errors occurred in the final interaction checks.

## Changed files

| Files | Purpose |
| --- | --- |
| `sea-intro-config.ts`, `dive-clock.ts` | Typed cues, viewport settings, geographic acceleration and underwater drag. |
| `dawn-globe.tsx` | Preserve the departure view, warm shoreline tiles, and follow the new camera path. |
| `dive-transition-scene.tsx` | Render the swell, refracted map sample, light and air. Supply opaque coverage when GPU optics are unavailable. |
| `sea-intro-v2.tsx`, `home-scene.tsx` | Prepare the destination behind the water, release Mapbox under cover, restore interaction and focus, and let the phone list scroll. |
| `dive-aperture.tsx`, `surface-menu.tsx`, `app/globals.css` | Start the flight directly from the button and remove the old delayed activation ripple. |
| `intro-debug-panel.tsx`, `use-sea-intro-state.ts` | Read the same cue values as the renderer, support live motion preferences, and release the capability probe. |
| `docs/sea-v3/PHASE-1.md` | Timing, review instructions, historical decisions and test limits. |

The implementation components and configuration live in `components/sea-intro/`.

## Owner visual review

Open these links with the local review server running.

1. Open [Huangpu, English](http://localhost:3044/?intro=force&diveTarget=huangpu). Drag the globe away from Shanghai. Select a teal life marker and a visited-place dot, then choose **Dive in**. Check that the first frame continues from the position you chose and that Shanghai stays legible until the water reaches you.
2. Watch the edges at contact. Look for a brief bend in the river image, a change in overhead light, and bubbles that slow as the heading appears. A hard jump, a flash, or a pause with no content is grounds to revise the timing.
3. Choose **Return to surface**, start again, then select **Skip intro** during the dive. Try the same with Tab and Enter. The welcome heading receives focus after either arrival.
4. Open [Yangtze, Simplified Chinese](http://localhost:3044/zh?intro=force&diveTarget=yangtze). Choose **下潜**. At phone width, scroll through the project list and open the archive.
5. Open [the debug view](http://localhost:3044/?introDebug=1). Choose **Crossing**, **Underwater** and **Arrival**. Drag the slider backward. **Resume** advances the clock. In debug mode, **Depths** or **Skip intro** finishes the dive. **Restart** returns to the globe.
6. Turn on **Reduce motion** in your device's accessibility settings. Reload the first link and activate **Dive in**. The still globe should lead straight to the homepage. Restore your usual setting afterward.

To restart the built review site, paste these two lines into Terminal.

```sh
cd /Users/jinhuayip/Developer/jinhua-portfolio
npm start -- --hostname localhost --port 3044
```

Keep that Terminal window open while reviewing. Control-C stops the server.
