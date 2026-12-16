# Sky whale: done (16 December 2026)

The film is rendered and the page is finished. Everything is committed locally. Nothing is pushed and there is no GitHub repo yet.

## The film (58 s, 1920x1080, 60 fps, with the page's own sound)

| File | Use it for | Size |
|---|---|---|
| `F:\sky-whale\media\sky-whale-film-x.mp4` | **posting on X** (H.264 High yuv420p, 39.5 Mbps, AAC 256k, faststart) | 275 MB |
| `F:\sky-whale\media\sky-whale-film.mp4` | the copy in the repo, also shown to browsers without WebGPU | 84 MB |
| `F:\sky-whale\media\sky-whale-film-master.mp4` | best quality, for editing | 354 MB |

The X file and the master stay on this PC, because GitHub refuses files over 100 MB.

- **Stills:** five in `media\stills\`
- **Social preview:** `media\og.png` (1280x640). Upload it in the repo settings under "Social preview".

## Run it

Open `F:\sky-whale\index.html` in Chrome or Edge. Or:

```powershell
cd F:\sky-whale
pnpm dev      # live development server
pnpm build    # rebuilds index.html after a change
pnpm record   # renders the film again (48 minutes of full GPU)
```

Add `?hud=0` to the address for a clean picture with no buttons and no star message.

## To publish

1. Create an empty repo called `StarKnightt/sky-whale`.
2. In its Settings, under Pages, set the source to **GitHub Actions**. Do this before the push, or the first deploy fails.
3. Push `main`. The page then goes live at https://starknightt.github.io/sky-whale/

## How the whale was made

In Blender, with my own script (`tools/blender/whale.py`), run without a window. Nothing was downloaded. It started as three.js code only, but
critic round 2 still called its anatomy fake, so your fallback rule applied. Its skin colours and its swimming are still code in the page, and so is everything else.

## Checked

- **The film file:** 3,480 frames, no black or frozen frames, no silent gaps, and no visible jump where the rendered pieces join.
- **60 fps on the RTX 4060:** at every second of the film the page needs 13.3 ms per frame or less at 1920x1080; 60 fps allows 16.7. Played straight through it averaged 150 fps.
- **World-check against 27 reference photos:** nothing to fix. Two notes: the alongside shot is darker than the photos, and the view from below has less contrast.
- **Nothing flies close to the lens:** the nearest bird over the whole path is 21.6 m away.
- **The page:** film, free flight, mouse look, buttons and phone layout pass. It also works from a `/sky-whale/` sub-folder like GitHub Pages, straight from disk, and shows the recording when there is no WebGPU.
- **Critic:** five rounds, the limit you set. Rounds 3, 4 and 5 found the whale convincing in shape, anatomy, skin and swimming.

After the render I changed three things on the page: the loading picture (it showed the old whale), link preview tags, and a fix for two short stutters in the sound code.
The picture and the sound of the film are the same as the page's.

## Not checked

- **The last fixes have had no outside review.** Round 5 still found three major problems: rock in the shade, the near clouds and the street houses. I fixed them and compared them with the photos myself.
- **Nobody has listened to the sound.** I only measured its level and looked for gaps.
- **No real phone has run it.** I used a phone-sized window with touch on this PC.
- **The GitHub Pages setup** has not run, because that needs the repo.

## What I would improve next, biggest first

1. **The street, 12 to 15 s.** Close up, the plaster and the plain wall ends look computer-made. It is the weakest part of the film.
2. **The near clouds** are a little softer than real ones, with a few loose scraps beside them.
3. **The headland in shadow** is dark and has less detail than real cliffs.
4. **The whale's details:** plain fluke top, slightly boxy dorsal fin, a thin bright dotted outline in some frames.
5. **Small things:** wobbly tiles on the church tower, white flecks in the harbour, jagged far peaks, dotted bushes on the far slopes.
