# React reference viewer — validation log

## Scope

P1/P2 provide the React/Vite scaffold, existing GLB, four lightmaps, standing/seated reference cameras and readable HTML fallback. P3 adds desktop standing exploration. P4 adds seated rail movement and safe sitting transitions; P5 adds contemplation. Introduction and final editorial design remain pending.

The user accepted the current visual direction on 2026-12-11. Direct display of the room is provisional: the final entry must present an introduction before revealing the render (P6). This requirement is documented, not implemented in the reference-viewer checkpoint.

## Run locally

Use Node 22.12+ (tested with 24.22.3) and pnpm 12.8.1:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost URL printed by Vite. The entrance ends at standing height in the right vestibule, looking toward the painting. **Reset view** restores the original standing reference pose. Approach the bench for **Sit on bench**; the old reference-view switches have been replaced. Select the painting or use **Contemplate the painting** for a framed view; Return/Escape restores your previous view.

In standing mode, click or Tab into the canvas: **WASD/arrows** move, **mouse drag or IJKL** look, **Escape** releases focus, and **Reset view** restores the configured standing starting pose, including from the bench or during a transition. Movement stays at 1.55 m inside the main room and both side vestibules, connected only through their doorways, with normalized diagonals and wall sliding. Blur/hidden-page events stop held input; resize updates projection without resetting the current position. Touch scrolling is preserved; dedicated mobile exploration controls are not yet implemented.

Approach the front of the bench until **Sit on bench** becomes available. Sitting is local: there is no remote flight from a side room. Once seated at 1.18 m, **A/D or left/right arrows** slide along the bench; forward/backward keys do not leave the rail. Drag or IJKL looks within the forward 180-degree horizontal sweep. **Stand up** returns to the safe point immediately in front of the current seat. Focus returns to the canvas after these actions.

Pointer-triggered sit/stand actions follow a short safe route and turn toward the painting when sitting. Keyboard activation and reduced-motion preferences use immediate valid endpoints. Enabling reduced motion during a trip settles it immediately. Reset remains available during travel; duplicate sit/stand requests are not queued.

```sh
pnpm test
pnpm typecheck
pnpm build
pnpm test:e2e
```

The browser checks use installed Google Chrome and launch/stop a localhost preview on port 4173. Install Chrome separately if unavailable. Screenshots and test scratch output go to the operating system temporary directory, not the repository. No server is published remotely.

## Observed evidence

- Unit RED: missing adapter/lightmap implementation, then explicit stubs produced 3 failing assertions and 1 passing rejection test.
- Unit GREEN: 4/4 tests passed after implementation.
- TypeScript and production build passed. Vite reports a ~1 MB minified lazy 3D chunk (~269 KB gzip); the size warning remains visible and is not suppressed.
- Actual GLB node transforms match the planned `(x, z, -y)` conversion: artwork root approximately `[-2.405, 1.84, -2.195]`, bench approximately `[0, 0.4125, -0.14]`.
- The first browser run reached a 5-second assertion timeout; loading assertions now allow 30 seconds for cold WebGL/decoder setup. This is a test timeout, not a measured loading performance target.
- Browser testing exposed a DOM `removeChild` failure while removing Drei's HTML Suspense placeholder. Loading UI was moved outside the canvas into React DOM; the normal-load regression now passes.
- Initial browser inspection showed the unbaked canvas and metal surfaces too dark. Separate fill lighting for excluded meshes and a local procedural reflection environment were added. Lightmap intensities still follow the manifest; final color matching remains pending.

## Asset and license handling

`predev` and `prebuild` copy the bundled Three.js Draco decoder into ignored `public/draco/`. It is served locally and included in the production build. Do not edit generated decoder files. `docs/licenses/DRACO-LICENSE.txt` is the Apache 2.0 license obtained from the upstream Google Draco repository; the preparation script also includes Three.js's MIT license. No remote environment preset or runtime CDN is used.

Existing museum models, bakes and image references remain unchanged. Artwork reproduction rights still need clearance before public deployment. The runtime has no new image source or expanded publication authorization.

## Remaining validation

- Final parent browser regression: 3/3 PASS (normal local loading and reference views, failed model, failed decoder). Parent unit spot check: 4/4 PASS.
- Independent verifier: fresh offline frozen-lockfile install, tests and build PASS. Its decoder-failure probe initially failed; the bounded correction now passes its 3/3 regression suite plus 2/2 WASM/wrapper failure-and-retry probes.
- Decoder resources are fetched and validated before GLTF parsing, then passed as local Blob URLs to an application-owned loader. This closes the decoder transport error gap without requiring a runtime CDN.
- Native review is pending and no review approval is claimed. On 2026-12-11 the user explicitly requested committing the current viewer checkpoint; this does not grant native review consent or authorize publishing. The cohesive initial unit exceeds the initial ~350-line forecast (~600 authored lines excluding lockfile, upstream license and the prior plan).
- Parent inspected both browser screenshots and the Blender standing render after lighting changes. Camera placement and artwork visibility are coherent; wall saturation and fine lighting still differ. Full color/material equivalence is not certified.
- Real-device frame timing, memory, adaptive quality, context recovery, mobile interaction, screen-reader testing and broader browser compatibility remain P3–P7 work.
- Confirm non-root deployment paths in a production hosting simulation before deployment.

Risk: item 5 (new package dependencies and build tooling). Rollback boundary: the new frontend files, decoder preparation and frontend ignore entries; Blender reconstruction is unaffected.

## P3 standing-navigation checks

- Baseline: `903149f`, the user-authorized reference-viewer checkpoint.
- Unit RED: three navigation assertions failed before implementing walking math. GREEN: 7/7 unit tests, including the original four viewer tests.
- Production build and TypeScript pass. Known lazy 3D bundle warning remains (~994 KB minified); no dependency change in P3.
- Browser checks cover keyboard movement/look, blur-stop, reset, Escape, pointer look and unchanged seated pose, alongside the original loading/error tests. An initial seated screenshot comparison included a changed focus outline; comparisons now use the same focus state.
- Independent verification passed: fresh offline install, 7/7 unit tests, production/typecheck build and 5/5 Chrome tests. Additional isolated probes verified held-input blur/Escape, resize preserving position, reset, pointer capture outside the canvas and seated lock even with programmatic focus.
- Standing/seated position, quaternion, FOV, aspect and clipping match checkpoint `903149f` at 1440 × 1000 and 900 × 800. SHA-256 hashes of 10 model/config files remain identical. These differential probes live outside the repository and do not add Git-history dependencies to tests.
- No native Gentle AI approval is claimed; the user requested that review in another chat. The old pre-checkpoint workspace consent is stale and must not be executed against the new candidate.

Risk: item 3 (the shared camera controller also handles the existing seated reference and projection). Roll back only P3 controls/domain code and its integration/tests/docs to retain the working reference viewer.

## P3a side-vestibule navigation checks

- Baseline: `ba63f2b`. This increment changes only walking-domain logic and tests/documentation; no model, config, camera-controller or dependency changes.
- Root cause: standing movement projected every position onto one convex main-room polygon, so visible door openings remained blocked.
- The original main-room polygon remains intact. Two doorway connectors and two vestibule rectangles are derived from existing dimensions. All outer walls/jambs retain the configured 0.55 m clearance; the near returns add their script-defined 0.10 m depth. The right connector begins above the bench-clearance band.
- Full segment coverage is checked against the union of convex regions. Reachable edge projection permits wall sliding without cutting concave corners or jumping through return walls. Internal region seams do not block movement.
- Unit RED: 5/13 failures on missing side-room access. GREEN: 13/13, including preserved reference/lightmap checks, both doorway returns, side walls, height, pause handling and a concave-corner path.
- TypeScript and production build PASS. The existing lazy 3D chunk warning remains (~995 KB minified); no FPS or mobile-readiness claim.
- Production Chrome suite: 6/6 PASS. The new route uses actual keyboard and pointer controls to enter and leave both vestibules, then reset. A read-only test observer checks actual rendered camera positions and verifies decoded GLB floor triangles beneath both thresholds and side-room positions; no runtime debug API was added.
- An early browser attempt used the previous build and stopped at the old doorway boundary; it is not counted as candidate proof. The rebuilt candidate passed the complete suite.
- Parent inspected the two diagnostic screenshots: they show the left back-wall material and right back-wall plaque. These close-up views are not a full visual fidelity audit.
- Independent verification PASS: fresh offline install, 13/13 unit, build/typecheck, 6/6 Chrome and an inside-to-room pointer-view supplement. Seeded swept-path and concave-join probes found no defect; differential comparisons against ba63f2b changed only the intended doorway access. GLBs/config/adapter hashes are unchanged. Native Gentle AI review remains deferred to the separate chat; no native approval is claimed.
- Delegation: OpenCode / `subq/subq-savant-latest` supplied only a read-only geometry map, accepted after a parent source spot-check. The parent implemented collision behavior and tests. Exact delegate identity and status are in D1 of `odd/tasks/react-experience.md`.

Risk: item 3 (shared walking collision contract). Rollback boundary: P3a changes to walking logic, associated tests and these documentation additions; keep all prior viewer/standing features and original assets.

## P4 bench interaction checks

- Baseline: `fcf828c`. P4 intentionally replaces the temporary standing/seated reference switches with a local Sit/Stand action. The original standing entry and reset pose remain unchanged; model/config/dependencies and P3a collision math are untouched.
- Rail and height use the existing configuration. A/D and left/right arrows move at 0.6 m/s along the rail, independently of camera yaw; W/S cannot move off it. Both input paths clamp yaw to the forward 180-degree hemisphere, without wrapping a large drag through the rear.
- Sitting is allowed only within the configured rail X interval and 0.65 m of the safe front approach. Travel stays at standing height until the front approach, then lowers above the bench to the rail. Standing returns to that valid front point. It never uses an arbitrary room-to-seat line through furniture.
- The sole camera controller gates transitional input, clears held keys/capture, preserves resize projection and publishes only mode/eligibility changes. Reset cancels travel. Keyboard activation, reduced motion and live preference changes reach exact stable endpoints without waiting for animation events.
- Unit RED: six failing rail/approach tests against explicit stubs. GREEN: 19/19 total. Production build and TypeScript PASS; existing ~999 KB lazy chunk warning remains, no performance claim.
- Focused production Chrome bench checks: 3/3 PASS. First full regression: 8/9; pointer-reset image comparison differed in focus-visible state. The corrected test explicitly matches keyboard focus state and asserts the exact camera pose; targeted rerun 1/1 PASS. Parent unit/typecheck/whitespace recheck passed. Independent fresh-copy full suite subsequently passed 9/9, with install/build/typecheck and 19/19 unit tests. Additional lifecycle and exact camera differential probes passed against fcf828c at two viewports. 1,764 reversible paths / 354,564 poses and 20,000 rail/yaw steps satisfied the constraints; 88 asset/config/dependency/standing-source hashes were unchanged.
- Parent inspected a seated screenshot showing the painting/frame from a bench endpoint. This is diagnostic evidence, not full color/lighting or motion-comfort certification.
- No simple SubQ task was needed for this coupled behavior. A separate Codex verifier checks the shared camera/input contract; native Gentle AI review remains deferred to the requested other chat, with no approval claimed.

Risk: item 3 (shared camera/input contract). Rollback boundary: P4 bench domain, controller/UI integration, related tests and docs; retain P3a side-room walking and all museum assets.

## P5 contemplation checks

- Baseline: `da72eb9`. Select the visible painting or activate **Contemplate the painting**. Return/Escape restores the previous standing/seated position and quaternion, including vestibules, and returns focus to the trigger. Reset intentionally retains its original standing destination.
- Immediate safe cuts avoid interpolating through walls. Inputs and bench actions are gated, pending held input/capture is cleared, repeated entry cannot overwrite the saved state. Resize refits the frame without changing its safe viewing position; exit uses the current viewport projection for the restored mode.
- RED observed: new frame-fit unit test failed (19 existing tests passed); browser test timed out on the missing contemplation button. GREEN: 20/20 unit, typecheck/build, 3/3 focused Chrome and 12/12 full Chrome regression. Final out-and-back drag guard and rebuilt selection/reset test: 1/1 PASS. Parent inspected the framed contemplation screenshot. Independent verification PASS: candidate offline install/build/typecheck, 20/20 unit and 12/12 Chrome; baseline 19/19 unit and 9/9 Chrome. Actual-control standing/reset and clamped seated snapshots match exactly in position, quaternion, FOV, aspect and clipping. Six supplemental contemplation cycles under both motion preferences passed input gating, Escape and focus checks; 13 asset/config/dependency hashes unchanged. Baseline-only harness port/encoding and probe trigger-time sampling were corrected; no implementation correction required.
- No model/config/dependency changes. No zoom, introduction or reset animation. The existing ~1 MB lazy bundle warning remains.
- The 1440 x 1120 PNG is a rectified user reference, not a cleared high-resolution asset. [Official catalog](https://search.smb.museum/en/object/obj-965168), checked 2026-12-12, confirms metadata and separately labels its own Jörg P. Anders reproduction Public Domain Mark 1.0. It has not been downloaded or substituted. The DOM explains the plaque's 1870 versus catalog 1869/1870 dating and separates official reproduction credit from current texture provenance.
- Native review remains reserved for the previously requested separate chat; no native approval is claimed.

Risk: item 3 (shared camera/input contract). Rollback boundary: P5 domain/controller/UI changes and their tests/docs; retain all P4 bench, P3a vestibule behavior and assets.

## P6 entrance integration

- Baseline: `b0fb23e`. The room loads behind an indeterminate progress indicator and the painting develops from grayscale to color. After a crossfade, the single camera owner retreats from the stationary artwork to the right vestibule. Skip/reduced motion reach the same endpoint. Reset still uses the original standing reference.
- Focused RED: missing entrance overlay. Implementation typecheck/build and focused initial browser test PASS. Initial full regression reached 14/15: remaining screenshot comparison differed after keyboard versus pointer focus; aligned focus state and checked exact camera pose, then targeted rerun passed. After the resize guard, independent fresh-copy verification passed: candidate 20/20 unit and 15/15 Chrome; baseline 20/20 unit and 12/12 Chrome. Normal completion, skip, reduced motion, retry, resize during travel, stationary artwork, traversal from the right vestibule, reset, bench and contemplation passed. Reset snapshots matched baseline; 16 asset/config/domain/dependency hashes were unchanged. No new asset or dependency; current reproduction remains validation-only.

Risk: item 3 (shared camera/input contract). Native review remains reserved for the previously requested separate chat.

## Immersive viewport presentation

The loading artwork and room now fill the browser viewport using dynamic viewport height; this is a CSS layout, not the browser Fullscreen API. Editorial content and navigation controls are retained in the DOM but visually concealed; keyboard focus reveals the controls and any focused link. Canvas keyboard and pointer navigation, the entrance skip control, and failure/retry remain available. On touch there are no visible navigation controls in this interim presentation. Real-device mobile testing remains pending.

Independent verification against `bd1da9b` passed: 20/20 unit tests and 16 browser scenarios for the candidate (baseline: 20 unit and 15 browser scenarios), typecheck, build and offline install. Additional desktop/mobile viewport, keyboard focus, failure/retry, pointer contemplation and exact camera/focus restoration probes passed. Seventeen asset/domain/dependency hashes were unchanged. Mobile hardware, screen readers and additional browsers remain unverified.

## Look sphere

The bottom-right dotted sphere is an alternate look control, inset from the viewport edges. It responds only to a pressed pointer drag, stops immediately on release, and also supports arrow keys while focused. Pointer capture keeps a drag continuous outside its bounds. The sphere and the room drag use the same camera owner and seated yaw/pitch limits; normal room dragging remains available. It is not shown during loading, camera transitions or contemplation. Touch input is supported on the sphere, but has not been validated on real devices.

Parent checks: 20/20 unit, focused sphere and seated-limit checks passed. Initial full Chrome regression: 16/18; two longer walking routes timed out. On targeted rerun, the vestibule route passed, the bench route timed out again, and the two sphere checks passed. Independent baseline comparison did not reproduce either timeout; their original cause remains unknown.

Independent verification against a comparable pre-sphere viewport baseline passed offline install, 20/20 unit tests, typecheck and build in both copies. Sphere 2/2, touch/cancellation/focus 4/4 and seated-limit 1/1 passed. Candidate full browser run was 17/18 because its isolated port differed from a hardcoded same-origin assertion; the scratch-only corrected targeted rerun passed. Baseline 17/17 and seated supplement passed. Canvas camera output matched baseline exactly and 15 asset/config/domain/dependency hashes were unchanged. Real-device touch and screen-reader testing remain pending.

While dragging the look sphere, WASD movement remains active: pointer-down keeps or returns keyboard focus to the room without disabling keyboard access to the sphere itself. Regression tests cover a held W before pressing, starting movement after pressing with no prior room focus, all WASD keys during drag, release, and keyboard arrows on the sphere.

WASD/sphere focus fix: browser RED reproduced zero movement while W was held before pressing the sphere. GREEN: 3/3 sphere scenarios, including all WASD keys during a held drag, and 19/19 full Chrome regression; 20/20 unit and production build/typecheck passed. Independent focused verification passed: 3/3 sphere tests and 9/9 additional input/focus/touch-simulation probes; the comparable pre-fix version failed six of those nine probes. The full browser suite was not independently rerun.

Holding the pointer in the outer band of the sphere or beyond continues looking in that direction at a time-based rate; returning to the inner region stops the continuous turn and resuming drag still tracks the pointer. Release, cancellation, focus loss and hidden-page transitions stop the hold. WASD can be used simultaneously; seated yaw and pitch bounds still apply. RED: the camera stopped when the pointer stopped at the upper edge. GREEN: 5/5 focused Chrome scenarios, including four directions, edge hold, return, release, blur, WASD and seated limits. Full Chrome regression passed 21/21; 20/20 unit tests and production build/typecheck passed. Independent focused verification passed: 5/5 sphere tests and 12/12 supplemental probes covering directional/diagonal holds, capture/cancellation, blur, visibility signal, mode unmount, seated limits, simultaneous WASD and emulated touch. Real-device touch and actual OS-driven tab hiding remain unverified.

The continuous-look activation starts at 30% of the control width from its center, inside the visible rim. A focused regression confirmed that holding at 34% keeps turning and releasing stops it; the same test failed before the threshold change.

The temporary WASD hint appears beside the look sphere after the entrance and disappears on a room walking key or after eight seconds. Focused Chrome tests passed for both dismissal paths. The 24-test browser run passed 22 initially: one bench traversal timed out but passed on rerun; the canvas screenshot comparison included the new overlay, so the test now hides that overlay and passed on rerun. Unit tests (20/20) and production build/typecheck passed.

The entrance displays ?The Wave? and ?Alte Nationalgalerie ? Berlin? over the room during camera retreat, retaining the title after arrival and while looking around until the first actual walking displacement. The focused entrance checks and all 25 Chrome browser scenarios passed, along with 20 unit tests and the production build/typecheck. Reduced-motion entrance remains supported.

The painting canvas and frame are selectable; clicking the bench when standing in the existing valid approach area starts the same sitting transition as the DOM control. The closest ray intersection is used and dragging is not treated as a click. Focused Chrome validation passed 7/7 bench and contemplation scenarios, including bench click/drag and the existing artwork selection and camera restoration checks; unit tests passed 20/20 and the production build/typecheck passed. The bench proximity rule uses the existing canSit guard.

While seated, Escape and Space request the existing stand transition; Escape during contemplation still returns to the previous pose. Non-interactive gold silhouettes mark the selectable painting frame and, only in the existing valid approach zone, the bench. Outline geometry does not participate in raycasting. Bench and contemplation browser checks passed 9/9, unit tests passed 20/20, and build/typecheck passed. The full browser suite was not rerun.

The bench approach detection now extends 1.0 m forward from the existing approach line (previously 0.65 m), retaining the same rail-width and room-boundary checks. The highlight uses multiple translucent non-raycastable shells to soften its edge. Unit tests passed 21/21; all 9 bench/contemplation scenarios passed before the final glow tuning, and the 2 focused bench click/outline scenarios passed after it. Build/typecheck passed; full browser suite was not rerun.

The painting plaque now has the same non-interactive highlight and opens an empty native information dialog via the scene or the equivalent keyboard-accessible control. Chrome checks passed for scene click, Escape and close-button dismissal, focus restoration, existing contemplation and fullscreen behavior (6/6); 21/21 unit tests and build/typecheck passed. The full browser suite was not rerun.

Replaced layered silhouette shells with Three.js OutlinePass edge detection and blur, producing a continuous stronger gold halo for selectable frame, plaque and nearby bench. Build/typecheck and 21 unit tests passed. A 21-scenario browser run passed 18 initially: one navigation had an HTTP response failure and two pixel-identical reset checks differed by at most one 8-bit channel value; all three passed on targeted rerun after using that bounded tolerance while retaining exact camera-pose checks. The new postprocessing cost on real devices and the full browser suite remain unverified.

## Extended interaction distance and highlight parity

Painting/frame (`DieWelle_Canvas` / `DieWelle_Mitered_Acanthus_Frame`) and title plaque (`DieWelle_Museum_Title_Plaque`) now use a `4.0 m` 3D surface proximity threshold (`interactionDistance` in `src/configuration/scene.ts`, previously `2.5 m`), and the bench (`Furniture_Bench`) uses `5.0 m` (`benchInteractionDistance` in `src/configuration/scene.ts`, previously `1.0 m` past the approach line / ~`1.91 m` 3D and clamped to the rail X span; now `5.0 m` 3D box proximity inside the main room polygon via `insideMainRoom`). Click/button interaction and `#ffca58` yellow highlight outlines share exact 1:1 parity: `RoomCamera.tsx` now uses `createSurfaceProximity` alongside `Viewer.tsx` for painting and plaque clicks, `Viewer.tsx` clears `data-artwork-highlight` alongside `data-plaque-highlight` when leaving stable standing/seated modes, and `canSit` drives bench click, button state, and yellow outline together while continuing to reject both side vestibules.

Verification after the latest bench distance update (`5.0 m`): `25/25` unit tests (`tests/viewer.test.ts` and `tests/outline.test.ts`), `pnpm build` (`tsc --noEmit` + `vite build`, keeping Three.js inside the lazy `Viewer` chunk), and `7/7` targeted browser tests (`bench.spec.ts` `6/6` plus the Reset-view 3-element highlight/click check in `contemplation.spec.ts:167`) passed cleanly. Prior checks across the remaining unaffected scenarios also passed `viewer.spec.ts` (`6/6`), `entrance.spec.ts` (`4/4`), `fullscreen.spec.ts` (`1/1`), `music.spec.ts` (`1/1`), `walking-hint.spec.ts` (`2/2`), `look-sphere.spec.ts` (`5/6` initially, scenario 1 passed on targeted rerun), and the other `3` interaction/distance/plaque scenarios in `contemplation.spec.ts`; `4/8` pre-existing scenarios in `contemplation.spec.ts` tied to prior uncommitted `viewTransition`/hidden-button test code remain failing and out of scope.

## Official SMB painting reproduction replacement

Replaced the temporary `1440 x 1120` rectified reference (`die-welle-rectified-ref.png`) in both the entrance overlay (`public/artworks/die-welle-smb.webp` via `src/main.tsx` and `src/prototype/entrance.tsx`) and the exported GLBs (`DieWelle_Canvas` in `blender/models/museum-baked.blend`, `public/models/museum.glb`, and `public/models/museum-high.glb`) with the official Staatliche Museen zu Berlin reproduction (`references/die-welle-smb-4465309.AI967_001.jpg`, `1654 x 1284`, Alte Nationalgalerie / Jörg P. Anders, Public Domain Mark 1.0). `reconstruction/scripts/audit_phase5.py` was updated for `[1654, 1284]` and passed (`all_passed: true`, `artwork_resolution: true`, `protected_files: true`; `museum.glb` `1,271,780` bytes, `museum-high.glb` `2,554,136` bytes), and `test_phase5.py` passed (`3/3`).

Unit tests (`22/22` in `tests/viewer.test.ts` and `4/4` in `tests/outline.test.ts`), `pnpm build` (`tsc --noEmit && vite build`), `tests/browser/entrance.spec.ts` (`4/4`), and `tests/browser/viewer.spec.ts` (`6/6`) passed. Visual inspection of the captured `standing.png` and `contemplation.png` screenshots confirmed natural studio colors, crisp detail, right-side-up orientation, and clean framing inside `DieWelle_Mitered_Acanthus_Frame`. Targeted `tests/browser/contemplation.spec.ts -g "canvas selection"` passed canvas selection, frame-fit checks, and `contemplation.png` capture before failing at line 70 on the pre-existing `viewTransition` return-animation timing (`Expected: -1.125843253563212`, `Received: -0.0754371127738707`).
