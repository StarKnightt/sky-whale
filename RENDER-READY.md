# Ready to render: sky whale

> **Update, 16 December 2026:** you gave the go at 16:46 and the film is rendered. See [DONE.md](DONE.md). The text below is from before the render.

**To start it:** create `F:\sky-whale\GO.txt`.

```powershell
New-Item F:\sky-whale\GO.txt
```

The final film has not been rendered. Nothing has been pushed and no GitHub repo has been created.

**What it is:** a 40 m humpback glides out of a glowing cloud over a seaside town at golden hour, passes low over the streets,
crosses the beach, harbour and lighthouse, and dives into the big cloud again. One take, no cuts.

**Length:** 58 seconds, 1920x1080 at 60 fps (3,480 frames), with the page's own sound.

**Render time:** about 1 hour on the RTX 4060. Three short tests with the final render settings took 0.95 to 1.04 seconds per frame.
It uses the graphics card the whole time, so don't start it while you're gaming. If it gets cut off, running it again carries on from the last finished 10 seconds.

## Six stills

These come from the film's own camera, through the same renderer the film will use. Nothing is retouched.

**0 s, the first frame.** The whale comes out of the cloud with the sun behind it.

![0 s](media/render-ready/00-opening.jpg)

**8 s, eye to eye.** The camera flies alongside, over the town.

![8 s](media/render-ready/08-eye.jpg)

**14.4 s, down in the street.** The weakest of the six: the houses are the plainest thing in the film.

![14.4 s](media/render-ready/14-street.jpg)

**23 s, over the harbour.** Its shadow crosses the water.

![23 s](media/render-ready/23-harbour.jpg)

**42 s, the climb.** It arcs up toward the big cloud.

![42 s](media/render-ready/42-climb.jpg)

**57.5 s, the end.** The sun breaks through and the picture holds on the cloud and the town.

![57.5 s](media/render-ready/57-ending.jpg)

## What is still weak

- **The street, 12 to 15 s.** Close up, the plaster and the plain wall ends still look computer-made.
- **The near clouds** are a little softer than in real photos, and a few small loose scraps float beside them.
- **The headland in shadow** has cracks and blocks now, but it is still dark and less detailed than the real cliffs in the photos.
- **The whale:** the top of the fluke is plain, the dorsal fin is a bit boxy, and its outline has a thin bright dotted edge in some frames.
- **Small things:** wobbly tiles on the church tower, white flecks in the harbour, jagged far peaks, dotted bushes on the far slopes.

## The critic

Five rounds, each with a new separate agent that had built none of it. That was the limit you set.

| Round | Major problems found | The whale |
|---|---|---|
| 1 | 9 | shape and swimming convincing, anatomy and skin fake |
| 2 | 3 | anatomy still fake (the shoulder), so I rebuilt it in Blender |
| 3 | 6 | convincing in shape, anatomy, skin and swimming |
| 4 | 3 | convincing in shape, anatomy, skin and swimming |
| 5 | 3: rock in the shade, near clouds, street houses | convincing in shape, anatomy, skin and swimming |

I fixed the three major points from round 5 after that review. **No critic has looked at those fixes**, only me, next to the same photos.

**How the whale was made:** in Blender, with my own script (`tools/blender/whale.py`), because round 2 still called its anatomy fake. Nothing was downloaded. Everything else is code in the page.

## Checked on this exact build

- **60 fps on the RTX 4060:** measured at every second of the film at 1920x1080. The slowest moment takes 13.9 ms per frame; 60 fps needs under 16.7.
- **World-check against 27 reference photos:** nothing to fix. It notes that two shots differ from the photos: alongside is darker, and the view from below has less contrast.
- **Nothing flies close to the lens:** the nearest bird over the whole path is 21.6 m away.
- **Free flight, mouse look, buttons and the phone layout** all pass, with no graphics errors.
- **Not tested on a real phone.** I only checked a phone-sized window with touch on this PC, so phone speed is unknown.

## After GO

I render the film to `media/sky-whale-film-x.mp4` for X, then make the stills, the social preview image, the README and DONE.md, and commit everything locally.
The X file will be around 290 MB. GitHub refuses files over 100 MB, so it stays on this PC and the repo gets a smaller copy.
