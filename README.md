# Sky Whale

A humpback the length of four buses swims out of the clouds over a small harbour town, and everyone
stops to look up. One golden hour, one drone, one take of 58 seconds, running in a browser tab. Watch
the film, then fly around in it yourself, or swim next to the whale. The town, the sea, the clouds, the
light, the swimming and the sound are all made in code, with three.js on WebGPU. The whale's body was
sculpted by a Python script in Blender.

![Moments from the film: out of the cloud, past the eye, over the street, the beach, the lighthouse, into the light](media/reel.webp)

*Frames from the film, which `tools/record.mjs` draws one at a time from the page itself. Nothing is
retouched or composited.*

<p align="center">
  <a href="https://starknightt.github.io/sky-whale/"><img src="https://img.shields.io/badge/watch_it-live-e8a860" alt="Watch it live"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e8a860" alt="MIT license"></a>
  <a href="https://github.com/StarKnightt/sky-whale/stargazers"><img src="https://img.shields.io/github/stars/StarKnightt/sky-whale?style=flat&color=e8a860" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/prasenx"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/bmc-button.png" alt="Buy me a coffee" height="44"></a>&nbsp;&nbsp;<a href="https://github.com/sponsors/StarKnightt"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/github-sponsor.svg" alt="Sponsor on GitHub" height="44"></a>
</p>

**Play it: https://starknightt.github.io/sky-whale/**

**Watch the film: [sky-whale-film.mp4](https://github.com/StarKnightt/sky-whale/raw/main/media/sky-whale-film.mp4)**
(1080p, 60 fps, with sound).

**Read the brief it was built from: [PROMPT.md](PROMPT.md).** Unedited.

It needs WebGPU, so use a current Chrome or Edge. Other browsers with WebGPU may work but are untested, and a browser
without it plays the recording instead. It was built and measured on an RTX 4060. Phones get a lighter version.

| | |
|---|---|
| ![The whale leaves the cloud above the town](media/stills/01-out-of-the-cloud.jpg) | ![Eye to eye with the whale over the rooftops](media/stills/02-eye-to-eye.jpg) |
| ![The whale over the beach and breakwater](media/stills/03-over-the-beach.jpg) | ![The whale climbs with the low sun beside it](media/stills/04-against-the-sun.jpg) |

## Running it locally

`index.html` is one self-contained file. Open it from disk in Chrome or Edge.

To change it:

```
git clone https://github.com/StarKnightt/sky-whale.git
cd sky-whale
pnpm install
pnpm dev        # live development server
pnpm build      # rebuilds index.html
```

GitHub Pages serves the root `index.html` from `main`.

## Controls

Press **play** to watch the film, or **fly it yourself**. When the film ends you are left in free flight.

| Key or action | What it does |
|---|---|
| Click | Captures the mouse for looking around. **Esc** releases it |
| **W** **A** **S** **D** or the arrows | Fly |
| **Space** or **E** / **C** or **Q** | Up / down |
| **Shift** | Faster |
| **F** or "fly next to the whale" | Keep the whale company. The mouse looks at it from any side, the wheel moves closer |
| **Space** during the film | Pause |

On a touch screen the left thumb flies, the right thumb looks around, and two buttons climb and descend.

| URL option | Effect |
|---|---|
| `hud=0` | Recording mode: the film over and over with no interface at all |
| `t=30` | Opens frozen on that second of the film |
| `cam=eye` | With `hud=0`, holds on one moment: `opening`, `emerging`, `alongside`, `eye`, `under`, `street`, `beach`, `harbour`, `back`, `sunpath`, `fluke`, `climb`, `dive` or `ending` |
| `q=low` / `q=high` / `q=film` | Forces a quality setting |

## Ride the whale

Press **R** or "ride the whale" to sit on its back, just behind the blowhole, and steer it yourself.

| Computer | Phone | What it does |
|---|---|---|
| Mouse (click first), **A** **D**, left and right arrows | Drag sideways | Turn |
| **W** **S**, up and down arrows | Drag down and up | Dive and climb |
| Hold **Shift** | Hold the surge button | Surge |
| Hold **Space** | | Glide |
| **C** | Button | View from behind, and back |
| **R** | Button | Get on, get off |

It can't fly into the hill, the houses or the sea, and it keeps 60 fps on an RTX 4060.
## What is in it

- **One whale, 40 m long**: 140,000 points in a single skin, a 36-bone rig, 332 barnacles, throat
  pleats, lip and forehead knobs, scars that gather in patches, and its own pigment map.
- **A town of 248 houses** stacked up a hill, with a church and bell tower, stepped streets, a market
  square, laundry lines, balconies, a quay with four jetties and a promenade.
- **About 900 people**. They stroll, sunbathe, lean on balconies, and stop and look up when the whale is near.
- **94 boats**, from rowing boats to yachts, and **255 birds**. The pigeons on the bell tower all go up
  at once when it passes.
- **About 43,000 trees, shrubs and thickets**: oaks, umbrella pines, cypresses, palms, broom.
- **A lighthouse** at the end of a stone breakwater, and six beach clubs of umbrellas.
- About 7,900 lines of JavaScript in `src/` and 960 lines of Python for the whale.

## How it works

### The whale

`tools/blender/whale.py` runs in Blender with no window. It grows the body, flippers and flukes as one
volume from profile curves, so the shoulders and the tail root blend the way muscle does, then carves
the pleats, the mouth, the eyelids and the folds into it, places the barnacles, bakes shading data on
the GPU and builds the rig. Nothing in it is downloaded. The page paints the skin itself and drives the bones: a slow
beat that starts behind the ribs and grows toward the tail, flukes that feather against the stroke,
fins that steer, and a body that banks into its turns. It is all a function of time, so any frame can
be drawn on its own.

### Clouds

The big clouds are balls of vapour piled into a volume and eaten at by three sizes of noise. They are
ray-marched at reduced size, steadied over several frames, and scaled up with a filter that knows the
depth of what is behind them, so edges stay soft and clean. The whale pushes the vapour aside, and its
shadow falls into the cloud. The far clouds are marched once while the page loads, into a dome that the
sea then reflects.

### Sea

Waves come from a Fourier transform on the GPU in three sizes. The sun's path is built from the glint of
each wave the pixel can still see, with foam where waves fold and where they meet the sand and the rocks.

### One light

One low sun lights everything. The town casts shadows on itself, the whale casts its own huge soft
shadow on roofs, square, beach and sea, and the clouds darken the land under them. Haze thickens with
distance and glows toward the sun.

### Nothing hits the lens

`node tools/flight-check.mjs` flies the whole film through a height map of the finished world. It
fails if the camera comes too close to a wall, a roof or the whale, or if any bird comes near the lens.

### Sound without samples

Wind, waves, gulls, church bells, the murmur of the town and the whale's song are built from oscillators
and noise through Web Audio, placed left and right by where the camera looks.

## Performance

Measured on an RTX 4060 and a Ryzen 5 7600X at 1920×1080 in headless Chromium with the frame limiter off, on
16 December 2026. 60 fps needs every frame under 16.7 ms.

| Part of the film | Time to draw a frame |
|---|---:|
| Out of the cloud, past the eye (0 to 9 s) | 8.2 to 13.3 ms |
| Down in the street (10 to 15 s) | 5.7 to 8.2 ms |
| Beach and harbour (16 to 24 s) | 6.6 to 8.4 ms |
| Along the back, lighthouse (25 to 34 s) | 6.3 to 8.4 ms |
| The climb (35 to 49 s) | 4.6 to 6.4 ms |
| Into the light (50 to 57 s) | 6.7 to 13.1 ms |

Each figure comes from stopping the film on every whole second, so a single slow frame in between would not show in it.
Played straight through, the film averaged 150 fps and 99 of 100 frames took 15 ms or less. The world is ready about 3 seconds
after the page opens.

Phones get a lighter setting with fewer plants and people, smaller shadows and cheaper clouds. If a machine cannot
hold the frame rate, the page lowers its resolution.

## What is not good enough yet

- **The street, 12 to 15 seconds in.** Close up, the plaster and the plain wall ends look computer-made.
- **Near clouds** are a little softer than in real photographs, with a few small loose scraps beside them.
- **The headland in shadow** is dark, and has less detail than a real cliff.
- **The whale's** fluke is plain on top, its dorsal fin is a bit boxy, and its outline has a thin bright dotted edge in some
  frames.
- **Small things:** wobbly tiles on the church tower, white flecks in the harbour, jagged far peaks, dotted bushes on the far
  slopes.
- **No real phone has run it yet.** The phone version was only tried in a phone-sized window on a PC.

## The film

`pnpm record` renders it: 58 seconds at 60 fps, drawn frame by frame with no screen recording. Every
frame is drawn at 3840×2160, four times across the shutter for real motion blur, and scaled down to
1920×1080. The soundtrack is rendered by the same code that plays it live. An interrupted render carries
on where it stopped.

## Tools

The test tools drive the page in headless Chromium and refuse to run on a software renderer. They were
written for Windows with an NVIDIA GPU. Install their browser once with
`pnpm exec playwright install chromium`.

| Command | What it does |
|---|---|
| `pnpm record` | Renders the film. Needs ffmpeg with NVENC |
| `pnpm flight` | The flight check described above |
| `pnpm check` | Screenshots from the film's moments, measured and set beside reference photos. The photos are not in the repository |
| `pnpm ui` / `pnpm lock` | Click through the page on a desktop and a phone layout |
| `pnpm audio` | Measures the soundtrack |
| `blender --background --python tools/blender/whale.py` | Rebuilds the whale, then `node tools/blender/pack.mjs` packs it |

## How it was built

Claude built it in Claude Code from the brief in [PROMPT.md](PROMPT.md), using the
[world-taste](https://github.com/StarKnightt/world-taste) skill for art direction: its golden hour
coast, with the bounced light of its sunlit cliffside town. A separate critic compared every planned
camera with real photographs, five rounds in all. The first whale was code only. The critic did not
believe its shoulders, so the second one was made in Blender.

## Credits

Built with [three.js](https://threejs.org) (MIT), Vite, glTF Transform, meshoptimizer, Playwright and
[Blender](https://www.blender.org).

The reference photos were used only as local visual targets. They are not part of the page, and `refs/`
is not committed or shipped. All are from Wikimedia Commons (licence texts:
https://creativecommons.org/licenses/):

| Photo | By | Licence |
|---|---|---|
| [North Greece Aerial Photo by www.artware.gr 7](https://commons.wikimedia.org/wiki/File:North_Greece_Aerial_Photo_by_www.artware.gr_7.jpg) | Savopoulos Nikolaos | CC BY-SA 4.0 |
| [Crepuscular rays color](https://commons.wikimedia.org/wiki/File:Crepuscular_rays_color.jpg) | PiccoloNamek | CC BY-SA 3.0 |
| [2020-07-01 20 17 15 Cumulus clouds and crepuscular rays just before sunset vi...](https://commons.wikimedia.org/wiki/File:2020-07-01_20_17_15_Cumulus_clouds_and_crepuscular_rays_just_before_sunset_viewed_from_Hidden_Meadow_Drive_in_the_Franklin_Glen_section_of_Chantilly,_Fairfax_County,_Virginia.jpg) | Famartin | CC BY-SA 4.0 |
| [Cumulus Congestus The Gold of Vertical Ascent](https://commons.wikimedia.org/wiki/File:Cumulus_Congestus_The_Gold_of_Vertical_Ascent.jpg) | Hibiscus Rosa Sinensis | CC BY 4.0 |
| [Cumulus clouds at sunset over the fields in Brastad 7](https://commons.wikimedia.org/wiki/File:Cumulus_clouds_at_sunset_over_the_fields_in_Brastad_7.jpg) | W.carter | CC BY-SA 4.0 |
| [Cumulus clouds at sunset over the fields in Brastad 5](https://commons.wikimedia.org/wiki/File:Cumulus_clouds_at_sunset_over_the_fields_in_Brastad_5.jpg) | W.carter | CC BY-SA 4.0 |
| [073 Humpback whale tail in Ballena Marine National Park Photo by Giles Laurent](https://commons.wikimedia.org/wiki/File:073_Humpback_whale_tail_in_Ballena_Marine_National_Park_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| [025 Humpback whale at Disko Bay (Greenland) Photo by Giles Laurent](https://commons.wikimedia.org/wiki/File:025_Humpback_whale_at_Disko_Bay_%28Greenland%29_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| [031 Humpback whale lobtailing Photo by Giles Laurent](https://commons.wikimedia.org/wiki/File:031_Humpback_whale_lobtailing_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| [Diga Camogli 02](https://commons.wikimedia.org/wiki/File:Diga_Camogli_02.jpg) | Alessio Sbarbaro | CC BY-SA 2.5 |
| [Crete, Chania, the lighthouse BW 2026-10-19 13-44-16](https://commons.wikimedia.org/wiki/File:Crete,_Chania,_the_lighthouse_BW_2026-10-19_13-44-16.jpg) | Berthold Werner | CC BY-SA 4.0 |
| [Vernazza panorama](https://commons.wikimedia.org/wiki/File:Vernazza_panorama.jpg) | СССР | CC BY-SA 2.5 ca |
| [Manarola shortly before Sunset (32282683206)](https://commons.wikimedia.org/wiki/File:Manarola_shortly_before_Sunset_%2832282683206%29.jpg) | kuhnmi | CC BY 2.0 |
| [DSC 7638 Golden sun sinks over a tranquil sea silhouetting boats and a distan...](https://commons.wikimedia.org/wiki/File:DSC_7638_Golden_sun_sinks_over_a_tranquil_sea_silhouetting_boats_and_a_distant_shoreline_as_the_water_glitters_with_evening_light.jpg) | PattayaPatrol | CC BY-SA 4.0 |
| [Camogli porto barche](https://commons.wikimedia.org/wiki/File:Camogli_porto_barche.jpg) | Paolo da Reggio | Public domain |
| [Vernazza, Via Roma - panoramio](https://commons.wikimedia.org/wiki/File:Vernazza,_Via_Roma_-_panoramio.jpg) | jim walton | CC BY 3.0 |
| [Menton-toitures](https://commons.wikimedia.org/wiki/File:Menton-toitures.jpg) | Rundvald | Public domain |
| [Dubrovnik Old Town 1](https://commons.wikimedia.org/wiki/File:Dubrovnik_Old_Town_1.jpg) | kallerna | CC BY-SA 4.0 |
| [View old city of Dubrovnik-7](https://commons.wikimedia.org/wiki/File:View_old_city_of_Dubrovnik-7.jpg) | László Szalai (Beyond silence) | Public domain |
| [001 Humpback whale breaching in Ballena Marine National Park Photo by Giles L...](https://commons.wikimedia.org/wiki/File:001_Humpback_whale_breaching_in_Ballena_Marine_National_Park_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| [026a Humpback whale jump and splash Photo by Giles Laurent](https://commons.wikimedia.org/wiki/File:026a_Humpback_whale_jump_and_splash_Photo_by_Giles_Laurent.jpg) | Giles Laurent | CC BY-SA 4.0 |
| [Humpback whale with her calf](https://commons.wikimedia.org/wiki/File:Humpback_whale_with_her_calf.jpg) | National Marine Sanctuaries | CC BY 2.0 |
| [Humpback whale (Megaptera novaeangliae) calf Moorea 2](https://commons.wikimedia.org/wiki/File:Humpback_whale_%28Megaptera_novaeangliae%29_calf_Moorea_2.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| [Humpback whale (Megaptera novaeangliae) calf Moorea 3](https://commons.wikimedia.org/wiki/File:Humpback_whale_%28Megaptera_novaeangliae%29_calf_Moorea_3.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| [Barnacled Humpback - panoramio](https://commons.wikimedia.org/wiki/File:Barnacled_Humpback_-_panoramio.jpg) | Annette Teng | CC BY 3.0 |
| [Decomposing male Humpback Whale (Megaptera novaeangliae) Genitalia - Clusters...](https://commons.wikimedia.org/wiki/File:Decomposing_male_Humpback_Whale_%28Megaptera_novaeangliae%29_Genitalia_-_Clusters_of_Barnacles_surround_the_Genitalia_-_3_July_2014.jpg) | Joyce Cory on Flickr as docentjoyce from Los Osos, u.s.a. | CC BY 2.0 |
| [Anim1032 - Flickr - NOAA Photo Library](https://commons.wikimedia.org/wiki/File:Anim1032_-_Flickr_-_NOAA_Photo_Library.jpg) | Aleria Jensen, NOAA/NMFS/AKFSC. | Public domain |

## Licence

MIT. See [LICENSE](LICENSE).

Built by [Prasenjit Nayak](https://prasen.dev) ([@prasenx](https://x.com/prasenx)).
