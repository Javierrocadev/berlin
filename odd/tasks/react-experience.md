# React museum experience
Objective: implement the approved React plan incrementally. Branch: feat/react-experience. Delivery: ask-on-risk; first unit targets foundation and reference viewer (~350 authored lines, subject to adjustment).
Specification: docs/react-experience-plan.md. Runner: Vitest, TypeScript, Vite and Playwright. Baseline: 37cb7c1.

## Specs
- S1: "pues con react entonces, crea un md detallado de lo que habria que hacer" — React is selected; preserve the detailed plan.
- S2: "pues empieza crack" — begin implementing the plan. First acceptance gate is its P1/P2 foundation and reference viewer; remaining P3–P7 follow the plan after visual validation.
- S3: "punto de vista sobre un alto fijo salvo cuanto estoy sentado" — preserve configured standing 1.55 m and seated 1.18 m poses; free movement is a later package.
- S4: "No instales dependencias de pago ni utilices servicios externos sin autorización." — use open-source packages and locally served runtime assets, no publishing.
- S5: "al entrar a la web, no ver directamente el render, sino ver una intrudiccion primero" — final entry presents an introduction before revealing the room. "tenlo encuenta solo porque supongo que esto lo haremos al final" — document now; implement with P6, not in the current navigation package.

## Tasks
- T1 | S1,S2,S4 | inline (dependent foundation/viewer, no parallel writer units) | verified | offline install, 4/4 tests, TypeScript/build, independent setup verification passed | 903149f
- T2 | S2,S3,S4 | inline | implemented; final visual calibration pending | 3/3 browser tests and independent decoder correction recheck passed; source render color differences remain | 903149f
- T3 | S2,S3 | inline (one dependent camera-control unit) | verified | 7/7 unit tests, build/typecheck, 5/5 browser tests; independent camera invariants match 903149f | 45d7343
- T4 | S2,S3 | inline | pending | seated rail and safe transitions (P4) | commit pending
- T5 | S2,S4 | inline | pending | contemplation and content (P5) | commit pending
- T6 | S2,S5 | inline | pending | introduction before render, editorial motion/accessibility (P6) | commit pending
- T7 | S2,S4 | inline | pending | measured browser validation (P7) | commit pending

## Log
- L1 (2026-12-10): "pues empieza crack"
- L2: Existing plan/config/manifest inspected. No frontend package exists. Preserve all Blender assets and unrelated untracked reference images. CodeGraph CLI is not installed; use bounded direct inspection of known files.
- L3: First unit risk: item 5 (new dependencies and build setup). Requires independent verifier after self-checks. No runnable frontend tests yet; establish runner then observe RED for adapter/lightmap behavior. No browser performance or appearance claim without actual browser evidence.
- L4: Unit RED observed (3 failing assertions with stubs), GREEN 4/4. Production build passes, known ~991 KB lazy 3D chunk warning remains. Parent Chrome tests 3/3; independent isolated install/build and 3/3 tests passed. Decoder transport blocker fixed in one correction batch and independently rechecked (2/2 failure/retry probes). Final parent spot check 4/4.
- L5: No reconstruction/model edits. Browser reference views inspected; wall color/light calibration remains incomplete. Source dependencies and scripts verified; screenshots are diagnostic temp artifacts, not a 60 FPS certification.
- L6: Scope grew to ~600 authored lines for error handling and browser coverage, excluding lockfile/upstream license/prior plan. Delivery remains ask-on-risk: select stacked-to-main or feature-branch-chain before the first implementation commit. Native review still pending. Do not mark the overall feature complete.
- L7 (2026-12-11): "vale, pues hagamos commit de los cambios y sigamos, me gusta la pagina que se ve ahora mismo. me gustaria que dejases indicado como esta esto, porque mi idea es que al entrar a la web, no ver directamente el render, sino ver una intrudiccion primero. tenlo encuenta solo porque supongo que esto lo haremos al final"
- L8: User explicitly authorizes a checkpoint commit of the current cohesive viewer despite the recorded size overage; no PR/push/merge authorized and future delivery strategy remains unresolved. Current visual direction accepted; fine color calibration remains tracked. Introduction requirement S5 recorded only. Native review consent was not granted or declined; the prior workspace candidate is stale after these documentation changes and must not be resumed using its old invocation. Ordinary user-authorized commit is independent of native review.
- L9: Checkpoint 903149f created after 4/4 unit tests, typecheck and whitespace check. P3 proceeds inline with test-first collision math and keyboard/pointer checks. Risk: item 3 (the single camera controller also owns existing seated-reference and projection behavior); one scoped independent verifier follows self-checks. Native review is deferred to the separate chat requested by the user; no PASS or decline is claimed here.
- L10: P3 RED: 3 navigation tests failed before implementation; GREEN: 7/7. Independent isolated verifier passed offline install, build/typecheck, full 5/5 Chrome suite and additional focus/resize/reset/capture/seat-lock probes. Standing/seated camera position/quaternion/FOV/aspect/clipping match 903149f at two viewport sizes; 10 model/config hashes unchanged. ~300 authored lines for this cohesive unit, no dependency change. Existing lazy-bundle warning remains; mobile controls and measured performance are pending. Introduction S5 remains documentation-only.
- L11: P3 committed as 45d7343 (284 authored additions/deletions). Native assessment of this isolated unit against 903149f returned high/review_due (item 3); execution remains deferred to the user's separate review chat, with no approval or decline fabricated. No push/PR/merge. The old workspace consent is obsolete; any review must select current committed scope afresh. Verification scratch remains under OS temp because cleanup permission was previously denied.
