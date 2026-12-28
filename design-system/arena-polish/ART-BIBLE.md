# Original Arena — Material & Lighting Art Bible

## Non-negotiable
The existing app is a 2D React/Next.js multiplayer card game. Preserve its purple/black radial arena, yellow directional ring, original card faces/backs, opponent seats, header, hand fan, prompts and actions. Do not substitute the abandoned Neo Pop interface. Do not alter room/auth/API/engine logic. Keep the home and lobby appearance intact. No new dependencies or live bot mode.

## Named assets and materials
- **arena-felt**: soft woven matte surface, roughness 0.91; purple albedo remains established by the CSS color palette. 128x128 repeat. Key light comes from upper left; dark edge and tight rim occlusion. No metallic specular hotspot.
- **card-stock**: semi-matte fine grain, roughness 0.62; neutral tile to preserve the existing saturated color faces and black/purple backs. 128x128 source, 96px CSS tiling. Subtle roughness variation, soft highlight, short paper edge and shadow.
- **arena-rim**: CSS-only dark rubber/painted edge, short underside ambient occlusion and soft reflection from the same key.
- **opponent-portrait**: existing initials/avatar artwork, contact shadow and restrained active rim; no character model or skin shader.
- **direction-ring**: original yellow ellipse, same animated direction; fixed tangent arrowheads in reduced-motion mode.
- **discard-accent**: actual active card color from the authoritative GameView. A localized radial halo rather than expensive full-area blur.
- **hand-tray**: original dark purple lower rail, restrained upper-left reflection and contact edge.

## Shared rules and performance constraints
- Key from upper left, dim cooler fill from upper right, ambient purple/black. Existing palette unchanged. Use short tight shadows on object contact, softer shadows underneath; reduce previous diffuse bloom.
- No new glass panels, camera, typography, card geometry, decals, or logo. Shadows and overlays never affect hitboxes. Do not reintroduce a fixed zoom limit.
- Use transform/translate/rotate/opacity for bounded 300ms card settle. No new perpetual per-card animation, no runtime normal-map shader, no per-opponent filters. Reduced motion keeps direction static and card settling disabled.
- Runtime texture budget ≤64 KiB total, actual 38,178 bytes of SVG wrappers (28,392 bytes of embedded PNG data before base64). Source maps contain exact PNG payloads inside text-compatible SVG wrappers; run `python scripts/generate-arena-materials.py --png-output /tmp/arena-maps` to export the true PNGs. Original source maps live outside public and are not shipped to browser. Small repeat tiles, no additional WebGL context, no new runtime loops or external CDN requests. Browser frame budget target is ~16.7ms at 60fps; measured FPS not claimed until browser profiling.
- These are genuine deterministic source maps generated from a height field, not downloaded art. Offline light bake combines albedo, finite-difference normal, roughness-dependent specular and AO; CSS composites baked overlays. This is **PBR-inspired 2D lighting**, not physically based rendering at runtime.
- Assets are original procedural data generated specifically for this repository. No outside 3D mesh/textures; no third-party licensing burden. No protected game assets were added or reconstructed. Source maps can later be reused if an authorised 3D renderer is scoped.

## User's ten-point brief mapped to the product
| Point | Scope and implementation |
|---|---|
| 1. PBR maps | 2 material sets × height/albedo/normal/roughness/AO; deterministic prebaked overlay used in-game. |
| 2. Grounding | Card edge thickness, tight contact shadows, felt/rim ambient occlusion, restrained portrait shadows. SSS not applicable to initials. |
| 3. Atmosphere/postprocess | Upper-left key, cool fill, controlled radial light falloff and local discard halo; no actual volumetric fog, SSR or filmic renderer. |
| 4. Foot sliding/locomotion | No feet or locomotion in card game. Motion translated to smooth short card settle, no layout shift. |
| 5. Secondary physics | Bounded translate/rotate settle and contact edge, no real rigid-body/ragdoll/debris; irrelevant to card game. |
| 6. Vetted meshes | No meshes needed; original numeric material assets with provenance and size cap, no hand-modeled objects. |
| 7. Art bible | This file, fixed names and material rules. |
| 8. NPC stack | Test-only strategy → tactics → validation/execution controller fed player-authorised GameView. No production bots or server changes. |
| 9. Human flaws | Test-only seeded imperfect legal decisions, missed UNO and catch windows, virtual reaction time. Combat/squad mechanics absent. |
| 10. Screenshot + bot loop | 250 offline seeded matches; deterministic actual engine fixtures for fixed-camera before/after screenshots and geometry comparisons. Real screenshot run needs browser binary. |

## UI/UX Pro Max application
Upstream SKILL.md read; targeted Python search scripts and source datasets hash-verified. Results under research/. Dark gaming/hyperrealism results highlight tactile depth but warn of performance/accessibility risks; 3D recommendation is intentionally constrained to 2D. Applied transform performance, reduced motion, visible focus, consistent elevation, and preserved the user's existing layout. No new component library.
