Before you start: install the skill this prompt uses with `npx -y skills add StarKnightt/world-taste -y`, then read its SKILL.md and follow it.

build "sky whale": a huge whale swimming slowly through the sky above a sunny seaside town at golden hour, in the browser with three.js. it should look like real cinematic drone footage of something impossible.

the idea in one line: the moment a whale glides out of the clouds over your town and everyone stops to look up.

the world:
- a colourful seaside town on a hillside above a harbour: stacked houses in warm pastel plaster with terracotta roofs, narrow stepped streets, a church bell tower, laundry lines, a market square, a lighthouse on the breakwater, fishing boats and sailboats in the harbour, a sandy beach with umbrellas. generic and original, not a copy of any real town.
- the sea: deep blue turning gold where the low sun hits it, with real waves, sparkle, foam at the breakwater and the beach.
- the sky: big real cumulus clouds lit gold and pink from the side, soft haze, sun rays (crepuscular beams) breaking through gaps. this is golden hour like a summer evening, warm and bright, never dark, never night, never rainy.
- the whale: a humpback-like whale, huge (about 30-40 m long), with real anatomy: long pectoral fins, throat grooves, knobbly head, barnacle patches, a big tail fluke, mottled dark grey back and pale belly. it swims the way real whales swim underwater: slow body undulation from the tail, fins gently steering, the whole body rolling slightly. it never looks rigid or rubbery. thin wisps of cloud trail off its fins and tail.
- the town reacts: tiny people on streets, balconies and the beach stop and look up (far away only, never close to the camera), birds scatter, boats bob. the whale's huge soft shadow slides across rooftops, the square and the beach.

the film (one continuous take, no cuts, about 45-60 s):
- 0-4 s: the first frame already stops the scroll: the town and harbour at golden hour from the air, and the whale's head emerging out of a glowing cloud bank right above it, backlit by the low sun, light spilling around its body. the camera is already moving.
- 4-20 s: the whale glides out over the town. its shadow sweeps across the rooftops, the bell tower, the market square and the beach. the camera flies alongside at eye level with its eye, then drops low over the streets so you see it huge overhead between the rooftops.
- 20-40 s: the camera rises and flies along its back toward the tail; the fluke slowly rises and falls against the sun. pass over the harbour and the lighthouse, with sun beams through the clouds and gold sparkle on the sea below.
- 40-55 s: the whale arcs up and dives into a huge golden cloud as the sun breaks through. hold on the glowing cloud and the town below for 2-3 s. end.
- something new appears every 3-4 seconds; never hold a shot where nothing happens. no slow opening.

the look:
- photoreal and warm, like real aerial footage: not stylized, not cartoon, not game graphics.
- the air is full: haze with depth, birds at several distances, light beams, cloud wisps. clean empty air looks fake.
- surfaces hold up close: weathered plaster, real roof tiles, real water, the whale's skin with real texture and wet-looking highlights.
- nothing that flies (birds, particles) may pass so close to the lens that it fills the frame or flashes. check every flying object's distance to the camera in code over the whole path.

the play (the page, not only the film):
- press play to watch the film in real time. after it ends, free-fly mode with mouse look (click to lock the pointer, esc releases), w a s d, up and down, shift for faster, and a button to fly next to the whale. the whale keeps swimming a slow loop over the town.
- sound made in code: wind, waves, gulls, distant church bells, the town murmuring, and deep slow whale song that you feel more than hear.

github repo name: StarKnightt/sky-whale
rules:
- everything procedural or code-made. no downloaded models, textures or audio unless free with a clear license.
- use my world-taste skill fully (github.com/StarKnightt/world-taste): read SKILL.md and its references first, pick the closest art direction, plan the camera shots, then pull 15-25 real reference photos with refs.mjs (humpback whales underwater and breaching, whale skin close-ups, golden-hour aerial photos of colourful mediterranean hillside harbour towns, golden-hour cumulus clouds with sun beams, golden sea from above), look at every one and keep only true matches. after every big change run world-check against those photos and go through the slop list. don't ship anything that hasn't passed the check against the real photos.
- also use the installed skills that fit: threejs-procedural-architecture, threejs-procedural-materials, threejs-volumetric-clouds, threejs-atmosphere-aerial-perspective, threejs-procedural-vfx, threejs-exposure-color-grading, threejs-camera-direction.
- critic loop: a separate critic (its own agent, not you) compares screenshots from every planned camera side by side with the reference photos and lists what looks fake or ugly, worst first. fix and repeat. max 5 rounds. log each round in PROGRESS.md.
- clouds must be soft and clean, never pixelated or blocky (upscale with a depth-aware filter and temporal accumulation if drawn at reduced resolution). check zoomed crops.
- the page runs at 60fps on an rtx 4060 and works on phone. the film recording can use heavier settings than real time (more samples, higher-res shadows, motion blur), since it is rendered frame by frame.
- copy the <!-- star-toast --> script block from the end of index.html in F:\sky-islands into this page's index.html, with the repo name changed. keep a ?hud=0 recording mode that hides all UI including it.
- use pnpm.
- git: commit only as the identity in my global git config. never pass --author or -c user.*, never copy an author from another repo. do not push and do not create the github repo: i publish it myself after checking.
- i'm away and can't answer questions. make your own calls and keep going until it's done. if the power goes out you'll be stopped: keep PROGRESS.md up to date with the exact next step.
- render gate: i play games on this pc. when you are about to render the final film, do NOT start it. write F:\sky-whale\RENDER-READY.md (what it is, length, expected render time, and 6 honest stills from the planned camera path) and wait, checking every 60 s, until F:\sky-whale\GO.txt exists. everything else (building, quick screenshots, checks) you can do any time.
- when it's done (after GO): render the full film with your own frame-by-frame recorder (?hud=0, 1920x1080 60fps, with the page's own sound) to media/sky-whale-film-x.mp4, encoded as standard h264 high yuv420p at about 40 mbps + aac 256k with faststart so X can play it, plus 4-5 stills of the best moments and an OG image for the repo social preview. write a README in the same style as github.com/StarKnightt/golden-line (read it first), with screenshots, the play link https://starknightt.github.io/sky-whale/ and my support buttons from F:\era-world\README.md. add a .github pages setup that serves the page from the repo root. commit everything locally. leave a DONE.md with run instructions, what's checked and what you'd improve next.
update from prasen (added after start):
- the whale: build it in three.js first (code only). if the separate critic still says the whale looks fake (shape, anatomy, skin or swimming motion) after critic round 2, make the whale in blender instead: drive blender headless with your own python script (E:\blender\blender-5.1.2-windows-x64\blender.exe --background --python ...), sculpt and shade it yourself with a simple spine rig for the swim, export glb into the page. nothing downloaded. everything else stays code. note in PROGRESS.md and DONE.md which way the whale was made.
