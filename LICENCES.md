# CutMint — licences and credits

## Built-in music (assets/music/)
All tracks are 90-second loops cut from works by **Kevin MacLeod** (incompetech.com),
licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**
— https://creativecommons.org/licenses/by/4.0/

| File | Track |
|---|---|
| carefree-loop.mp3 | "Carefree" — Kevin MacLeod |
| chill-wave-loop.mp3 | "Chill Wave" — Kevin MacLeod |
| call-to-adventure-loop.mp3 | "Call to Adventure" — Kevin MacLeod |
| bit-quest-loop.mp3 | "Bit Quest" — Kevin MacLeod |
| airport-lounge-loop.mp3 | "Airport Lounge" — Kevin MacLeod |
| cut-and-run-loop.mp3 | "Cut and Run" — Kevin MacLeod |

These loops are shared with the Playpocket fleet library, where the same
attribution applies. If you export a video using a built-in track, keep the
credit ("Music by Kevin MacLeod, CC BY 4.0") in your video description.

## Additional built-in loops (assets/music/)
Four more 90-second loops by **Kevin MacLeod** (incompetech.com), merged
from SoundMint's loop library, licensed under **Creative Commons
Attribution 4.0 International (CC BY 4.0)**
— https://creativecommons.org/licenses/by/4.0/
(SoundMint's other two loops, "Bit Quest" and "Carefree", duplicate the
tracks already in assets/music/ above and were not copied twice.)

| File | Track |
|---|---|
| aces-high-loop.mp3 | "Aces High" — Kevin MacLeod |
| big-mojo-loop.mp3 | "Big Mojo" — Kevin MacLeod |
| ice-flow-loop.mp3 | "Ice Flow" — Kevin MacLeod |
| take-the-lead-loop.mp3 | "Take the Lead" — Kevin MacLeod |

If you export a video using one of these tracks, keep the credit
("Music by Kevin MacLeod, CC BY 4.0") in your video description.

## Video engine
Rendering and analysis use **FFmpeg** (https://ffmpeg.org) via
**FFmpeg.wasm** (@ffmpeg/ffmpeg 0.12.15, @ffmpeg/core 0.12.10, @ffmpeg/util
0.12.2), loaded at runtime from the jsDelivr CDN. FFmpeg is licensed under
the LGPL/GPL (the wasm core build includes libx264, a GPL component).
CutMint's own code calls FFmpeg as a separate program/library and does not
modify it.
The @ffmpeg/ffmpeg class worker (`assets/js/ffworker/worker.js`, `const.js`,
`errors.js`) is vendored verbatim from the @ffmpeg/ffmpeg 0.12.15 npm package
(MIT © FFmpeg.wasm authors) because its relative imports cannot resolve inside
a blob-URL module worker; it is served same-origin, unmodified.

## CutMint code
CutMint's own source in this repository is the product of the WebMint fleet.
