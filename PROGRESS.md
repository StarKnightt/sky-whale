# sky whale: progress log

Brief: `PROMPT.md` (read it first, including the update at the end about how the whale is made).

## NEXT STEP (exact)
Built and committed: everything in the brief up to the render. Critic round 1 is fixed (see below). Round 2 is out with a separate agent, looking at
`.shots/critic2/` (made by `node tools/critic-set.mjs 2`). Next: log its report here, fix, run flight-check, world-check and the bench again, then round 3.
If round 2 still calls the whale fake: Blender whale. If nothing major is left: write RENDER-READY.md with 6 stills from the film path and check for GO.txt every 60 s.
After GO: `pnpm record`, stills, OG image, README (golden-line style), DONE.md, local commit. Never push.

## Declare
- WORLD: a colourful seaside town on a hillside above a harbour, and one humpback-like whale, 36 m long, swimming through the air over it.
- TIME: summer evening golden hour, sun about 15 degrees up in the west-south-west, warm and bright.
- HERO SHOT: frame 0. From the air at the east end of the bay looking west: hillside town on the right, harbour and gold sea on the left, the whale's head coming out of a glowing cloud bank above the headland, the sun behind it.
- DIRECTION: world-taste #1 Golden hour coast, with the bounce light in the shadows from #14 Sunlit cliffside town. One direction, no mixing beyond that.
- CAMERA: drone, one take, about 56 s, 35-50 degree vertical field of view, never lower than rooftop height except the one street pass.
- DIALS: haze medium and growing with distance, cloud cover about 45 percent, sea state light breeze, density of town high, stylisation zero.

## Whale: how it is made
- Rule from Prasen (added after start): three.js first, code only. If the separate critic still says the whale looks fake (shape, anatomy, skin or swimming) after critic round 2, make it in Blender headless with my own python script and export a glb. Everything else stays code. Say in PROGRESS.md and DONE.md which way was used.
- Now: three.js code (`src/whale/`), built. Waiting for the critic.

## World plan (metres, x east, y up, z south to the sea)
- hill rises to the north (-z), quay near z = 40, beach to the east, headland to the west, breakwater and lighthouse curling out from the east side of the harbour.
- sun direction (-0.875, 0.262, 0.408).
- whale path is one closed loop, clockwise from above: out of the western cloud, east over the town, right turn over the beach, west over the harbour and lighthouse, up and into the big cloud. The film is the first part of the loop; free-fly keeps going round it.

## Film plan (one take)
| s | what is new |
|---|---|
| 0-4 | head comes out of the glowing cloud over the town, backlit, camera already moving |
| 4-8 | whole body clears the cloud, vapour pulling off the fins, shadow starts over the western roofs |
| 8-13 | camera level with the eye, skin and barnacles close, town sliding by behind |
| 13-20 | drop into the streets: belly and fins huge between the rooftops, people looking up, pigeons burst from the bell tower, shadow crosses the square |
| 20-27 | rise beside the head, over the back, blowholes, dorsal fin, beach and its umbrellas below |
| 27-34 | along to the tail, the fluke rises and falls against the sun |
| 34-41 | harbour, boats, lighthouse, beams through the cloud gaps, gold on the water |
| 41-50 | the whale arcs up and dives into the golden cloud, the sun breaks through |
| 50-56 | hold on the glowing cloud and the town, birds settling, end |

## Critic rounds
### Round 1 (separate agent, stills from `node tools/critic-set.mjs 1` against refs)
Whale: shape convincing, anatomy fake, skin fake, swimming convincing. Clouds: no pixelation, blocks or banding, but too little detail.
MAJOR: 1 fins, flukes and barnacles flash like chrome. 2 flukes and flipper tips have no thickness, flipper root is a hard cut. 3 mountains and cliffs are
vertical smears with green trim. 4 near clouds are brown smooth slabs with ruler-straight bases. 5 cirrus like combed hair. 6 roofs up close (turret at 0 s, street at 14 s).
7 wisps contain straight shards. 8 throat grooves read as wires at 0 s. 9 hillside plants like a model railway.
MINOR: ring scars too big and evenly spread, far cumulus cone peaks and outlined loops, dorsal fin too tall, lighthouse paving like wood, sea glitter stops at straight edges,
walls too saturated, aliased whale edge.
Weak pictures: 05 under, 13 dive, 06 street, 07 beach (fluke edge-on), 04 eye (too far), 08 harbour.
Fixes: the fin normals were taken from already bent positions (that was the chrome). Flukes, flippers and dorsal fin reshaped; scars smaller and in patches.
Mountains: three-plane rock with beds and cracks, spurs, broken-up crags, much denser olive scrub, terraces in patches. Clouds: lobes at three sizes, mauve shade, thin rim,
ragged base. Cirrus torn and a third as strong. Roof tiles in straight lanes, turret lanes run to the top. Wisps are curling threads. Wall paint calmer.
Cameras: eye pass at 12 m, under/street aimed up at the whole whale, beach and harbour raised so the flukes show flat, dive twice as close.
After it: flight-check PASS (nearest wall 2 m, whale 9.7 m, nearest flyer 21.3 m), world-check nothing to fix, at most 14.3 ms a frame at 1080p, ui-check and lock-check pass.
