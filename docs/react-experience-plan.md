# React Museum Experience — Implementation Plan

Build the interactive *Die Welle* experience with **React, TypeScript, Vite, Three.js and React Three Fiber**, using the existing reconstructed museum rather than rebuilding its architecture in the browser.

**Status (2026-12-11):** P1/P2 reference viewer and P3 main-room standing navigation are implemented and functionally verified. User approved the current visual direction. Access to both side vestibules is implemented and independently verified. P4 seated movement and safe transitions are implemented and independently verified. P5 contemplation is implemented; final verification is recorded in browser-validation.md. The accepted P6 entrance is implemented and independently verified; final editorial work and calibration remain pending. This document does not authorize deployment or certify browser performance; details marked **proposed** remain adjustable.

## 1. Quick path and delivery order

1. Load the existing GLB and lightmaps in a minimal viewer; validate their appearance before designing the final interface.
2. Implement and test the standing plane, seated rail, and transitions between them.
3. Add artwork contemplation, the editorial interface, and accessible content.
4. Measure rendering and loading on real devices, then optimize and document the result.

**First milestone:** a browser view from the existing standing and seated reference positions, with correctly aligned materials and baked lighting. Do not equate successful export with successful browser rendering.

## 2. Current baseline and evidence

The following files were inspected while preparing this plan. Export statistics come from the existing audit report, not a new browser measurement.

| Resource | Current baseline | Intended use |
| --- | --- | --- |
| `blender/models/museum.blend` | Editable reconstruction retained by the existing pipeline | Architectural source; do not overwrite for frontend work |
| `public/models/museum.glb` | File size verified: 1,047,972 bytes | Default web asset |
| `public/models/museum-high.glb` | File size verified: 2,244,764 bytes | Optional quality comparison; not an initial parallel download |
| `reconstruction/validation/phase5-export-check.json` | Reports 11 nodes, 25 primitives, 55,632 triangles for each GLB | Asset-level baseline, not actual draw calls |
| `public/models/lightmaps/manifest.json` | Four external atlases; UV channel 1; sRGB; `flipY: false` | Explicit lightmap-to-material binding |
| `reconstruction/configuration/scene-config.json` | Architecture, artwork and navigation parameters | Source of truth for spatial configuration |
| `docs/reconstruction-plan.md` | Existing reconstruction documentation | Background and provenance |

No root `package.json` was present during this inspection. The frontend scaffold, scripts and tests below are **planned**, not existing commands or completed work. Baseline HEAD was `37cb7c1`; unrelated untracked reference images must remain untouched.

### Known asset constraints

- Export reports identify Draco compression and WebP textures. Configure decoding explicitly and verify successful loading in the selected browsers.
- The exported artwork was previously reported as 1440 × 1120. This is not a guarantee of close-up detail. Verify the actual texture, source image and rights before promising high-resolution zoom.
- The audit reports zero exported navigation guides and cameras. Reconstruct runtime camera poses from configuration, not assumed GLB camera objects.
- Model dimensions include estimates. Retain the source/confidence metadata; do not describe them as surveyed museum measurements.

## 3. Scope and technical choices

### Confirmed scope

- A single contemplative museum experience focused on *Die Welle*.
- Real 3D geometry with free movement at a fixed standing eye height.
- A seated mode constrained to a line along the bench and a 180° horizontal sweep.
- Smooth entry, sitting, standing and artwork-focused transitions.
- Keyboard navigation, reduced-motion support and a non-3D alternative.

### Implementation choices

| Area | Plan | Reason / boundary |
| --- | --- | --- |
| Application | React + TypeScript + Vite | Confirmed direction; no Astro layer required |
| Rendering | Three.js through React Three Fiber | Declarative scene composition, imperative per-frame camera updates |
| Helpers | Selected `@react-three/drei` utilities | Use model/loading helpers without adopting conflicting camera controllers |
| Styling | Tailwind CSS and focused CSS | Editorial DOM interface separate from the scene |
| State | A small typed reducer/state machine | Modes and transition ownership do not require a global state library initially |
| Motion | One camera controller; optional Motion or GSAP for UI | Never let two animation systems write the camera simultaneously |
| Collision | Config-driven 2D boundaries and obstacle checks | No physics engine required for fixed-height movement |
| Tests | Proposed Vitest and browser end-to-end tests | Pure navigation logic plus real WebGL integration |

Choose compatible stable dependency versions at implementation time, commit one lockfile and document the Node/package-manager requirements. Do not infer compatibility from this plan or install packages as part of this documentation task.

**Out of scope initially:** multiplayer, accounts, backend, additional galleries, CMS, paid APIs, new reconstruction, automatic publishing and elaborate post-processing. Mobile exploration is a later validation step, not a reason to block the first desktop viewer.

## 4. Proposed module boundaries

```text
src/
  app/                 # Application shell, loading/error states
  components/          # Editorial UI, controls, help, artwork information
  experience/          # Canvas, model loading, lightmap application
  controls/            # Input mapping, navigation state, camera controller
  configuration/       # Typed adapter over the existing JSON configuration
  domain/              # Pure coordinate, collision and rail mathematics
  hooks/               # Reduced motion, input lifecycle, quality adaptation
  styles/              # Typography, layout and interface styling
tests/
  unit/                # Navigation invariants and config validation
  e2e/                 # Loading, interaction, keyboard and fallback flows
docs/
  react-experience-plan.md
  browser-validation.md # Create during implementation, with actual evidence
```

Keep high-frequency camera position and input vectors outside React render state. Publish only meaningful UI state changes such as mode, readiness and errors. Avoid premature abstraction: folders may start with a single cohesive module.

## 5. Spatial contract: Blender to browser

The configuration declares **Blender Z-up, meters**, with positive Y toward the apse. Three.js normally uses Y-up. Establish one explicit conversion at the configuration boundary:

`(x, y, z) Blender → (x, z, -y) browser`

Treat this as the expected export convention to **verify against the actual loaded GLB transforms**. Do not rotate an already converted GLB a second time. Test floor height, window direction, artwork position and bench endpoints before implementing controls.

- Import the existing JSON through a typed adapter, or generate a validated runtime subset during the build. Do not maintain a manually copied second configuration.
- Convert positions, targets, polygons and rail endpoints consistently.
- Define yaw zero and its sign explicitly. Current seated `yaw_center_deg: 0` alone does not specify the runtime direction convention; the intended center faces into the room, away from the window.
- The reference lens is 28 mm. A focal length alone is insufficient to reconstruct a camera FOV: verify the Blender sensor size and sensor-fit behavior, then account for viewport aspect ratio.
- Validate finite values, polygon shape, rail ordering, initial positions and target separation. Invalid config should produce an actionable error, not an unsafe camera pose.

## 6. Rendering and baked-light integration

### Asset loading

Load the standard GLB first. Lazy-load the 3D application separately from readable page content. Expose honest loading stages and a retry path; never use a simulated percentage. Avoid downloading both quality variants by default.

Serve Draco decoder files locally, with their license recorded, rather than silently relying on a runtime CDN. Local development may download approved open-source packages, but no external runtime service is required. Verify paths under a non-root deployment base as well as local development.

### Lightmap binding

Use the manifest as data rather than duplicating its mesh/material lists:

| Atlas | Resolution | Current intensity |
| --- | --- | --- |
| Floor | 1024 × 1024 | 3.75 |
| Walls | 2048 × 2048 | 4.0 |
| Ceiling | 1024 × 1024 | 3.25 |
| Furniture | 1024 × 1024 | 8.0 |

1. Resolve listed materials in the loaded scene, including meshes split into multiple primitives by the loader.
2. Assert that the required second UV set survives loading and that the external texture selects channel 1 in the installed Three.js version.
3. Apply the manifest's `flipY: false` and sRGB encoding deliberately. Many lightmaps use linear HDR data; these files declare sRGB WebP, so do not substitute a generic lightmap recipe without checking the bake pipeline.
4. Preserve imported AO and its UV assignment. Do not multiply AO into base color again.
5. Respect exclusions: canvas, plaque, blinds and ornament trim. Validate their lighting separately rather than force-binding an unrelated atlas.
6. Treat intensity values as starting calibration values, not verified browser exposure. Compare before adding dynamic lights, which could double-count baked illumination.

Inspect cached material ownership before mutation; clone where independent settings are needed. Release application-owned textures and listeners on teardown without disposing resources still shared by the loader cache.

### Visual approval gate

Compare browser captures against existing standing, seated, window and apse renders. Check orientation, texture sharpness, seams, wall color, artwork color, frame contrast and ceiling brightness. Explain differences due to tone mapping or real-time shading; do not promise pixel identity with Cycles. Keep expensive shadows and post-processing off until the baseline is credible.

## 7. Navigation behavior

### Mode model

Use explicit states such as `loading`, `intro`, `standing`, `sittingDown`, `seated`, `standingUp`, `contemplation` and `error`. Store the prior stable pose for returning from contemplation. One controller owns camera position, orientation and transition progress.

Loading must finish before movement begins. Repeated actions during transitions must not queue competing animations. On focus loss, clear held inputs; on resume, clamp elapsed time to avoid jumps.

### Standing: confirmed constraints

- Eye height: **1.55 m** above the configured floor.
- Current horizontal movement uses `navigation.standing.walkable_polygon_xy`; the next increment extends it to both connected side vestibules without opening solid walls.
- Initial Blender position: **[0.55, 2.65, 1.55]**.
- Initial target: **[-2.405, 2.195, 1.84]**.
- Horizontal look is unrestricted; vertical look must allow inspecting floor and ceiling without flipping over.

**Proposed controls:** WASD/arrows to walk, pointer drag to look, visible reset and sit buttons. Provide keyboard look controls or an explicit keyboard look mode as well; walking alone is not full keyboard navigation. Do not require pointer lock. Explain bindings in a compact help panel.

Normalize diagonal input, use elapsed time rather than frame counts and handle large steps with segment checks/substeps so movement cannot tunnel through boundaries. Slide along walls rather than sticking at corners. The current polygon already includes clearance: do not blindly inset it by another 0.55 m.

The current polygon blocks even visible doorways. This is a known implementation limitation, not the final intended behavior: the user requires access to both side vestibules. Follow section 15 to connect their walkable regions through the door openings. Check furniture against the actual allowed path and add simple obstacle footprints only where needed.

### Seated: confirmed constraints

- Eye height: **1.18 m**.
- Blender rail: **Y = 0.22 m**, **X ∈ [-1.55, 1.55]**.
- Initial Blender position: **[0.65, 0.22, 1.18]**.
- Horizontal sweep: **180°**, facing into the room.
- No forward/backward walking and no movement behind the bench/window.

**Proposed controls:** left/right moves along the rail; drag or keyboard look changes orientation. Clamp yaw around the room-facing direction with consistent angle wrapping. Vertical look limits remain a tunable parameter; the agreed 180° constraint is horizontal, not a restriction to a flat view.

### Sitting and standing transitions

The rail is outside the standing polygon: its Y is 0.22 m while the polygon begins at 0.95 m. A transition cannot simply reuse standing collision clamping or it will never reach the seat.

Define a safe approach/exit point in the standing polygon and a dedicated transition corridor to the selected rail position. Animate height and position only along a validated route; do not interpolate directly across furniture or walls from arbitrary room positions.

**Proposed interaction:** enable sitting near the bench, show a clear prompt, project the nearby position onto the rail, and return to a validated nearby standing point when leaving. A global return-to-seat action, if added, needs its own safe route or a reduced-motion cut, not movement through geometry.

**P4 implementation:** a local Sit/Stand action replaces the temporary reference-view switches. Sitting is enabled only inside the front approach rectangle (configured rail X range, Blender Y 0.95–1.60 m for the current config). Travel first reaches Y 0.95 at standing height, then reaches the rail above the seat; standing reverses that last segment. Camera travel uses a distance-scaled duration (minimum 0.5 s) and cubic-bezier(.77, 0, .175, 1), with no momentum on pointer look or rail movement. Keyboard activation and reduced motion skip travel. Reset cancels any trip and restores the original standing view. These are interaction choices, not surveyed architectural facts.

### Entry and reset

**Confirmed on 2026-12-11:** the final website must show an introduction **before revealing the museum render**. Opening directly on the 3D room is temporary development behavior, not the intended finished entry. Keep the currently approved editorial direction.

Implement this entry sequence in P6, after core navigation; record the requirement now without adding an introduction in the current package. Introductory copy, duration, and whether entry uses an explicit button remain to be designed. Heavy assets may load behind the introduction, but loading and errors must remain honest and accessible.

After the introduction, reveal the room and optionally present the artwork with a short skippable camera movement. Use the existing standing pose as the provisional settled view; a seated-first opening remains adjustable. Respect reduced motion, allow skipping optional animation and keep reset tied to a documented stable pose.

### P6 entrance integration

The approved entrance study displays the existing reference painting during real room loading, with a grayscale-to-color effect and indeterminate progress. Once the scene is ready it crossfades into the matching 3D view, then the camera retreats to the right vestibule while the painting remains on its wall. The user can skip the movement; reduced motion goes to the same endpoint. Reset retains the original standing reference pose. Errors retain retry and readable artwork information. The original image remains validation-only and requires rights clearance before publication.

## 8. Artwork contemplation

- Make the canvas selectable and provide an equivalent DOM button.
- Move to a safe viewing pose derived from artwork position and dimensions; maintain a near-plane/frame margin and preserve aspect ratio.
- Reduce interface prominence without removing escape, return or accessible controls.
- Display verified title, author, date, collection and reproduction credits. Resolve any discrepancy between plaque text and catalog metadata before publishing.
- Restore the exact previous standing/seated pose and mode on exit.
- Load a higher-resolution image only on demand and only after source, dimensions and usage rights are verified. No upscaling presented as recovered detail.
- If detail exceeds the available image resolution, cap useful zoom and explain the limitation. An accessible 2D detail view may complement, not replace, the 3D room.

### P5 implementation (2026-12-12)

Select the visible canvas or use **Contemplate the painting**. The sole camera controller saves position, quaternion and stable standing/seated mode before an immediate cut to a safe artwork-facing pose. A cut avoids flying through architecture from arbitrary vestibule positions and also serves reduced-motion users. Walking, looking and bench actions pause in contemplation. **Return to exploration** or Escape restores the saved state and triggering focus; reset deliberately discards it and keeps its existing instantaneous standing behavior.

The configured +X-facing canvas and outer frame determine the viewing pose. A fixed safe distance and aspect-aware projection fit the entire frame with 20% margin, including narrow windows, without walking through the opposite wall. No detail zoom or higher-resolution asset is added. Only decorative header prominence is reduced; return, reset, help and semantic artwork content stay available.

Metadata was checked against [SMB object 965168](https://search.smb.museum/en/object/obj-965168): Gustave Courbet, *Die Welle*, 1869/1870, Alte Nationalgalerie, A I 967, 112 x 144 cm. The reconstructed plaque says 1870; the DOM explicitly explains that catalog dating takes precedence. The official catalog reproduction credits Staatliche Museen zu Berlin, Alte Nationalgalerie / Jörg P. Anders, Public Domain Mark 1.0. That is not evidence that the current rectified user reference is the same licensed image. Current 1440 x 1120 texture remains validation-only; release requires a verified replacement and asset-specific attribution. No new image download or publication is authorized by P5.

## 9. Editorial interface and accessibility

Use restrained typography, generous negative space and neutral colors. Keep controls subordinate to the painting, not styled as a game HUD or dashboard. Technical artifacts and initial UI copy follow the project's English convention unless another language is requested.

- Keep artwork text and credits in semantic HTML outside the canvas.
- Offer a usable non-WebGL route with an image, description and credits; handle unsupported rendering and load failures.
- Ensure visible keyboard focus, readable contrast and labelled controls.
- Do not intercept navigation keys while users type or interact with dialogs.
- Respect reduced motion: skip camera travel or use immediate safe pose changes; never remove functionality.
- Restore focus after opening/closing artwork information. Avoid per-frame screen-reader announcements.
- On touch devices, avoid hover-only actions and define deliberate movement/look controls before calling exploration mobile-ready.
- Do not add autoplay audio or force fullscreen.

## 10. Performance and resilience

Aim for approximately 60 FPS on suitable hardware, but set final acceptance budgets after measuring a representative medium-capability computer. A small compressed GLB does not imply low GPU memory use or low rendering cost; primitive count does not equal total draw calls with transmission and extra passes.

Record device, GPU, browser, viewport, DPR and quality settings alongside:

- Cold/warm load timing, transferred bytes and time until usable navigation.
- Frame-time median and p95 during a repeatable walk, seated sweep and contemplation transition.
- Actual renderer calls, triangles and resource counts.
- Stability after repeated mode changes, resizing, backgrounding and context loss.

Start with bounded DPR, baked lighting and no post-processing. Add adaptive quality with hysteresis so it does not oscillate. Defer the high-quality asset; avoid holding both versions in GPU memory unnecessarily. Pause unnecessary work when hidden. If an on-demand render loop is used, explicitly invalidate during input and transitions.

## 11. Work packages and acceptance gates

P1/P2 and the initial P3 main-room navigation have been implemented with functional checks recorded in `docs/browser-validation.md`; visual calibration remains open. The P3 side-vestibule extension is verified; P4 is also verified; P5–P7 are pending. Use `odd/tasks/react-experience.md` for current task and commit evidence.

| Package | Deliverable | Acceptance gate |
| --- | --- | --- |
| P1 — Foundation | Vite/React/TypeScript setup, selected dependencies, typed config adapter | Reproducible install; typecheck/build; invalid config handled |
| P2 — Visual viewer | GLB decoder, lightmaps, two reference poses, loading/error UI | Correct UVs/orientation; no missing assets; recorded browser comparison |
| P3 — Standing | Input layer, polygon collision, camera look/reset | Height invariant; no wall escapes; keyboard-only traversal |
| P4 — Seated | Rail, yaw limits, safe sit/stand transitions | Rail endpoints and 180° clamp hold; safe exit; repeated input stable |
| P5 — Contemplation | Artwork selection, focus/return, content and detail loading | Return pose preserved; accessible action parity; image rights documented |
| P6 — Editorial polish | Introduction before revealing the render, restrained UI, responsive layouts, reduced motion | Direct entry never exposes the room before the introduction; skip works; keyboard focus correct; no UI obstruction |
| P7 — Validation | Performance report, compatibility checks, accessibility audit | Measured results, remaining defects and limitations documented |

P2 must be inspected before spending time on P6. Each package includes its own tests and documentation; do not separate behavior from its verification. No deployment or remote publication is implied by completing these packages.

## 12. Verification plan

### Deterministic unit tests

Observe a failing test before implementing each applicable navigation rule, then make it pass and refactor without changing behavior.

- Coordinate conversion and its inverse; known floor, bench and artwork anchors.
- Fixed standing height; polygon edges, corners and large movement steps.
- Rail projection and endpoint clamping; seated height/Y invariants.
- Yaw bounds across angle wrapping; no rear-facing escape.
- Safe transition endpoints and interrupted/repeated commands.
- Reduced-motion transitions and restoration of the previous pose.
- Manifest lookup, missing UVs/materials and invalid configuration.

### Browser checks

Test a production build, not only the development server: cold loading, missing GLB/atlas/decoder, retry, keyboard interaction, focus loss, resize, reduced motion and non-WebGL fallback. Run real WebGL checks on representative browsers; headless success alone is not visual or performance proof.

### Evidence to retain

Create `docs/browser-validation.md` during implementation with test commands and observed results, screenshots at fixed reference poses, device/browser information, measured performance and unresolved issues. Proposed script names such as `dev`, `build`, `typecheck`, `test` and `test:e2e` must be added before documenting them as runnable.

## 13. Completion checklist

- [ ] Standing and seated browser views visually match the intended reconstruction.
- [ ] Camera constraints hold at corners, rail ends and after repeated transitions.
- [ ] Contemplation can be entered and exited with mouse, touch where supported, and keyboard.
- [ ] Loading failures and unsupported WebGL leave useful readable content.
- [ ] Reduced motion is respected throughout.
- [ ] Artwork resolution limits and resource licenses are explicit.
- [ ] Performance is measured, not inferred from export size.
- [ ] No unexpected runtime CDN/API dependency is introduced.
- [ ] Editable Blender assets and unrelated references remain unchanged.
- [ ] Reproduction instructions and all failed/skipped/pending checks are documented.

## 14. Technical references

Consulted for this plan; verify against the exact versions selected during implementation:

- [React Three Fiber: loading models](https://r3f.docs.pmnd.rs/tutorials/loading-models) — model loading and scene integration.
- [Drei: useGLTF](https://drei.docs.pmnd.rs/loaders/gltf-use-gltf) — GLTF helper and decoder configuration.
- [Three.js: GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) — supported asset extensions and loading contract.
- [Three.js: color management](https://threejs.org/manual/pages/color-management.html) — texture encoding versus rendering color space.
- [Three.js: MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html) — baked lighting and material properties.

**Next implementation step:** P5 artwork contemplation. N1–N2 below are implemented and verified as T3a; N3–N4 are implemented and verified as P4. The breakdown records the original planning sequence and current evidence lives in the task log.

## 15. Next navigation increment: ordered implementation steps

### Baseline and boundaries

- Baseline commits: `903149f` (reference viewer), `45d7343` (standing controls), `2a484ea` (verification log).
- Existing checks last passed: 7 unit tests, 5 browser tests and production build. These are historical results, not proof for future changes.
- Keep the approved appearance, model, textures, standing height, reference poses, focus cleanup and projection behavior.
- Do not add a physics dependency, rebuild Blender assets, implement mobile controls or reveal the final introduction in this increment.
- Planning is complete only when scope, checks and ownership are recorded; implementation remains pending until its tests and browser evidence exist.

### N1 — Verify the doorway and vestibule footprints

1. Compare both doorway openings and vestibule floor extents in the reconstruction script/configuration with the exported GLB. Do not infer traversability from visual openings alone.
2. Record the floor, wall thickness, jamb edges, corners and any obstacles in Blender XY meters, then use the existing browser conversion once.
3. Use current configuration as evidence, not newly surveyed measurements: left opening Y 4.01–5.76 m, right opening Y 0.56–2.31 m; vestibule depths/widths are marked estimated.
4. Confirm a traversable connection from the existing inset main-room polygon through each opening to the corresponding vestibule. The right doorway is near the bench/window: check that approach explicitly.
5. Preserve the existing main-room clearance. Derive doorway clearance from the usable opening; never apply the 0.55 m inset twice.

**Output:** verified footprint notes and test coordinates; discrepancies must be resolved before collision implementation. Main owner: parent agent. No new reconstruction dimensions presented as fact.

### N2 — Extend collision handling and prove both passages

1. Add failing deterministic tests for entry and return through each door, plus rejection through the adjacent solid wall.
2. Proposed representation: connected convex walkable regions for the main room, doorway connectors and vestibules. Confirm N1 before finalizing geometry. Keep the existing main-room polygon intact as one region.
3. Preserve the `walk` entry point, normalized diagonal speed, fixed 1.55 m height and bounded elapsed time. Reuse shared coordinate/config helpers.
4. Validate the swept movement path, not only its endpoint. Use bounded substeps or segment clipping so diagonal steps cannot cross jamb corners or jump through a wall between valid regions.
5. Slide against the external boundary of the combined regions. Internal seams must not act as walls; do not project onto a different region across solid geometry.
6. Make only the minimal controller integration needed. Reset, blur, resize and the still-fixed seated reference must remain unchanged.

**Acceptance:** walk into and back out of both vestibules; slide along their walls; never pass through jambs, the bench or outer walls. Include large-delta, seam, reverse-direction and diagonal corner cases, and preserve the previous main-room behavior outside the newly opened passages.

**Expected surfaces:** `src/domain/walking.ts`, `src/configuration/scene.ts` if an adapter is needed, `tests/viewer.test.ts`, existing browser tests and validation documentation. Add a narrow domain module only if it keeps geometry logic testable. Any new navigation config must be additive; inspect Blender consumers before touching shared JSON.

### N3 — Implement seated movement as an independent stable mode

1. Write failing rail-endpoint and yaw-limit tests before changing the controller.
2. Read rail and eye height from configuration: Blender Y = 0.22 m, X in [-1.55, 1.55] m, eye height 1.18 m.
3. Proposed mapping: A/D or left/right moves along the bench; W/S does not move off the rail. Pointer drag and I/J/K/L control looking, with clear on-screen help.
4. Define the room-facing yaw center in browser coordinates and clamp a relative angle to a 180-degree total sweep. Check angle wrapping and both limits; do not use the artwork-facing reference target as an accidental sweep center.
5. Keep vertical look within non-flipping limits. Both pointer and keyboard paths must apply identical limits.
6. Preserve keyboard focus, input cleanup and one camera owner. Keep the existing reference-view switch available until the real sit/stand flow is ready; do not label it a validated physical transition.

**Acceptance:** no rail escape, no forward walking while seated, no rear-facing yaw escape, stable bounds after long held input and mode changes. Main owner: parent agent.

### N4 — Connect standing and seated modes safely

1. Validate a bench approach and exit route against the model and collision regions. The standing polygon begins at Blender Y = 0.95 m; the rail lies outside it at Y = 0.22 m.
2. Proposed UX: enable a semantic Sit button near the bench and Stand when seated. Select the nearest valid rail point and a safe standing exit; do not animate directly from a remote vestibule through walls.
3. Add explicit stable and transitional modes. A single controller owns the camera; repeated commands must not queue competing motion.
4. Define reset, focus loss and interruption behavior before implementation. Proposed policy: clear movement inputs, allow reset to cancel safely, and ignore duplicate sit/stand commands during a transition.
5. Animate along the validated approach, including the height change. Respect reduced motion with an immediate valid destination, not removal of the sit/stand action.
6. Update help, focus handling and tests with the behavior, not as separate disconnected work.

**Acceptance:** safe paths and endpoints, no bench/wall clipping, no competing camera writes, repeatable entry/exit, working reduced-motion and keyboard flows. Transition duration/easing remain tunable rather than museum facts.

### N5 — Verify and record each coherent increment

- Observe RED, GREEN and refactor for each applicable navigation rule; preserve existing reference and input-lifecycle tests.
- Run `pnpm test`, `pnpm build` and `pnpm test:e2e` after integration. Record actual outcomes, not expected passes.
- For changed shared behavior, compare unaffected reference poses, main-room routes, reset and resize against the baseline. Add regressions for unintended differences.
- Exercise a production build through both side doors, rail endpoints and sit/stand cycles. Check doorway clipping and furniture visibility; automated math tests alone do not prove visual alignment.
- Record commands, browser/device, failures, screenshots where useful, and unresolved limitations in `docs/browser-validation.md`.
- A change to the shared camera/collision contract is risk item 3 and needs a scoped independent verifier after self-checks. That verifier is separate from the user's deferred Gentle AI review.
- Native Gentle AI review remains reserved for the separate chat. Do not replay the obsolete consent envelope or claim native approval.
- Update task/commit evidence only after observed checks. No push, PR or deployment is implied.

### Ownership and delegation register

**Actual delegation for this planning request: none.** The parent inspected the existing plan, config, camera and tests, then wrote this breakdown. No SubQ/Savant task was launched, and their availability was not tested. No substitute model was used.

**Implementation update (2026-12-11):** the subsequent authorized T3a increment delegated only N1's read-only footprint extraction to OpenCode / `subq/subq-savant-latest`. The handoff is complete and parent-checked against the reconstruction script; see D1 in the task log for exact identity and evidence. The parent owns N2 collision code/tests. This supersedes the pending owner assignment for N1 below, not the historical planning record.

| Work | Planned owner | Delegation status / reason |
| --- | --- | --- |
| N1–N2 geometry and collision | Parent; SubQ Savant supplied read-only N1 evidence | Complete in 5316ddc; parent implementation and independent verification passed |
| N3–N4 camera and transitions | Parent | P4 complete; shared controller and input state implemented inline, independent verification passed |
| Small evidence-summary or help-copy task | SubQ with Savant only if worthwhile | Not launched; candidate only once behavior and exact evidence are fixed |
| N5 high-risk verification | Codex gpt-6.1-sol, medium | T3a and P4 completed PASS; later increments require their own applicable checks |

If a genuinely simple task is later delegated, first check provider/model availability; never silently substitute. Record its task ID, exact provider/model, narrow scope/files, status, returned evidence and parent acceptance in the task log. The parent retains implementation decisions and Git ownership. Do not split core code from its required tests just to create a small delegation.

### After navigation

Proceed to P5 artwork contemplation, then P6 introduction/editorial polish and P7 measured compatibility/performance validation. Accessibility and reduced motion belong in each affected increment, not only at final polish. Both side vestibules are part of this room's navigation scope; unrelated additional museum galleries remain out of scope.
