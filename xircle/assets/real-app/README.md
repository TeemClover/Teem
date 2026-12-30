# Xircle landing-page asset sources

Prepared on 2026-11-09 from the brand assets and app captures supplied for this landing-page update. Files here are optimized presentation copies; the downloaded Drive originals are retained separately in the delivery archive.

## Supplied Google Drive folders

- [Xircle UI](https://drive.google.com/drive/folders/1LcWXT9AP4r0HEAX3vy8bxMQWLoFmbUWU)
- [Logo Mix](https://drive.google.com/drive/folders/1IHvKC57HGGoJ_fRWarRrHP75I1aJ0POW)
- [Product images](https://drive.google.com/drive/folders/1duHJWFa6n5k71XMhd7VbApc2PdWgcr4G)

The Xircle and Routine X wordmarks use the supplied transparent logos. The Band, Scale, Routine X and HabiX product images use supplied product artwork, with format conversion and sizing for the web.

## Real app screens and food images

`home-ui.webp`, `sleep-ui.webp` and `move-ui.webp` come from the corresponding `XIRCLE UI - หน้าแรก.jpg`, `XIRCLE UI - Sleep Performance.jpg` and `XIRCLE UI - Move Performance.jpg` files in the UI folder. Crops remove the device status bar, account/avatar header and operating-system navigation where present. The displayed interface is captured from the real app. Its example values describe the interface and are not measurements of the visitor.

`food-bowl.png`, `food-rice.png` and `food-salad.png` are food-photo crops from the supplied `IMG_2404.PNG`, `IMG_2396.PNG` and `IMG_2343.PNG` screenshots. Only the food-photo areas are used; the original personal screenshots are not included in this public asset directory.

## Real scan recordings and posters

- `scan-demo-full.mp4`: [XIRCLE UI - AI Scan.mp4](https://drive.google.com/file/d/1tk0B2QOPBHg5v4iY6mKC_rQCsZBT1Efr/view), about 27.38 seconds.
- `scan-demo-short.mp4`: [XIRCLE UI - AI Scan 2.mp4](https://drive.google.com/file/d/1lV2q-26LK1OWLU9KEL-GFD3sm9aN4QEN/view), about 7.17 seconds.

Both recordings are cropped to 444 × 780 to remove the device status bar, account-points pill and Android navigation. Audio is removed, and the videos are encoded as H.264 with the playback metadata at the start for prompt web playback. The app background behind the result sheet was already blurred in the source recordings. `scan-poster.jpg` and `scan-short-poster.jpg` are frames from these processed recordings.

The separate interactive food demonstration on the page presents a guided example of the capture → ingredient review → nutrition flow. The real recordings remain available as explicitly labelled app footage.

## Official video cover images

The ten `video-{ID}.jpg` files were fetched from the official video artwork at `https://i.ytimg.com/vi/{ID}/hqdefault.jpg` and cropped from 480 × 360 to 480 × 270 to remove the baked-in black bars. They are self-hosted so the cover images appear before a visitor chooses to load a YouTube player.

| Video ID | Topic |
| --- | --- |
| `Eypp369NiH4` | Xircle app introduction |
| `Ya94RJWqp1c` | Xircle app values and onboarding |
| `L3K2DoHUCz4` | Xircle AI Food Scan |
| `0D8C6kEIE4c` | Android app download |
| `NYJJ75-hJiQ` | iPhone app download |
| `w31zX_f5iqI` | Xircle Band connection |
| `f0nCODpmSY0` | Xircle Band strap replacement |
| `4WHeeCpmxuM` | Xircle Scale connection |
| `03A5LSTqh6M` | Routine X introduction |
| `2ijkTj4E9Jw` | HabiX and Routine X introduction |

Titles and source links are maintained in [`../../data/official-videos.json`](../../data/official-videos.json). The source channel is [CloverX Official](https://www.youtube.com/@CloverXOfficial).

## Generated hero scene

`band-hero.webp` is an optimized version of a Higgsfield-generated product presentation scene. Generation job: `a5b28c61-541b-48e0-91ea-9fa7d06a3528`; model: `gpt_image_2_6`; requested aspect ratio: 16:9, high quality, 2K. The supplied `XIRCLE_Band 03.JPEG` was used as the product reference for a warm ivory studio setting. The rendered original is 2688 × 1520, with an optimized web copy of about 287 KB.

The hero is an AI-generated presentation scene, not a documentary product photograph. The page identifies it as a simulated product scene. The phone interface shown beside it is a separate real-app capture; no generated health measurements or generated app screens are presented as actual app output.

## Shortened playback cuts — 2026-11-09

The active landing now plays `scan-demo-fast-v2.mp4` (6.234 seconds) and `scan-demo-short-fast-v2.mp4` (5.634 seconds). These are local editorial cuts of the existing cropped, silent captures. They retain a 0.55-second scan glimpse, then hard-cut to a stable populated ingredient sheet, removing the processing wait. The short cut holds the final real nutrition frame for 1 extra second. They preserve 444×780 H.264, actual Thai UI/values, silent audio and faststart delivery. Original versions remain unchanged for provenance. Website captions identify the waiting-time edit.

Routine X story covers `routine-absorb.jpg` and `routine-build.jpg` are existing site assets from `/routinex/absorb/assets/meal-zoom-v3.jpg` and `/routinex/build/assets/build-assembly-poster.jpg`, reused for direct links to the two completed experiences.

## Card versions — 2026-12-30

The phone layout of `/xircle/` shows four app screens edge to edge. `scan-card.jpg` is `scan-short-poster.jpg` without the scroll bar caught at its right edge. `move-card.jpg` is `move-ui.webp` with 14 px more background above the title. The app content itself is unchanged.
