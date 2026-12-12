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
