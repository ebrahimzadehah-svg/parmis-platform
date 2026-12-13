# PAX launch film — production source

> **فارسی:** این پوشه منبع کامل فیلم معرفی PAX است و از برنامه‌ی اصلی جداست (وابستگی‌های خودش را دارد و به منطق کسب‌وکار دست نمی‌زند). همه‌ی متن‌ها، دوربین‌ها، زمان‌بندی، موسیقی و افکت‌ها کد هستند؛ پس با تغییر PAX، فیلم دوباره ساخته می‌شود نه دوباره ضبط. وضعیت: **نمونه‌ی اولیه‌ی ۱۵ ثانیه‌ای برای تأیید مالک**؛ فیلم کامل پس از تأیید.

Status: **proof of concept v0.1** (15 s), waiting for the Product Owner's creative approval. Docs:
[creative direction](docs/CREATIVE_DIRECTION.md) · [storyboard](docs/STORYBOARD.md) · [audio and licensing](docs/AUDIO_LICENSING.md) · [pipeline decision](docs/PIPELINE.md).

## Layout

```
src/engine/timeline.ts   one clock: tempo, beats → frames, cue points (read by picture AND sound)
src/engine/camera.ts     camera keys + continuous spline, DOM-in-3D matrices (CSS3D construction), easing
src/engine/Stage.tsx     one camera, three layers: WebGL environment · DOM planes in 3D · WebGL light (screen-blended)
src/engine/gl.tsx        floor grid, haze, dust, light beams, glows (small deterministic shaders)
src/ui/*                 PAX surfaces rebuilt from the product (theme tokens from DESIGN.md / viz.ts), logo from Logo.tsx
src/data/project.ts      synthetic EPC project (fictional), within PAX's real limits
src/i18n.ts              every on-screen word, EN / FR / FA (RTL)
src/scenes/PoC.tsx       the proof of concept: world layout, camera keys, choreography
audio/dsp.mjs            small offline synthesiser (oscillators, filters, reverb, delay, sidechain, master)
audio/compose.mjs        temp score + sound design on the same cue sheet → public/audio/*.wav (stems + mix)
preview/index.html       homepage-hero style player (muted autoplay, sound toggle, pause/replay, reduced motion)
scripts/                 renders, stills, contact scan, spectrogram
```

## Commands (run inside `marketing/film`)

```bash
npm install                       # isolated from the monorepo workspaces
node audio/compose.mjs            # rebuild the score and SFX from the cue sheet
npm run studio                    # Remotion Studio: scrub, inspect, tweak live
node scripts/stills.mjs PoC 0.5 75 240 440      # quick stills (one bundle, one browser)
node scripts/frames.mjs PoC docs/frames         # storyboard style frames, full HD
```

Render (uses the local Playwright headless Chrome; WebGL through ANGLE):

```bash
CH=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell
npx remotion render src/index.ts PoC out/PAX-PoC-1080p.mp4 --browser-executable=$CH --gl=angle --codec=h264 --crf=15 --audio-codec=aac --audio-bitrate=320k
npx remotion render src/index.ts PoC out/PAX-PoC-1080p.webm --browser-executable=$CH --gl=angle --codec=vp9 --crf=28 --audio-codec=opus
npx remotion render src/index.ts PoC out/PAX-PoC-4k.mp4 --browser-executable=$CH --gl=angle --scale=2 --codec=h264 --crf=16   # 4K master
```

Compositions: `PoC` (English master), `PoC-fr`, `PoC-fa` (Persian, RTL type). Renders go to `out/` (not committed).
Preview: `node scripts/serve.mjs` (static server with HTTP Range, needed for video seeking) and open http://127.0.0.1:5196/preview/.

## Rules kept

- Only implemented PAX capabilities are shown (truth table in the creative direction). Synthetic data, labelled on screen.
- Logo geometry and colours unchanged; glow only while being drawn.
- No third-party audio in the PoC: the score is synthesised here. Licensed music needs the owner's approval of the cost first.
- Remotion licence: the PoC is made under its free evaluation terms; production use by a company of more than three people needs a paid licence (see docs/PIPELINE.md).
