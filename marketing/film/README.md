# PAX launch film — production source

> **فارسی:** این پوشه منبع کامل فیلم معرفی PAX است و از برنامه‌ی اصلی جداست (وابستگی‌های خودش را دارد و به منطق کسب‌وکار دست نمی‌زند). همه‌ی متن‌ها، دوربین‌ها، زمان‌بندی، موسیقی و افکت‌ها کد هستند؛ پس با تغییر PAX، فیلم دوباره ساخته می‌شود نه دوباره ضبط. وضعیت: **نمونه‌ی اولیه‌ی ۱۵ ثانیه‌ای برای تأیید مالک**؛ فیلم کامل پس از تأیید.

Status: proof of concept approved (owner, 1405/09/22); **full film v3** (68 s, English) — waiting for the owner's approval before it goes on the website. Docs:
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
src/scenes/Film.tsx      the full film: world layout, camera keys, choreography (PoC.tsx: the approved 15 s proof)
src/engine/frame.tsx     our frame clock; src/main.tsx + index.html: the render surface
audio/dsp.mjs            small offline synthesiser (oscillators, filters, reverb, delay, sidechain, master)
audio/compose.mjs        temp score + sound design on the same cue sheet → public/audio/*.wav (stems + mix)
preview/index.html       homepage-hero style player (muted autoplay, sound toggle, pause/replay, reduced motion)
scripts/                 renders, stills, contact scan, spectrogram
```

## Commands (run inside `marketing/film`)

```bash
npm install                       # isolated from the monorepo workspaces
node audio/compose.mjs            # PoC score
```

Render with our own free renderer (Vite → Playwright headless Chrome → ffmpeg):

```bash
node audio/compose-film.mjs                                   # score + SFX for the film
node scripts/render.mjs video Film out/PAX-Film-1080p.mp4 1 4  # H.264 + AAC, 4 workers
node scripts/render.mjs video Film out/PAX-Film-4k.mp4 2 4     # 4K master (device scale 2)
node scripts/render.mjs webm out/PAX-Film-1080p.mp4 out/PAX-Film-1080p.webm
node scripts/render.mjs stills Film 0.5 300 900               # quick stills
scripts/scan.sh Film 30                                        # one frame per second → out/scan/index.html
npm run dev                                                    # render surface: http://127.0.0.1:5197/?comp=Film&frame=600
```

Compositions: `Film` (68 s, English — the film) and `PoC` (approved 15 s proof of concept). Renders go to `out/` (not committed).
Preview: `node scripts/serve.mjs` (static server with HTTP Range, needed for video seeking) and open http://127.0.0.1:5196/preview/.

## Rules kept

- Only implemented PAX capabilities are shown (truth table in the creative direction). Synthetic data, labelled on screen.
- Logo geometry and colours unchanged; glow only while being drawn.
- No third-party audio in the PoC: the score is synthesised here. Licensed music needs the owner's approval of the cost first.
- Free tools only (owner): no Remotion in production; see docs/PIPELINE.md.

## On the website (homepage hero, ADR-096 — owner approved for Staging 1405/09/22)

- Component: `apps/site/src/components/FilmHero.astro` (homepage `apps/site/src/pages/[lang]/index.astro`), labels and the
  screen-reader summary in `apps/site/src/i18n/ui.ts` (`home.film`, fa/en/fr; the film itself is English).
- Media: `/media/pax-film-{1080,720}.{webm,mp4}` and `/media/pax-film-poster.jpg`. Only the poster is in git; the videos are
  made from the master with ffmpeg (see `out/web/`, commands in the commit of this section) and uploaded by
  `tools/deploy/site-staging.sh`, which never deletes `/media/` on the host.
- Tests: `npx playwright test -c tests/e2e-site` (6 tests, mutation-checked: reduced motion, 720p on phones, off-screen pause,
  user pause respected).
