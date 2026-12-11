# React reference viewer — validation log

## Scope

First P1/P2 implementation only: React/Vite scaffold, existing GLB, four lightmaps, standing/seated reference cameras and readable HTML fallback. Free walking, rail movement, transitions, contemplation and final editorial design are not implemented yet.

The user accepted the current visual direction on 2026-12-11. Direct display of the room is provisional: the final entry must present an introduction before revealing the render (P6). This requirement is documented, not implemented in the reference-viewer checkpoint.

## Run locally

Use Node 22.12+ (tested with 24.22.3) and pnpm 12.8.1:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost URL printed by Vite. Choose **Standing · 1.55 m** or **Seated · 1.18 m**. These buttons switch reference poses instantly; they are not the future sit/stand interaction.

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
