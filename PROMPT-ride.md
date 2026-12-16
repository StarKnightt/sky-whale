# sky whale: ride the whale (update 1)

Read PROMPT.md, PROGRESS.md and DONE.md first. Same rules as before: world-taste, pnpm, commit only as Prasenjit Nayak <92244026+StarKnightt@users.noreply.github.com> (never --author, -c user.*, or GIT_AUTHOR_*/GIT_COMMITTER_*), check `git log origin/main..HEAD --format='%an <%ae>'` before you finish. **Never push.** The repo is public now and Prasen decides when it goes up.

## What Prasen wants

A POV mode where you ARE riding the whale. The moment someone presses it they should feel "oh my god, i'm flying a whale over this town". That feeling is the whole point. Everything else stays as it is: the film, free flight and "fly next to the whale" must keep working exactly like now.

## Ride mode

- A new button "ride the whale" and key **R**. Free-flight and film stay.
- **Camera:** first person, sitting on the whale's back just behind the blowhole, low, looking forward over its head. You must see the head and the front of the back in the bottom of the frame, and both pectoral fins sweeping at the edges when it turns. The camera must never go inside the whale's body or show its inside.
- **Steering:** you steer the whale. Mouse (after click) or **A/D** and the arrows turn, **W/S** pitch down and up (or invert, whatever feels natural, but be consistent), **Shift** surges faster, **Space** slows to a glide. Phones: drag to steer, hold to surge.
- **It must feel like a 40 m animal, not a plane:** heavy, slow to turn, the body banks into turns, the tail and flukes beat harder when you surge and the camera rises and falls a little with each beat. No instant snaps.
- **Speed feel:** wind sound that rises with speed, a small FOV kick on surge, clouds you can dive into and burst out of, gulls that scatter out of your way, your shadow sliding over the roofs and the sea when you fly low.
- **Safety:** soft limits so you can't fly into the hill, the houses or the sea, and can't fly off the world. Ease the whale away instead of a hard stop, and never clip.
- **C** switches to a chase camera behind and above the whale and back again.
- Keep 60 fps on the RTX 4060 in ride mode at 1920x1080.

## Critic

Run a separate critic agent on ride-mode screenshots and a short recording. Its question: "does this feel like you are riding a giant whale through the sky over a real town?" Fix majors. Max 3 rounds.

## The clip

Plan a 20 to 30 second ride clip that sells the feeling from the first second: start already on the whale's back coming out of the glowing cloud bank toward the town, a slow bank over the roofs, a low pass over the beach and harbour, then a climb back into the golden clouds. It's driven by a scripted path, not a person, so it looks smooth.

**Render gate:** do NOT render until Prasen says so. When the ride mode is done, write `F:\sky-whale\RENDER-READY-RIDE.md` with honest stills from the clip, the critic table, fps numbers and the render time, then wait for `F:\sky-whale\GO-RIDE.txt`. Render with the same recorder and quality as the film: 1920x1080, 60 fps, H.264 High, yuv420p, about 40 Mbps, AAC 48k stereo, `-movflags +faststart`, to `media/sky-whale-ride-x.mp4` (keep it out of git, like the other X file). Then add a short "Ride the whale" section to the README and controls table, update PROGRESS.md and DONE.md, commit locally, and stop.