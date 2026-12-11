# React Museum Experience — Implementation Plan

Build the interactive *Die Welle* experience with **React, TypeScript, Vite, Three.js and React Three Fiber**, using the existing reconstructed museum rather than rebuilding its architecture in the browser.

**Status:** implementation in progress; P1/P2 reference viewer implemented and functionally verified. User approved the current visual direction on 2026-12-11. Free navigation, introduction and final calibration remain pending. This document does not authorize deployment or certify browser performance; details marked **proposed** remain adjustable.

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
- Horizontal movement inside `navigation.standing.walkable_polygon_xy`.
- Initial Blender position: **[0.55, 2.65, 1.55]**.
- Initial target: **[-2.405, 2.195, 1.84]**.
- Horizontal look is unrestricted; vertical look must allow inspecting floor and ceiling without flipping over.

**Proposed controls:** WASD/arrows to walk, pointer drag to look, visible reset and sit buttons. Provide keyboard look controls or an explicit keyboard look mode as well; walking alone is not full keyboard navigation. Do not require pointer lock. Explain bindings in a compact help panel.

Normalize diagonal input, use elapsed time rather than frame counts and handle large steps with segment checks/substeps so movement cannot tunnel through boundaries. Slide along walls rather than sticking at corners. The current polygon already includes clearance: do not blindly inset it by another 0.55 m.

The polygon keeps visitors in the intended room even where doorways are visible. Check furniture against the actual allowed path and add simple obstacle footprints only where needed.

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

### Entry and reset

**Confirmed on 2026-12-11:** the final website must show an introduction **before revealing the museum render**. Opening directly on the 3D room is temporary development behavior, not the intended finished entry. Keep the currently approved editorial direction.

Implement this entry sequence in P6, after core navigation; record the requirement now without adding an introduction in the current package. Introductory copy, duration, and whether entry uses an explicit button remain to be designed. Heavy assets may load behind the introduction, but loading and errors must remain honest and accessible.

After the introduction, reveal the room and optionally present the artwork with a short skippable camera movement. Use the existing standing pose as the provisional settled view; a seated-first opening remains adjustable. Respect reduced motion, allow skipping optional animation and keep reset tied to a documented stable pose.

## 8. Artwork contemplation

- Make the canvas selectable and provide an equivalent DOM button.
- Move to a safe viewing pose derived from artwork position and dimensions; maintain a near-plane/frame margin and preserve aspect ratio.
- Reduce interface prominence without removing escape, return or accessible controls.
- Display verified title, author, date, collection and reproduction credits. Resolve any discrepancy between plaque text and catalog metadata before publishing.
- Restore the exact previous standing/seated pose and mode on exit.
- Load a higher-resolution image only on demand and only after source, dimensions and usage rights are verified. No upscaling presented as recovered detail.
- If detail exceeds the available image resolution, cap useful zoom and explain the limitation. An accessible 2D detail view may complement, not replace, the 3D room.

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

P1/P2 have been implemented with functional checks recorded in `docs/browser-validation.md`; visual calibration remains open. P3–P7 are pending. Use `odd/tasks/react-experience.md` for current task and commit evidence.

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

**Next implementation step:** P1 and P2, stopping at a visually validated browser baseline before developing the full navigation experience.
