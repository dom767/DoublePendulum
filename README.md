# Double pendulum

A browser experiment about deterministic motion and chaos, progressing from a single arm to ensembles and finite-time maps. Plain HTML, CSS and JavaScript; no development build step.

## Run

Install Node.js 20 or later, double-click `StartServer.cmd`, and open the printed localhost URL. The default is http://127.0.0.1:8093; `PORT` overrides it. Close the server window or press Ctrl+C to stop. Alternatively, `npm start` serves the same source files. Internet access is optional for fonts.

`RunLocal.cmd` (including the AgentController Run Local action) opens an independent **DoublePendulum local server (port)** command prompt and returns after the URL responds. The server survives action completion; close that command prompt to stop it. Clicking Run Local again reuses the running server and opens its URL without another server window. `StartServer.cmd` and `npm start` run in their current console instead.

Packaged local and production builds use `DeployLocal.cmd` and `DeployProd.cmd` (humans only for prod). See [deploy.md](deploy.md).

Use a recent desktop Chrome or Edge with WebGPU and hardware acceleration enabled, on localhost or HTTPS. An unavailable GPU produces an explanation; there is no CPU simulation fallback. Phone layouts are supported, but WebGPU support depends on the browser and device. This first milestone is not a measured recording-performance release.

## The experiment

Angles are absolute, measured from the downward vertical, positive toward the right. The primary pivot is fixed. Lengths are metres, masses kilograms, time seconds, angular velocities radians/second. Gravity is 9.81 m/s²; rods are massless, bobs are point masses, friction is zero, and initial angular velocities are zero. Default lengths and masses are equal, with initial angles 110° and 100°.

The live simulator always integrates on WebGPU using float32 RK4 at Δt = 1/480 s. Canvas 2D draws the GPU states. The independent JavaScript double-precision reference runs only in numerical verification. Simulation time counts integration steps, independently of frame rate. Work is bounded per frame, but pending steps are retained and reported as catching up; hidden tabs suspend playback. Trails are display samples, not a full numerical history.

The pendulum's pivot stays at the centre of the viewport on desktop and phone. Settings starts hidden; use the bottom **Settings** button to open it. Resizing preserves the panel's open/closed state rather than opening it automatically.

The optional opening scene begins with ten simulation seconds of an exact single-arm pendulum. Its introduction describes a regular, repeating rhythm under the same frictionless conditions. The second arm then grows from zero to the configured length over eight more simulation seconds, completing the opening at t = 18 s. Playback speed affects these simulation-time durations, and pausing freezes them. At exactly zero, an explicit simple-pendulum equation avoids division by zero; only one bob is drawn. During growth, the fixed-length equations use the instantaneous length with a 5 cm numerical floor. **This is an illustrative changing system, not the dynamics of a physical telescoping rod.** Energy conservation applies only to fixed-length runs. Choose “Fixed lengths” to skip the introduction and growth for direct physical experiments; a second length of zero gives the simple-pendulum branch. Growth is deterministic per integration step.

Settings apply to this tab only and are not persisted. Angles, lengths, masses and opening mode apply with **Apply and restart**. Speed, trails and comparison apply immediately. Restart in Settings restarts with the currently entered valid parameters. Restore defaults resets all settings; reloading also restores defaults. Reduced-motion users start paused. The nearby trajectory changes only the primary initial angle by +0.0001 rad; sensitivity is not a claim that every trajectory is chaotic.

## Explorer controls

The bottom bar is **Settings | Full | Shot | Play/Pause | Single | Grid | Map | Fixed Map**. Mode labels stay fixed and highlight the selection. Restart and single-step are in Settings. Shot downloads the canvas as a local PNG; it does not upload it.

Single opens with both rods at fixed lengths. Drag either node with a mouse or touch to pause and edit the pose. The first node rotates about the pivot and carries the second node while preserving its absolute angle; the second rotates about the first. Rod lengths remain fixed. Editing clears velocities, trails and elapsed time; release leaves playback paused until Play. Numeric angle inputs provide the keyboard alternative. The optional growing opening remains a separate Settings choice.

Mode, timestep, grid, colour and display choices apply only to this tab and reset on reload or Restore defaults. The fixed static iteration count is part of the mode definition rather than an extra preference. Saved bookmarks retain their existing browser-local scope. Point previews have separate GPU state and release their resources on close or mode change. Static previews animate from time zero to the fixed iteration count; Animate previews catch up to and follow the current map iteration count.

Press **1-7** (outside form controls) or use **Settings > Colour mapping**: **1** Original, **2** Baffled Cat amber, **3** Baffled Cat teal, **4** Baffled Cat teal & amber, **5** Viridis, **6** Inferno, **7** Blue-white-red. Alternatives smoothly project both periodic angles onto a gradient. Selection applies immediately to grids, story and angle maps, including while paused; fixed angle maps recompute. Flip-time and divergence retain their dedicated scales. This tab-only preference resets to Baffled Cat teal & amber (4) on reload or Restore defaults and is not stored in bookmarks or share links.

## Pendulum grid — milestone 2

Use **Grid** in the bottom navigation to switch directly into the configured grid at time zero, preserving playback speed and paused state. The optional guided story remains available through **Replay opening story** in Settings.

Choose a 2×2, 6×6, 10×10 (default), 16×16, 40×40 or 160×160 grid. Full-domain sampling covers −180° to +180° on each axis. Neighbourhood and nearly-identical presets cover 20° and 0.02° respectively around (110°, 100°). Custom centres and spans are in degrees; ranges crossing ±180° are allowed because the physics and colour mapping are periodic. Presets fill the draft fields; **Apply and restart** applies domain, grid size, masses and lengths together. Samples sit at cell centres, not domain endpoints: initial primary angle increases rightward, and initial secondary angle increases upward. Row 1 is the top. At dense resolutions the small rods give way to the cell colours.

Each cell's background uses its **current** primary and secondary angles through a shared, smooth periodic RGB map. The 2D legend in Settings uses that same mapping across the full angle domain. **Initial angles · reference** changes colours immediately without restarting or freezing the moving pendulums. Colours encode angle pairs, not sensitivity or stability, and the mapping is not a unique decoding of every angle pair.

Tap a cell to inspect its enlarged pendulum, initial conditions, current angles, time and integration count. Alternatively, use the row/column controls and **Inspect selected cell**, or focus the grid and use arrow keys then Enter. The inspection follows the actual GPU cell state while the grid continues running. **Replay in single view** transfers the selected initial angles, uses fixed lengths and restarts at time zero with the same physical parameters. Close/Escape returns to the selection controls. Grid/domain/colour settings are session-only; Restore defaults resets them as well as the single-view preferences, while retaining the current view mode.

## Pixel field and fixed-duration maps — milestones 3 & 4

Use **Map** in the bottom navigation for a full-canvas experiment: **one simulation per CSS pixel** of the view, edge to edge. Resolution is taken from the canvas on **Apply and restart** (and again when pan/zoom resamples). The status line reports the true simulation width×height; resizing automatically resamples to match. Fixed lengths only. Cap is 8.3M simulations. In Map and Fixed Map, only starting points with both angles in the closed square [-pi, pi] are simulated. Outside points return angles (0, 0) and a fixed dark slate colour for every metric and palette. This cutoff applies only to starting angles; valid pendulums can rotate freely. Panning does not wrap at the boundary, and bookmarks/share links preserve the view position. Clicking an outside point shows a stationary (0, 0) pendulum without allocating a preview simulation.

**Map** opens the animated pixel field. **Fixed Map** opens a pannable, zoomable map with exactly 1,000 integration steps per pixel. Both share the angle domain and physical settings. Wheel or pinch to zoom and drag to pan; every new view is resampled and recomputed. The timestep remains configurable in Settings (default 1/120 s, giving about 8.333 simulated seconds). These choices apply to this tab only; Restore defaults keeps the selected mode and resets its settings. The fixed iteration count defines Fixed Map, so it needs no additional preference.

Two map modes (also available in Settings > Map mode):

| Run | Behaviour |
|---|---|
| **Animate** | Every pixel keeps integrating on the GPU. Colours are current angles. Pending steps are never dropped; the status reports catching up when the frame budget is exceeded. |
| **Fixed Map** | Cancellable progressive renderer: every pixel starts from its sampled initial angles and receives **exactly 1,000 steps** at timestep **Δt** (physical duration **T = N·Δt**). Defaults to `N = 1000`, `Δt = 1/120 s` (`T ≈ 8.333 s`). |

**Map controls, metrics and previews:**

- **Fixed 1,000 steps and configurable timestep:** Static always freezes after 1,000 integration steps. Choose timestep `1/120 s` (default), `1/240 s`, `1/480 s`, `1/960 s`, or `1/1920 s`; Settings shows the resulting simulated duration. Legacy bookmarks and share links are normalized to 1,000 steps with a message. Static computation continues while playback is paused; Play/Pause controls animated pendulums and the selected-point preview.
- **Defined metrics** (all computed on WebGPU; apply immediately in map mode):
  - **Final angles (θ₁, θ₂)** (default): same smooth periodic 2D RGB map as the grid. Colours encode final angles, not stability.
  - **First flip time**: records the first step at which either arm crosses the upward vertical (`±180° mod 360°`) within `T`. Dark slate marks pixels that did not flip within `T` — these are **finite-time patterns / candidate regular regions**, not a proof of long-term stability.
  - **Nearby divergence (δθ)**: integrates a second twin trajectory shifted by `Δθ₁ = +0.0001 rad` (matching Single view's nearby comparison) and colours the wrapped angular separation `δθ(T)` on a log scale from `10⁻⁴ rad` to `π√2 rad`. Measures finite-time sensitivity only.
- **Two-pass rendering:** Fixed Map and guided story maps first compute a 2×2-pixel preview, then refine to 1×1 in bounded row and integration batches. Both passes receive exactly 1,000 steps at the selected timestep (default 1/120 s). The coarse image stays visible beneath completed full-resolution batches. Small canvases skip the unnecessary coarse pass. The dashed viewport border and progress bar remain marked until full-resolution refinement finishes.
- **Display density vs angle-domain zoom:** making the window larger adds more simulations (new samples). Wheel-zoom (cursor-centred), drag-pan (2×2 during movement, batched 1×1 refinement on release), and the **Zoom in / Zoom out / Reset view** buttons change the angle domain and **resample + recompute**; they never magnify a finished bitmap. Clicking or tapping a pixel opens a square pendulum canvas from that cell's initial angles and zero velocities. Fixed Map previews use the selected map timestep and continue running. At exactly 1,000 steps they capture a faint dashed ghost of the final map pose; the live pendulum keeps moving. The panel footer shows time on the left and steps on the right. The panel has a 50% opaque blurred background, reach rings at the first-arm length and total length, and a larger pendulum fitted to the panel with room for its bobs. Only the second bob leaves a fading trail, retaining up to 2,000 completed preview samples; paused redraws add no samples. This comparison is always shown, with no separate preference. Animate previews catch up in bounded batches, report catching up, then follow the map's completed iteration count, including while paused. The panel has a top-right close cross; playback follows the main Play/Pause control. Shift-click another point (or Shift+Enter for the map centre) to retain existing previews and open another independent draggable panel. A click without Shift closes the previous previews and opens a single one. Each close cross closes its own panel; Escape or changing modes closes all previews. Reduced-motion users explicitly press Play. Two-finger pinch zoom supports midpoint movement; drags and pinches never select points. Keyboard users can focus the map, pan with arrows, zoom with plus/minus, and press Enter to preview its centre.
- **Bookmarks & candidate regions:** Curated regions include the full angle domain, a low-energy candidate regular basin, a flip boundary, high-angle filaments, fine-scale divergence, and a half-timestep refinement check. User-saved bookmarks persist in **this browser only** (`localStorage` key `double-pendulum:bookmarks:v1`, with graceful session-only fallback if storage is unavailable); **Delete** and **Clear saved** manage them. Simulation settings remain session-only unless opened from a bookmark or share link.
- **Shareable links:** **Copy share link** encodes the active view mode, domain, steps `N`, `Δt`, metric, and physical parameters into the URL hash (`#v=1&…`). Opening a shared link validates and restores that view; **Restore defaults** clears the hash and restores defaults.

GPU colourize avoids reading full state vectors back for painting. Unsupported WebGPU still fails with the same clear status message as the single view.

## Verification

`npm ci` installs development-only type declarations and TypeScript. Run `npm test` and `npm run check`. Tests use Node's built-in runner; its VM-modules flag boots the full UI module graph against a small DOM stub. No third-party browser framework is included.

With the server running, open `/checks/gpu.html` in a WebGPU browser for real shader compilation, 1-second CPU/GPU agreement (maximum state error <0.002 rad or rad/s), exact replay, equilibrium, zero length, growth finiteness, and 120-second energy drift (<0.02 J). The page reports PASS or FAIL. Growth advances vary length per step on the GPU with a single readback per batch. Long-time CPU/GPU trajectories may differ because of chaos and floating-point precision; short-time agreement and energy checks are the useful comparisons.

The browser checks also run a 6×6 ensemble for 480 steps, compare every cell bit-for-bit against an isolated single-view run, compare one batch with 173+307 steps, time a 160×160 field, and run a 64×48 rectangular pixel-field map through 1000 steps with GPU colourize, tile-order verification, first-flip and nearby-divergence shaders, and a 1/960 s low-energy candidate-region check. Node tests verify axis sampling, tile-order and zoom-history independence, stale map cancellation, periodic and metric colours, domain pan/zoom, shareable URL hashes, browser bookmark storage, GPU dispatch/readback sizing through a device stub, and the complete UI switch/step/inspect/replay/field/map path through a DOM/GPU stub. Stubs do not validate actual GPU execution or browser layout.

## Two-minute opening

The guided story starts automatically once WebGPU is ready. It follows the checked-in script in `src/story/production-timeline.js`: a single arm, second-arm growth, nine nearby starts, a 16-by-16 grid, angle colours, a 64-by-64 grid, a full-canvas pixel field, four map close-ups and an invitation to explore. The authored total is 120 seconds. Map preparation and GPU catch-up can extend actual viewing time; hidden tabs do not advance the story clock.

Single, Grid, Map and Fixed Map take over immediately and cancel the story, including pending GPU work. Settings also exits to the ordinary single view. Pause, Full and Shot remain available during playback. Reduced-motion users start paused and receive camera cuts. A shared-view URL opens that view directly instead of autoplaying. No autoplay preference is stored: reload starts the opening again, and the existing mode buttons provide an immediate choice without another setting.

| Seconds | Animation |
|---|---|
| 0-8 | Single-arm swing |
| 8-18 | Grow the second arm for four seconds, then continue moving |
| 18-28 | Pause, reveal and morph nine nearby starts while pulling back for four seconds; run for six |
| 28-38 | Continue the same nine simulations |
| 38-46 | Pause; morph and frame 16-by-16 over six seconds, then hold for two |
| 46-51 | Fade in angle colours while paused |
| 51-60 | Run the 256 pendulums together |
| 60-70 | Reveal/reset/frame 64-by-64 for four seconds, then run for six |
| 70-80 | Crossfade to pixels for three seconds, run for five, then crossfade to the static map for two |
| 80-88 | Map close-up near (-113.05, -82.19) degrees |
| 88-96 | Map close-up near (-118.1588, 29.2342) degrees |
| 96-103 | Map close-up near (-127.5365, 121.1413) degrees |
| 103-110 | Pan for two seconds at the same zoom to (-166.1272, -109.7710), then replay for five |
| 110-115 | Replay the nine nearby starts to the exact step count reached in the original comparison |
| 115-120 | Return to the last map and highlight the available modes |

The live "A pendulum for every pixel" stage uses a 1/240 s timestep, twice the earlier pendulum timestep, at the same step cadence. Its five-second playback advances ten simulation seconds at normal speed. This authored stage timing is fixed rather than an additional preference.

Close-ups resample and recompute full-resolution maps, rather than enlarging a bitmap. Every finished map receives exactly 1,000 steps at the map default timestep (currently 1/120 s). Each close-up marks one pixel and replays that exact pixel-centre start in a larger square canvas for the first 1,000 steps with the same timestep. Orange lines connect all four canvas corners to the selected map point. This story layout is fixed rather than an additional preference. The first two point replays run at twice real time with a brief final hold; the last two spread their 1,000 steps over the full five-second replay. Labels show step counts and both initial angles. Coordinates identify each neighbourhood centre, so the sampled coordinate varies slightly with viewport resolution. Static computation uses the same 2×2 preview and batched 1×1 refinement as Fixed Map. Resize resamples to the new CSS-pixel dimensions. These finite-time patterns do not establish long-term stability.

During the story's two-second map moves, the camera pulls back along a parabolic arc to frame the journey, travels across the map, then zooms into the destination. Departure and arrival ease to a stop; the axes stay aligned and reduced-motion users retain camera cuts. This authored camera path does not add a preference. The renderer computes 61 intermediate angle domains using the same step count and timestep as the destination map. These bounded previews have at most 160 pixels on their longest side; neighbouring frames blend during playback, and the full-resolution map appears on arrival. The camera waits for preparation instead of outrunning its rendered images. A dashed border and the status text identify motion previews. Reduced-motion users retain camera cuts. Resize rebuilds the sequence; mode changes and replay cancel pending frames.

Playback ends with four centred image cards on a clear background: Single, Grid, Map and Fixed Map. Their previews are captured from the corresponding story views. The cards remain until a mode is chosen and use the same settings and restart behavior as the menu. This replaces the automatic map handoff without adding a preference. **Replay opening story** in Settings also replays the complete new opening. The older grid-story modules remain as reference/verification code, but no longer drive the UI.

## Story timeline editor

Open **Story timeline** during the story, or through Settings. Its 15 points match the current opening and display the approved read-only animation directions beside each heading and text. Click a point to pause and reconstruct its beginning. Each point has an independent duration (0-600 seconds), heading and text. Downstream start times and the authored total update immediately. Reconstruction runs in bounded GPU batches; selecting a different point cancels the obsolete reconstruction. Map preparation may extend preview loading.

Changes apply only to this tab and reset on reload or **Restore default story**. **Export JSON** downloads a version 3 story file containing stable IDs, durations, headings and text. **Import story JSON** validates all points before replacing the draft. Earlier version 1/2 files describe the superseded grid sequence and are rejected. Export the tuned file to keep it or send it back for an update to the checked-in defaults. Point order and animation actions remain code changes.

See [PLAN.md](PLAN.md) for the original milestones and [PROGRESS.md](PROGRESS.md) for verification evidence and remaining recording work.

During dragging or zooming, only one 2×2 preview runs at a time, with pending pointer events coalesced to the latest view. The last completed image remains visible at its actual angle coordinates. Release retains it while the regular preview and batched 1×1 refinement finish.

The completion bar reports total render time in milliseconds, including both passes, sampling, GPU work and colour readback. Actual GPU performance must be checked in the target browser.
