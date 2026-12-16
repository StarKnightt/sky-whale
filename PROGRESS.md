# sky whale: progress log

Brief: `PROMPT.md` (read it first, including the update at the end about how the whale is made).

## NEXT STEP (exact)
Refs done (27 kept, `refs/OBSERVATIONS.md`). Sky, near clouds, sea, terrain, town, beach and lighthouse are built and render on the 4060
(`node tools/shot.mjs --cams "x,y,z,lx,ly,lz,fov;..." --name foo`, output in `.shots/`).
Now building the whale in `src/whale/` (anatomy.js mesh, swim.js path and pose, skin.js bake and shading). After that: film camera,
boats, people, birds, plants, wisps, UI, sound, checks, critic rounds.

## Declare
- WORLD: a colourful seaside town on a hillside above a harbour, and one humpback-like whale, 36 m long, swimming through the air over it.
- TIME: summer evening golden hour, sun about 15 degrees up in the west-south-west, warm and bright.
- HERO SHOT: frame 0. From the air at the east end of the bay looking west: hillside town on the right, harbour and gold sea on the left, the whale's head coming out of a glowing cloud bank above the headland, the sun behind it.
- DIRECTION: world-taste #1 Golden hour coast, with the bounce light in the shadows from #14 Sunlit cliffside town. One direction, no mixing beyond that.
- CAMERA: drone, one take, about 56 s, 35-50 degree vertical field of view, never lower than rooftop height except the one street pass.
- DIALS: haze medium and growing with distance, cloud cover about 45 percent, sea state light breeze, density of town high, stylisation zero.

## Whale: how it is made
- Rule from Prasen (added after start): three.js first, code only. If the separate critic still says the whale looks fake (shape, anatomy, skin or swimming) after critic round 2, make it in Blender headless with my own python script and export a glb. Everything else stays code. Say in PROGRESS.md and DONE.md which way was used.
- Now: three.js code (attempt 1, not built yet).

## World plan (metres, x east, y up, z south to the sea)
- hill rises to the north (-z), quay near z = 40, beach to the east, headland to the west, breakwater and lighthouse curling out from the east side of the harbour.
- sun direction (-0.875, 0.259, 0.408).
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
(none yet)
