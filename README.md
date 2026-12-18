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

Use **Grid** in the bottom navigation to switch directly into the configured grid at time zero, preserving playback speed and paused state. The optional guided story remains available through **Play grid story** in Settings.

Choose a 2×2, 6×6, 10×10 (default), 16×16, 40×40 or 160×160 grid. Full-domain sampling covers −180° to +180° on each axis. Neighbourhood and nearly-identical presets cover 20° and 0.02° respectively around (110°, 100°). Custom centres and spans are in degrees; ranges crossing ±180° are allowed because the physics and colour mapping are periodic. Presets fill the draft fields; **Apply and restart** applies domain, grid size, masses and lengths together. Samples sit at cell centres, not domain endpoints: initial primary angle increases rightward, and initial secondary angle increases upward. Row 1 is the top. At dense resolutions the small rods give way to the cell colours.

Each cell's background uses its **current** primary and secondary angles through a shared, smooth periodic RGB map. The 2D legend in Settings uses that same mapping across the full angle domain. **Initial angles · reference** changes colours immediately without restarting or freezing the moving pendulums. Colours encode angle pairs, not sensitivity or stability, and the mapping is not a unique decoding of every angle pair.

Tap a cell to inspect its enlarged pendulum, initial conditions, current angles, time and integration count. Alternatively, use the row/column controls and **Inspect selected cell**, or focus the grid and use arrow keys then Enter. The inspection follows the actual GPU cell state while the grid continues running. **Replay in single view** transfers the selected initial angles, uses fixed lengths and restarts at time zero with the same physical parameters. Close/Escape returns to the selection controls. Grid/domain/colour settings are session-only; Restore defaults resets them as well as the single-view preferences, while retaining the current view mode.

## Pixel field and fixed-duration maps — milestones 3 & 4

Use **Map** in the bottom navigation for a full-canvas experiment: **one simulation per CSS pixel** of the view, edge to edge. Resolution is taken from the canvas on **Apply and restart** (and again when pan/zoom resamples). The status line reports the true simulation width×height; resizing automatically resamples to match. Fixed lengths only. Cap is 8.3M simulations. In Map and Fixed Map, only starting points with both angles in the closed square [-pi, pi] are simulated. Outside points return angles (0, 0) and a fixed dark slate colour for every metric and palette. This cutoff applies only to starting angles; valid pendulums can rotate freely. Panning does not wrap at the boundary, and bookmarks/share links preserve the view position. Clicking an outside point shows a stationary (0, 0) pendulum without allocating a preview simulation.

**Map** opens the animated pixel field. **Fixed Map** opens a pannable, zoomable map with exactly 2,000 integration steps per pixel. Both share the angle domain and physical settings. Wheel or pinch to zoom and drag to pan; every new view is resampled and recomputed. The timestep remains configurable in Settings (default 1/240 s, giving about 8.333 simulated seconds). These choices apply to this tab only; Restore defaults keeps the selected mode and resets its settings. The fixed iteration count defines Fixed Map, so it needs no additional preference.

Two map modes (also available in Settings > Map mode):

| Run | Behaviour |
|---|---|
| **Animate** | Every pixel keeps integrating on the GPU. Colours are current angles. Pending steps are never dropped; the status reports catching up when the frame budget is exceeded. |
| **Fixed Map** | Cancellable progressive tiled runner: every pixel starts from its sampled initial angles and receives **exactly 2,000 steps** at timestep **Δt** (physical duration **T = N·Δt**). Defaults to `N = 2000`, `Δt = 1/240 s` (`T ≈ 8.333 s`). |

**Map controls, metrics and previews:**

- **Fixed 2,000 steps and configurable timestep:** Static always freezes after 2,000 integration steps. Choose timestep `1/240 s` (default), `1/480 s`, `1/960 s`, or `1/1920 s`; Settings shows the resulting simulated duration. Legacy bookmarks and share links are normalized to 2,000 steps with a message. Static computation continues while playback is paused; Play/Pause controls animated pendulums and the selected-point preview.
- **Defined metrics** (all computed on WebGPU; apply immediately in map mode):
  - **Final angles (θ₁, θ₂)** (default): same smooth periodic 2D RGB map as the grid. Colours encode final angles, not stability.
  - **First flip time**: records the first step at which either arm crosses the upward vertical (`±180° mod 360°`) within `T`. Dark slate marks pixels that did not flip within `T` — these are **finite-time patterns / candidate regular regions**, not a proof of long-term stability.
  - **Nearby divergence (δθ)**: integrates a second twin trajectory shifted by `Δθ₁ = +0.0001 rad` (matching Single view's nearby comparison) and colours the wrapped angular separation `δθ(T)` on a log scale from `10⁻⁴ rad` to `π√2 rad`. Measures finite-time sensitivity only.
- **Distinctly marked previews:** On large canvases, a fast coarse ¼-scale preview computes first (configurable via **Coarse preview before full map**, checked by default, session-only) before full-resolution row tiles compute to completion. Both the coarse preview, in-progress full-resolution tiling, and drag-panning show a dashed amber viewport border and preview status in the bottom progress bar until 100% of full-resolution pixels have received all `N` steps. Stale cancelled jobs never overwrite a newer view. Fixed maps queue each tile?s bounded GPU batches together without waiting for an animation frame between dispatches. Colour readback provides backpressure before the next tile; dispatch sizes, RK4 timestep and exact step count stay unchanged.
- **Display density vs angle-domain zoom:** making the window larger adds more simulations (new samples). Wheel-zoom (cursor-centred), drag-pan (rebuilds on release), and the **Zoom in / Zoom out / Reset view** buttons change the angle domain and **resample + recompute**; they never magnify a finished bitmap. Clicking or tapping a pixel opens a square pendulum canvas from that cell's initial angles and zero velocities. Fixed Map previews use the selected map timestep and continue running. At exactly 2,000 steps they capture a faint dashed ghost of the final map pose; the live pendulum keeps moving. The panel footer shows time on the left and steps on the right. The panel has a 50% opaque blurred background, reach rings at the first-arm length and total length, and a larger pendulum fitted to the panel with room for its bobs. Only the second bob leaves a fading trail, retaining up to 2,000 completed preview samples; paused redraws add no samples. This comparison is always shown, with no separate preference. Animate previews catch up in bounded batches, report catching up, then follow the map's completed iteration count, including while paused. The panel has a top-right close cross; playback follows the main Play/Pause control. Shift-click another point (or Shift+Enter for the map centre) to retain existing previews and open another independent draggable panel. A click without Shift closes the previous previews and opens a single one. Each close cross closes its own panel; Escape or changing modes closes all previews. Reduced-motion users explicitly press Play. Two-finger pinch zoom supports midpoint movement; drags and pinches never select points. Keyboard users can focus the map, pan with arrows, zoom with plus/minus, and press Enter to preview its centre.
- **Bookmarks & candidate regions:** Curated regions include the full angle domain, a low-energy candidate regular basin, a flip boundary, high-angle filaments, fine-scale divergence, and a half-timestep refinement check. User-saved bookmarks persist in **this browser only** (`localStorage` key `double-pendulum:bookmarks:v1`, with graceful session-only fallback if storage is unavailable); **Delete** and **Clear saved** manage them. Simulation settings remain session-only unless opened from a bookmark or share link.
- **Shareable links:** **Copy share link** encodes the active view mode, domain, steps `N`, `Δt`, metric, and physical parameters into the URL hash (`#v=1&…`). Opening a shared link validates and restores that view; **Restore defaults** clears the hash and restores defaults.

GPU colourize avoids reading full state vectors back for painting. Unsupported WebGPU still fails with the same clear status message as the single view.

## Verification

`npm ci` installs development-only type declarations and TypeScript. Run `npm test` and `npm run check`. Tests use Node's built-in runner; its VM-modules flag boots the full UI module graph against a small DOM stub. No third-party browser framework is included.

With the server running, open `/checks/gpu.html` in a WebGPU browser for real shader compilation, 1-second CPU/GPU agreement (maximum state error <0.002 rad or rad/s), exact replay, equilibrium, zero length, growth finiteness, and 120-second energy drift (<0.02 J). The page reports PASS or FAIL. Growth advances vary length per step on the GPU with a single readback per batch. Long-time CPU/GPU trajectories may differ because of chaos and floating-point precision; short-time agreement and energy checks are the useful comparisons.

The browser checks also run a 6×6 ensemble for 480 steps, compare every cell bit-for-bit against an isolated single-view run, compare one batch with 173+307 steps, time a 160×160 field, and run a 64×48 rectangular pixel-field map through 2000 steps with GPU colourize, tile-order verification, first-flip and nearby-divergence shaders, and a 1/960 s low-energy candidate-region check. Node tests verify axis sampling, tile-order and zoom-history independence, stale map cancellation, periodic and metric colours, domain pan/zoom, shareable URL hashes, browser bookmark storage, GPU dispatch/readback sizing through a device stub, and the complete UI switch/step/inspect/replay/field/map path through a DOM/GPU stub. Stubs do not validate actual GPU execution or browser layout.

## Guided transition — one to 25,600

Use **Play grid story** in Settings. The ten-second introduction and eight-second arm growth finish first if necessary. A 165-second guided sequence follows the original pendulum into four separate experiments. Only the active grid exists and is drawn; there is no larger field peeking into the small-grid chapters.

| Story seconds | Visual |
|---|---|
| 0–4 | Hold on the original pendulum |
| 4–12 | Keep the original visible, fade in three neighbours, reset at 9 s |
| 12–20 | Pull directly out to the final 2×2 framing |
| 25–46 | Run four nearby starts to demonstrate sensitivity to initial conditions |
| 46–54 | Keep the four visible, fade in new cells, reset the 10×10 positions at 51 s |
| 54–64 | Pull directly out to the final 10×10 framing |
| 66–74 | Fade angle colours in over 66–72 s, hold again |
| 74–90 | Run all 100 pendulums together |
| 90–98 | Keep the hundred visible, fade in new cells, reset the 40×40 positions at 95 s |
| 98–108 | Pull directly out to the final 40×40 framing |
| 112–127 | Run all 1,600 pendulums from rest |
| 127–135 | Keep the existing grid visible, fade in new cells, reset the 160×160 positions at 132 s |
| 135–147 | Pull directly out to the final 160×160 framing |
| 151–165 | Run all 25,600 pendulums from rest; the closing field continues evolving |

Chapter headings and captions fade between beats. Camera motion uses quintic easing with zero endpoint velocity/acceleration; the first frame shares the single-view geometry. Every expansion follows the same order: hold existing cells at full opacity and the same camera position, fade in only new rows/columns over four seconds, ease the reset poses over two seconds, then pull straight back to the final framing. Resets never fade the scene away; angles follow the shortest angular path while physics is held. There is no overshoot or follow-up zoom-in. New cells outside the viewport become visible naturally as the camera pulls back.

The original cell carries its current pose and angular velocities into the top-left of the four-pendulum opening. The four reset around the original starting angles: each axis has a 0.02° span, with cell-centre samples 0.01° apart. The run allows the default nearby starts to separate, demonstrating sensitivity without claiming that every trajectory is chaotic.

The 10×10, 40×40 and 160×160 chapters are fresh full-domain samplings, not camera crops of a precomputed 160×160 field. Each includes both −180° and +180° at its axis endpoints: primary angle increases rightward, secondary angle increases upward. Equivalent periodic edge orientations deliberately appear twice. These endpoint-inclusive story grids differ from the cell-centre convention of manually configured grids. Existing poses are retained at the top-left during the reveal, with the same cell size and screen anchor across the boundary. **Every** cell is then reset to its new starting angles and zero angular velocities before the zoom and fresh run. Colour follows the displayed angles through the reset; the 10×10 colour reveal happens while physics is held still.

**Pause** freezes both chapters and physics. The automatic experiment holds pause physics while the camera and captions continue. **Replay** returns to the captured four-cell opening state. **Explore grid** keeps the active grid's size, current state and simulation history; a later manual Apply resamples using the manual cell-centre convention. After the closing chapter, the field continues evolving until paused or exited. Restart cancels the story and restarts the single experiment. Physics speed changes simulation speed; chapter pacing remains independent. Story timing pauses in hidden tabs and slows through long browser stalls instead of skipping beats. Rendering uses the latest completed GPU readback independently of new GPU work.

The optional guided story uses the applied single-experiment physics and the nearby/full-domain stages above, rather than draft grid settings. It starts playing on request, except for reduced-motion users, who start paused and receive camera cuts instead of spatial zoom. This expanded sequence is an implemented presentation segment; editing it down to the eventual two-minute production remains part of milestone 5.

For target-hardware verification, `/checks/gpu.html` now also runs 25,600 states for 32 steps and checks dense corners against isolated runs. It reports compute-plus-readback time; that excludes drawing and is not a recording frame-rate benchmark. Actual GPU performance and visual pacing must still be reviewed in the recording browser.

See [PLAN.md](PLAN.md) for all five milestones and [PROGRESS.md](PROGRESS.md) for evidence and remaining work.


## Story timeline editor

Open **Settings ? Story timeline**, or **Story timeline** during a guided story. The panel can collapse and scroll independently of the canvas. Its 34 clickable points include the 10-second single-arm introduction, eight-second growth and every existing grid reveal, reset, camera move, colour change, hold and run, including the second sensitivity caption. Default authored time is **183 seconds** (165 seconds of grid chapters).

Click a point to pause at its beginning. A slider or precise numeric input changes its duration (0?600 seconds); downstream start times and the total update immediately. Editing pauses playback, and releasing a slider or committing a number prepares that point with the new timings. Zero duration makes a hold or transition instantaneous. Previews reconstruct GPU physics in bounded batches and reuse cached point checkpoints; another selection cancels obsolete preparation. **Preparing preview** stays visible while reconstruction runs.

Use the panel's **Play / pause** and **Replay** for the complete authored opening and timeline. The regular guided-story button retains its captured-pose opening when defaults are untouched; after timing edits it uses the edited complete timeline. Reduced-motion users start paused and receive camera cuts. The finite authored total is separate from the final field, which continues evolving. Opening speed follows physics speed; grid chapter pacing is independent of physics speed. Browser stalls and GPU catch-up can lengthen viewing time.

Timings, headings and text apply only to this tab, are not saved automatically, and reset on reload or **Restore default story**. Each point has independent **Heading** and **Text** fields. Editing pauses playback; wording appears immediately in the current preview, and leaving a field prepares its point if necessary. Empty fields deliberately hide that heading or text; line breaks are preserved. **Export JSON** downloads `double-pendulum-story.json` with version 2, stable point IDs, durations, headings and text. Version 1 timing-only files remain importable and use the default wording. **Import story JSON** previews a saved file locally; unsupported versions, missing/unknown/duplicate IDs and invalid durations are rejected without replacing the current timings. Export the tuned file and send it with the next storypoints to update checked-in defaults. Point order and actions remain code changes; headings and text are editable in the panel.

Floating panels can be moved by dragging their header (mouse or touch), or focusing the header and using arrow keys (10 px; Shift for 1 px). Controls in headers retain their normal actions. Positions remain within the viewport, last for this tab only, and reset on reload.
