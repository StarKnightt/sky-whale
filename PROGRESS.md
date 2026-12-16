# sky whale: progress log

Brief: `PROMPT.md` (read it first, including the update at the end about how the whale is made).

## NEXT STEP (exact)
Nothing left to build. The film was rendered after GO on 2026-12-16 (48.2 minutes), README.md and DONE.md are written, everything is committed locally.
Prasen checks it, creates the repo and pushes. Never push from here. What to improve next is at the end of DONE.md.

## Declare
- WORLD: a colourful seaside town on a hillside above a harbour, and one humpback-like whale, 40 m long, swimming through the air over it.
- TIME: summer evening golden hour, sun about 15 degrees up in the west-south-west, warm and bright.
- HERO SHOT: frame 0. From the air at the east end of the bay looking west: hillside town on the right, harbour and gold sea on the left, the whale's head coming out of a glowing cloud bank above the headland, the sun behind it.
- DIRECTION: world-taste #1 Golden hour coast, with the bounce light in the shadows from #14 Sunlit cliffside town. One direction, no mixing beyond that.
- CAMERA: drone, one take, about 56 s, 35-50 degree vertical field of view, never lower than rooftop height except the one street pass.
- DIALS: haze medium and growing with distance, cloud cover about 45 percent, sea state light breeze, density of town high, stylisation zero.

## Whale: how it is made
- Rule from Prasen (added after start): three.js first, code only. If the separate critic still says the whale looks fake (shape, anatomy, skin or swimming) after critic round 2, make it in Blender headless with my own python script and export a glb. Everything else stays code. Say in PROGRESS.md and DONE.md which way was used.
- Rounds 1 and 2 were judged on a three.js-only whale. Round 2 said: shape, skin and swimming convincing, anatomy fake (shoulder joint). So the rule applies: Blender.
- **Done: the whale is made in Blender**, headless, by my own script `tools/blender/whale.py` (nothing downloaded): body, flippers and flukes grown as one volume, sculpted pleats, knobs, folds and lids, 332 barnacles, a spine rig of 36 bones, shading data baked on the GPU.
  `node tools/blender/pack.mjs` packs it to `src/whale/whale.glb` (3 MB). The skin's colours and the swimming stay code in the page (`src/whale/skin.js`, `src/whale/swim.js`).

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

### Round 2 (new separate agent, `.shots/critic2/`)
Whale: shape convincing, anatomy FAKE (flipper lies on the body like a pipe, no shoulder), skin convincing at drone distance, swimming convincing. Clouds: no pixelation, speckle or banding.
MAJOR: 1 near clouds read as brown smoke: blurry inside, fat cream edge that stops abruptly, dripping undersides. 2 the shoulder joint. 3 smooth felt hillsides with round bushes behind the head (3-8 s).
MINOR: 4 lighthouse platform like a vinyl record. 5 vapour trails like contrails, small V splinters at their ends. 6 belly grooves thin and wobbly. 7 black seam down the back. 8 fluke tips hair-thin.
9 foil shine at 6 s. 10 boat drives into the pier at 22 s. 11 brick pattern on breakwater boulders. 12 tile ends floating off an eave at 14 s. 13 cirrus like fingerprints. 14 headland cliff like clay, house without footing.
15 far backlit clouds like cut paper. 16 straight sides on bright water patches, second horizon line. 17 fringe on the sail, white disc gulls, everyone on the beach stands, huge leaves.
Motion: head too rigid, flukes should tip their back edge against the stroke. Weak pictures: 14, 05, 13, 08.
Fixes: whale rebuilt in Blender (see above), head nods and flukes feather. Near clouds: dense firm lumps, cool lilac shade, thin rim, flat base. Hillsides in patches (oak, broom, dry grass, earth, terraces)
with three kinds of thicket. Wisps are soft puffs. Lighthouse terrace paved in blocks with kerb stones, tumbled many-sided boulders, strata in the cliffs, houses only on level ground. Far clouds with uneven bases
and shaded clefts, fainter cirrus, smeared reflections far out at sea. Sunbathers lie down, pigeons sit on the ledges, smaller leaves, rounder roof tiles, a third of the colour fringe. Boat leaves by the harbour mouth.
Street shot further back and wider so the whole whale shows; beach and harbour keep the flukes in the picture.
After it: flight-check PASS (nearest wall 1.5 m, whale 9.8 m, nearest flyer 21.7 m), world-check nothing to fix, at most 14.7 ms a frame at 1080p with the desktop's other programs running, ui-check and lock-check pass.

### Round 3 (new separate agent, `.shots/critic3/`)
Whale (the Blender one): shape, anatomy, skin and swimming all CONVINCING. So the Blender whale stays.
MAJOR: 1 street at 14 s: mannequins on near balconies, loose balcony bars, flat card laundry, a blank yellow wall, a thick aerial. 2 houses floating on the dark hill under the cloud.
3 near clouds like smoke with a wide blurred cream band and ruler-flat bases. 4 mountain textures stretched, wavy contour lines, green mush. 5 house fronts like a model kit (even windows, camouflage shutters).
6 vapour trails read as dirt.
MINOR: 7 belly grooves too even. 8 whale at 0 s lacks warm rim. 9 pale ticks under the lip. 10 jaw boxy from behind. 11 skin border like torn paper. 12 fluke edge coarse. 13 back like leather. 14 stepped cloud edges at 3 s.
15 shelves and crumbs in far clouds. 16 cirrus blobs. 17 double horizon. 18 sun path a solid slab. 19 far ridges need haze. 20 palms and trees. 21 breakwater boulders in a row. 22 sand edge a blur. 23 far flipper like a board. 24 whale outline against cloud.
Weak pictures: 06, 05, 14. Strong: 10, 08, 09.
Fixes: 1 camera now flies down inside the street between the house fronts, with the seaward row kept low so the whale is never hidden; nobody stands within 25 m of the film path; wrought-iron balconies with real uprights; sheets, shirts and
trousers with folds; thin aerials; pipes, cables and vents on walls. 2 no houses where the cloud bank rests (olive terraces instead), villas only on level ground on their own stone terraces. 3 cloud light reworked: straight sun dies within metres and
each lump shades the next, light passed on inside fades slowly into blue-grey, bases hang at different heights. 4 rock read from a solid 3D noise (no stretching), every bush on far slopes is its own round crown with light side and shadow, straight terrace walls.
5 floors, rooms and windows of different sizes, louvred shutters (shut, half shut, open), blinds, painted surrounds. 6 one ribbon per tip, full only near the cloud, short breaths in clear air.
7 grooves open and close. 9 and 11 softened. 14 cloud upscale is now filtered as the eye sees it, with a kernel that fades to zero: no steps left at 4x zoom. 15 crumbs cut. 16 cirrus halved. 17 horizon one line. 18 wind streaks break up the sun path.
19 more haze past 700 m. 22 sand ends in ragged drifts. Under and ending shots reframed.
After it: flight-check PASS (nearest wall 2 m, whale 9.8 m, nearest flyer 21.6 m), world-check nothing to fix, at most 14.6 ms a frame at 1080p, ui-check pass.

### Round 4 (new separate agent, `.shots/critic4/`)
Whale: shape, anatomy, skin and swimming all CONVINCING, nothing about it major. Clouds: no blocks, no banding.
MAJOR: 1 the shaded headland is a smooth brown lump with a straight waterline (first and last shot). 2 the big near cloud has a smooth cream band along its edge, like an outer glow. 3 planting beside the beach like a video game:
a row of equal palms with paper-cut leaves, separate trees on bare ground, plain box houses.
MINOR: loose triangles of laundry at 14 s, a blank bright gable there, back like vinyl at 18 s, furry edge on the flukes, visor-like jaw from behind, even belly folds, thin trails at 11 s, dotted slopes, opaque foam strip, black harbour water,
hard sun disc, wobbly tiles on the tower, steps along the back against the sky.
Weak pictures: 07, 06, 01. Strong: 09, 04, 03.
Fixes: 1 the open coast has buttresses, gullies the sea runs into, ledges and about 600 fallen blocks in the surf; light in the shade now has a direction (paler toward the bright west), cracks and beds read in it, shrubs cling to the cliffs.
2 how deep light gets into the near clouds is broken up by the cloud's own lumps, so the rim is thin, crinkled and missing in places. 3 palms with arching, hanging fronds in two kinds and all sizes, in groups; hedges, oleander, shrubs and low oaks grow into
one mass behind the beach; hotels with more windows and balconies. Sleeves and trouser legs hang from their garment. Gables carry an attic window, vents and mended plaster. The whale's own shadow is softer and no longer breaks up where the sun grazes
(that was the vinyl and the furry edge). Lacy foam, bottle-green harbour, softer sun, fainter trails.

### Round 5, the last (new separate agent, `.shots/critic5/`)
Whale: shape, anatomy, skin and swimming all CONVINCING. Clouds: no blocks, no steps, no banding.
MAJOR: 1 the headland's rock in the shade is soft grey smears, where the photos show hard cracks and layers. 2 the near clouds look like smoke or cotton wool: brown-black hollows beside pale lavender, soft focus.
3 the street houses: a nearly blank gable with a flat tan window, plaster like smeared marble on the near wall.
MINOR: dark scraps all over the sand, vapour trails that hang loose of the fins, the middle of the fluke ends in a point, throat grooves zigzag behind the jaw, hard-edged patches on the back at 18 s, plain grey fluke top with a black rim, boxy dorsal fin,
loose cloud scraps at the start, wobbly tiles and an edge-on cross on the tower, flecks in the harbour, dotted bright outline on the whale, saw-tooth far peaks, dotted bushes.
Weakest: 06 (street), 14 (ending), 07 (beach). Strongest: 09, 04, 08.
Fixes: 1 rock is split into blocks at two sizes, each with its own lean and its own grey, with open joints between them. 2 even, slightly warm shade instead of brown hollows, a crisper edge, fine lumps carried further out.
3 the low street houses have tiled hipped roofs and side windows; panes show a curtain, a blind or a dark room; plaster has grain, pits, rain streaks and cracks instead of soft clouds.
Minor ones fixed: nothing grows on the sand, trails stay on the fin tips, a real notch in the fluke (Blender script, rebuilt), smooth throat grooves, the patches on the back (a cloud mirrored too sharply in the skin), the cross turned to the camera.
NOT fixed: fluke top and dorsal fin, cloud scraps, tower tiles, harbour flecks, whale outline, far peaks, dotted bushes. No separate critic has seen this last set of fixes: five rounds was the limit.
Last touch after looking at the contact sheet: the sunny side of the clouds is gold and pink like the photos (they were nearly white).
After it, on the final build: flight-check PASS (nearest wall 2 m, whale 9.8 m, nearest flyer 21.6 m), world-check nothing to fix (27 photos), at most 13.9 ms a frame at 1080p (t=4), ui-check and lock-check pass.

## After GO
Film: 3,480 frames, 48.2 minutes, no errors. No black or frozen frames, and the six pieces join without a jump. X copy 39.5 Mbps H.264 High + AAC 256k.
Then: five stills, social image, moving preview, new poster, link preview tags. Two stutters fixed in the sound code (about 155 ms after play, about 130 ms when the film hands over to free flight):
the soundtrack is levelled in small steps and free flight reuses the film's noise loops. Old and new soundtrack differ no more than two renders of the same build do.
Final build: at most 13.3 ms a frame at 1080p (t=4), 150 fps on average played through, ui-check and lock-check pass, works from a sub-folder, from disk and without WebGPU.

# Ride the whale (PROMPT-ride.md)
Built: `src/ride/` (the animal's weight, the two cameras, what it may not fly into, what it scatters, the pilot, the clip), `src/audio/ride.js`, close-up skin for the part you sit on.
The film is not touched: nine film frames compared with the committed build are the same to the last bit, and the soundtrack differs by no more than two renders of one build do.
Checks: `node tools/ride-check.mjs` (ten rides flown straight at hills, sea, roofs and the edge, plus a visitor on desktop and phone), `node tools/audio-check.mjs --ride`, `node tools/record.mjs --ride`.

## Critic rounds, ride
### Round 1 (separate agent, `node tools/ride-critic.mjs 1` -> `.shots/ride-critic1/`): "mostly yes", 7/10
MAJOR
- Flippers flick in and out like a bird's and flap together in a surge. FIXED: they reach forward over about two seconds, stay as long as it leans, go back slowly, and lie along the body in a surge.
- Black zebra stripes crawl over distant roofs. FIXED in ride mode: tile rows thinner than a pixel melt into their average. (The same stripes are in the film and free flight, left alone because those must stay as they are.)
MINOR, fixed: skin dry as clay coming out of the cloud, hardly any rise and fall with the beat, tail cut off in the view from behind, back pure black on climbs.
MINOR, left: nobody visible riding, boxy corners on some clouds, near-black harbour water, plain hillside houses, little passing by high over open sea (tried drifting shreds of vapour, looked like dirt, taken out).
Found by me: the clip ended in the grey side of the cloud, now it climbs along the sunlit edge and into the gold.

### Round 2 (new separate agent, `.shots/ride-critic2/`): "yes", 8/10
MAJOR
- Going in and out of cloud: hard rings and wormy grain on the back, then the mist is gone in four frames. FIXED: a step of the cloud march that meets the skin is cut to the air left in front of it, and near the rider the cloud thickens over several metres.
MINOR, fixed: view whips at the start of a turn (the look now eases in as well as out), surge hard to see (wider kick, the seat pressed back), "click to steer" stays on screen, flippers paper white, straight threads from the fluke tips, phone buttons never fade.
### Round 3 (new separate agent, `.shots/ride-critic3/`): "yes", 8/10, no major problems. Limit of three rounds reached.
After it: a slow breath in the glide (two critics called the glide a still picture). Not seen by a critic.
Left as they are: see "What is still weak" in RENDER-READY-RIDE.md.

Waiting for `GO-RIDE.txt`. Then: `node tools/record.mjs --ride`.
