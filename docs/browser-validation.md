# React reference viewer — validation log

## Scope

P1/P2 provide the React/Vite scaffold, existing GLB, four lightmaps, standing/seated reference cameras and readable HTML fallback. P3 adds desktop standing exploration. Seated rail movement, sitting transitions, contemplation and final editorial design are not implemented yet.

The user accepted the current visual direction on 2026-12-11. Direct display of the room is provisional: the final entry must present an introduction before revealing the render (P6). This requirement is documented, not implemented in the reference-viewer checkpoint.

## Run locally

Use Node 22.12+ (tested with 24.22.3) and pnpm 12.8.1:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost URL printed by Vite. Choose **Standing · 1.55 m** or **Seated · 1.18 m**. These buttons switch poses instantly; they are not the future sit/stand interaction.

In standing mode, click or Tab into the canvas: **WASD/arrows** move, **mouse drag or IJKL** look, **Escape** releases focus, and **Reset view** restores the configured starting pose. Movement stays at 1.55 m inside the main room and both side vestibules, connected only through their doorways, with normalized diagonals and wall sliding. Blur/hidden-page events stop held input; resize updates projection without resetting the walking position. Seated mode stays a fixed reference view until P4. Touch scrolling is preserved; dedicated mobile exploration controls are not yet implemented.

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
