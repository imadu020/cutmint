# CutMint — SEO / query pass (11 Dec 2026)

Owner busy, autonomous lane. Fixed no-scroll app shell absolute — this pass
touched **no shell behaviour, no JS, no ads** (ads.js and every ad slot
byte-untouched; homepage change is 9 guide cards below the fold only).
Halal screen: video editing, clean. Honesty: every claim below maps to a
shipped feature; limits stated on each page. Product Hunt launch #2 after
SoundMint (15 Dec) — this pass widens the indexable surface before launch.

## 1. Keyword / query research (evidence, 11 Dec searches)

Head queries assigned: *online video editor free no watermark*,
*capcut alternative browser*, *add captions to video online* — all three
already had dedicated pages from the 9 Dec pass (homepage title,
`/capcut-alternative/`, `/add-captions-to-video/`), so this pass targeted
the next layer: single-job how-to queries competitors now win with.

What the SERPs showed:

- New browser-native rivals lead with the exact trio **free / no account /
  no watermark + footage never leaves your machine**, and honest
  "does less than CapCut in five ways" framing
  (https://www.bentocut.com/capcut-alternative ,
  https://www.video-editor.com/blog/free-capcut-alternative ,
  https://www.producthunt.com/products/indiecut).
- Free-tier truth tables are the ranking format: Clipchamp free 1080p no
  watermark; CapCut clean unless Pro assets/template outros; VEED/Kapwing/
  Descript watermark or cap free exports
  (https://zappedia.com/free-online-video-editors/ ,
  https://nimclip.com/blog/free-video-editor-without-watermark ,
  https://www.saastrials.com/guides/free-ai-video-editors).
- Caption queries are being taken by on-device Whisper tools promising
  word-by-word burned captions, no upload, no watermark
  (https://whisper.niclasberger.de/add-captions-to-video ,
  https://www.rescroll.ai/tools/add-captions-to-video ,
  https://auto-caption.app/add-subtitles-to-video).
  **Gap we cannot honestly close today:** CutMint has no file transcription
  (typed / script-karaoke / SRT / beta mic-listen only). The captions page
  already states this plainly. Named deferral, not faked.
- Single-job pages (trim / crop / speed / merge) with the tool intent in
  the title are the pattern across new entrants
  (https://freetools365.app/video-editor ,
  https://tonyskill.com/video-editor ,
  https://tubepull.com/tools/video-editor ,
  https://feyard.com/products/video-compress/).
  CutMint had **no pages** for trim, merge, speed, silence removal or
  adding music despite shipping all five — the clearest gap.

Top how-to queries for the video-promotion lane (title = plain query):
"how to trim a video online free", "how to merge videos online",
"how to speed up a video online", "how to remove silence from a video",
"how to add music to a video online", "how to add captions to a video",
"how to make a highlight reel", "capcut alternative no watermark".
The first five now have landing pages to match the videos.

## 2. On-page audit (13 pages before)

Clean already: unique titles ≤60c, meta descriptions 145–160c, canonicals,
OG/Twitter with 1200×630 image, one H1 per page, alt text present,
FAQ/Breadcrumb schema, robots.txt + sitemap, `_headers` 1h asset cache
(not immutable — URLs unfingerprinted), 404 already `noindex, follow`.
Findings fixed this pass:

- Homepage "Guides & tools" linked only 6 of 12 guide pages → now links
  all 17 (9 cards added below the fold; shell untouched).
- Guide pages' "More CutMint guides" lists were partial → 9 pages gained
  links to the 5 new job pages; every page now cross-links its cluster.
- Sitemap: 13 → **18 URLs**, exact match with pages on disk (verified by
  script), real `lastmod` (2026-12-11 only where content changed).
- Internal-link audit: **0 broken** across 18 pages; all JSON-LD parses.
- No `aggregateRating` / `VideoObject` (no real ratings / hosted demo —
  fabrication risk, unchanged policy).

## 3. Built: 5 genuine job pages (574–691 words each)

Each: intent title ≤60c, unique meta, canonical, OG/Twitter, WebPage +
BreadcrumbList + HowTo + FAQPage schema, step-by-step for the real UI,
honest-limits section, editor deep-link where a panel exists, cluster
internal links, same ad slots/footer as existing guides.

- `/trim-video-online/` — edge trim, split-out-the-middle, undo; honest:
  re-encode, not lossless stream-copy.
- `/merge-videos-online/` — up to 200 clips, mixed shapes + canvas
  backgrounds, transitions, −14 LUFS; honest: MP4-only, local render time.
- `/speed-up-video-online/` — 0.25–4× presets, 0.1–8× custom, 7 speed
  curves incl. draw-your-own, pitch-preserved audio; honest: no AI frame
  interpolation.
- `/remove-silence-from-video/` — one-click silence remover, padding
  0–1s, deep-link `/#tool=auto`; honest: loudness-based, not filler-word
  removal.
- `/add-music-to-video/` — 10 Kevin MacLeod CC BY 4.0 loops, own track,
  voiceover, ducking, beat grid, deep-link `/#tool=audio`; licensing
  stated plainly.

## 4. Own-result verification

- Unit tests: **113/113**.
- Export proof (`tools/export-proof.mjs`, system FFmpeg rendering the
  app's own argument arrays, pixel-probed): **41/41 passed**.
- No app code changed, so preview/export behaviour is identical to the
  9 Dec verified build; journey proof not re-run for content-only pages.

## 5. Deferrals (named, not faked)

- On-device Whisper transcription for captions (the SERP gap above) —
  model-weight + licensing project; captions page stays honest meanwhile.
- Font choice, video-over-video PIP, keyframes, sticker packs,
  GIF/WebM/>1080p export — carried from 9 Dec review.
- GSC query data: parked fleet-wide until websites-account login returns;
  this pass used SERP evidence instead.
