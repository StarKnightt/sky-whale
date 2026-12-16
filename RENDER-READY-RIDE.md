# Ready to render: ride the whale

**To start it:** create `F:\sky-whale\GO-RIDE.txt`.

```powershell
New-Item F:\sky-whale\GO-RIDE.txt
```

The ride clip has not been rendered. Nothing has been pushed; the work is committed on this PC only.

**What it is:** you are already sitting on the whale when it bursts out of the glowing cloud over the town. It banks slowly over the roofs,
goes low past the beach and the harbour, surges past the lighthouse and climbs back into the golden cloud. One take, no cuts, first person all the way.

**Length:** 30 seconds, 1920x1080 at 60 fps (1,800 frames), with the ride's own sound.

**Render time:** about 30 minutes on the RTX 4060. Three short tests with the final render settings took 0.83 to 0.95 seconds per frame;
with other work running on the PC it was up to 1.15, which makes it 35 minutes. Don't start it while you're gaming.

**Try it yourself first:** open `index.html` and click "ride the whale", or press **R**.

| | Computer | Phone |
|---|---|---|
| Turn | mouse (click first), A and D, left and right arrows | drag sideways |
| Dive and climb | W and S, up and down arrows | drag down and up |
| Surge | hold Shift | hold the surge button |
| Glide | hold Space | |
| View from behind and back | C | button |
| Get on, get off | R | button |

## Eight stills

These come from the clip's own camera, through the same renderer the clip will use. Nothing is retouched.

**0.6 s, coming out of the cloud.** The town shows through in patches. The back is brown and a little dry here.

![0.6 s](media/render-ready-ride/01-cloud.jpg)

**5 s, over the town.** In level flight like this the head looks like a pointed hill and no flipper is in view. This is the weakest angle of the ride.

![5 s](media/render-ready-ride/05-town.jpg)

**8.5 s, the slow bank over the roofs.**

![8.5 s](media/render-ready-ride/08-roofs.jpg)

**13 s, low past the beach.**

![13 s](media/render-ready-ride/13-beach.jpg)

**16.6 s, toward the lighthouse with the sun ahead.**

![16.6 s](media/render-ready-ride/16-lighthouse.jpg)

**19 s, the surge along the harbour.** Up close, the white patches on the flipper have hard edges like a map.

![19 s](media/render-ready-ride/19-surge.jpg)

**24.5 s, the climb to the big cloud.**

![24.5 s](media/render-ready-ride/24-climb.jpg)

**29.5 s, into the gold.**

![29.5 s](media/render-ready-ride/29-gold.jpg)

## What is still weak

- **Level flight.** The head shrinks to a small tip. A real humpback's head is longer and flatter than it looks from this seat.
- **High over open sea** little passes by, so it feels slower than it is. I tried drifting shreds of vapour, but they looked like dirt, so I took them out.
- **The view from behind** loses the whale for a moment when it is inside a cloud, and sometimes cuts off the tip of the tail.
- **Flippers up close:** hard-edged white patches, and the barnacles look like little pots.
- **Two ring scars** on the back can read as the letters "OC" (you can see them at 5 s).
- **The water's sparkle** breaks into small blocky specks, mostly on a phone-sized screen.
- **Houses on the hillside** are spread too evenly.
- **Nobody is visible on its back** in the view from behind.

## The critic

Three rounds, each with a new separate agent that had built none of it and wasn't told about the earlier rounds. That was the limit you set.
The question was: "does this feel like you are riding a giant whale through the sky over a real town?"

| Round | Answer | Score | Major problems |
|---|---|---|---|
| 1 | mostly yes | 7/10 | 2: flippers flicked like a bird's; black stripes crawled over distant roofs |
| 2 | yes | 8/10 | 1: hard rings and grain on the whale's back when going in and out of cloud |
| 3 | yes | 8/10 | **none** |

The critics looked at stills and at frames from a recording of the live page. **None of them could hear the sound**, so nobody has judged it by ear; I only measured it.
After round 3 I changed one small thing: in a glide the back now rises and falls slowly with its breath. No critic has seen that.

## Checked on this exact build

- **60 fps on the RTX 4060 at 1920x1080.** Measured at every second of the clip: the slowest takes 13.7 ms per frame, and 60 fps needs under 16.7. Steered live for 40 seconds it ran at 81 to 168 fps. In the first two to four seconds the picture drops to 96% resolution and one frame took 60 ms; after that it is full resolution, with a single frame of 20 to 40 ms now and then.
- **It can't fly into anything.** Ten rides of up to several minutes were steered straight at the hill, the sea, the roofs, the lighthouse and the edge of the world, four of them at random. The belly never came closer than 3.8 m, the flippers 3.3 m, and it never left the world.
- **The camera never enters the body:** it stays 4 to 5 m above the spine.
- **The film is unchanged.** Nine film frames are identical to the version you last pushed, to the last bit, and the soundtrack differs by no more than two runs of the same version do.
- **Free flight, "fly next to the whale", mouse look and the phone layout** still pass, with no graphics errors.
- **Sound:** -13.3 LUFS with peaks at -1.0 dB. The wind rises with speed.
- **Not tested on a real phone,** only in a phone-sized window with touch on this PC.

## One thing for you to decide

The black stripes on distant roofs are also in the film and in free flight. I fixed them only in the ride, because you asked for the rest to stay exactly as it is.
The same fix can be switched on everywhere, but then the page would no longer match the film you already rendered.

## After GO

I render the clip to `media/sky-whale-ride-x.mp4` with the same recorder and quality as the film. That file stays on this PC, out of git.
Then I add a short "Ride the whale" part and the controls to the README, update PROGRESS.md and DONE.md, commit on this PC, and stop. I don't push.
