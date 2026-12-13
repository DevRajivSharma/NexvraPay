# NexvraPay · One Payment, Two Signals

A 40-second NexvraPay promotional film at 1920 × 1080, 16:9 and 60 frames per second. All preview assets are packaged locally. The browser preview runs offline with simulated activity.

This revision uses the official NexvraPay ribbon and both surface variants of the wordmark from the shared UI package. The browser icons and Android launcher also come from the repository. See the [style brief and branding audit](STORYBOARD.md) for asset provenance and the official domain map.

## Preview

Open `index.html` in Chrome or Edge. It autoplays silently and loops. The 16:9 stage scales to the viewport.

Open `index.html?debug=1` for playback, restart, sound and frame-accurate timeline controls. For a local file URL, append `?debug=1` in the address bar after opening the file. The keyboard shortcuts also work in the regular preview.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| R | Restart |
| D | Show or hide the timeline controls |
| M | Enable or mute the soundtrack |

`?clean=1` opens on frame zero with the controls hidden. The exporter uses this mode.

## Export

Run these commands from `marketing/promo-video` with Node.js 22 and npm. npm fetches the pinned development dependencies, Chromium and the packaged FFmpeg binaries. The finished film plays without these tools.

```sh
npm ci
npm run export
npm run verify
```

The export writes `output/NexvraPay-One-Payment-Two-Signals.mp4`. It seeks to each of the 2,400 frame times and encodes the captured frames with H.264, Rec. 709 colour and stereo AAC in a streaming-ready MP4. The 48 kHz master is mixed from time zero. Set `CHROME_PATH`, `FFMPEG_PATH` or `FFPROBE_PATH` to use your own executables.

Use `npm run review` to capture full-resolution stills throughout the film. With Python and Pillow installed, `python scripts/contact-sheet.py` assembles them into contact sheets in `output/review/`.

## Project files

- `index.html` contains the stage, UI artwork, GSAP timeline and player.
- `assets/` contains the vendor runtimes, demonstration QR, grain and soundtrack. `assets/brand/` contains byte-for-byte copies of the official visual assets. Three.js includes its MIT license. GSAP retains its standard license notice.
- `scripts/` contains the optics source, asset preparation, original soundtrack synthesis, export and verification.
- `STORYBOARD.md` documents the creative direction, timing and product sources.

The instrumental score and sound design were created for this project without third-party samples. They are included royalty-free with the film. The delivered WAV is ready to use. To regenerate it, run `python scripts/make-audio.py` with NumPy installed. To rebuild the browser runtime bundle and demo QR, run `npm run assets`.
