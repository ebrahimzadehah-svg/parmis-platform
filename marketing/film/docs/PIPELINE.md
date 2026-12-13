# Production pipeline decision

> **Update 1405/09/22 (owner: "make it free for now"):** Remotion is no longer used. The PoC was made under its free
> evaluation terms; production use by a company of more than three people needs a paid licence, so the film now
> renders with our own engine: `src/engine/frame.tsx` (frame clock), React Three Fiber layers rendered on demand,
> `scripts/render.mjs` (Vite render surface → Playwright headless Chrome, WebGL via ANGLE/Metal → ffmpeg x264/VP9).
> All tools are free (MIT/ISC/OFL; ffmpeg LGPL/GPL as a separate program). Remotion can come back later only if the
> owner buys it; nothing in the scenes depends on it.

> **فارسی:** به دستور مالک (۱۴۰۵/۰۹/۲۲: «فعلاً رایگان بساز») Remotion کنار گذاشته شد و فیلم با موتور رندر خودمان ساخته می‌شود: صحنه‌ها همان React و Three.js هستند، رندر با Chrome بی‌سر (Playwright) و رمزگذاری با ffmpeg؛ همه رایگان. جدول‌های زیر ارزیابی اولیه است و برای سابقه مانده است.

## Decision

**Hybrid, code-driven:** Remotion (deterministic frame rendering, React composition, encoding) + Three.js / React Three
Fiber (WebGL environment and light) + the real PAX interface as DOM planes in the same 3D space, driven by one shared
camera (the CSS3DRenderer construction written out in `src/engine/camera.ts`).

## Why

| Need from the brief | How this pipeline meets it |
|---|---|
| Real 3D camera choreography, parallax, depth of field | One perspective camera for WebGL and DOM; spline keys with continuous velocity; per-plane DOF from focal distance |
| Crisp, real UI at 4K | UI is vector DOM, re-rasterised every frame at the output scale (`--scale=2` → 3840×2160) |
| EN / FR / FA (RTL), nothing baked in | All text from `src/i18n.ts`; one composition per language |
| Music-synchronised cuts | Picture and sound read the same cue sheet (`timeline.ts`) |
| Maintainable as PAX evolves | Screens are components fed by data; change the data or the component, re-render |
| Web hero + film + social | Same world, different camera tracks and aspect ratios; MP4/WebM exports |

## Alternatives considered

| Tool | Verdict |
|---|---|
| After Effects / Blender only | Highest craft ceiling for pure motion, but the UI becomes bitmaps or hand-rebuilt layers, every PAX change means re-animation, three languages triple the work, and it needs a motion designer's licence and time. Kept as an **option for hero 3D assets** (e.g. a photoreal phone or plant model) if the owner wants them. |
| GSAP / Motion in the browser | Good for the live hero, but not a frame-exact renderer for a 4K film. The website's own showcase engine stays for the interactive tour. |
| Lottie / Rive | Designer-driven vector loops; no real UI, weak for RTL and dense data. Possible for small icon animations. |
| Screen recording (Playwright) | Real pixels but flat; no camera; brief rules it out as the main technique. Useful later for authentic micro-interactions inside a plane. |
| Python-generated frames | Rejected by the brief and by quality. |

## Licence and cost

| Item | Terms (official, checked 13 Dec 2026) | Cost |
|---|---|---|
| Remotion | Free for individuals and companies ≤ 3 employees, and for evaluation. Otherwise **Remotion for Creators: $25 / month per seat** (seat = each person who makes videos with it). | PoC: $0 (evaluation). Production: $25/month × people making videos — **owner approval needed** |
| Three.js, React Three Fiber, Lucide, Inter, Vazirmatn | MIT / ISC / OFL | $0 |
| Chrome (render), FFmpeg (bundled with Remotion) | Free | $0 |

Cost-free alternative if the owner prefers: keep the same `src/` world and replace Remotion's renderer with our own
(Playwright frame capture + FFmpeg). The scene code does not change; estimated 1–2 days of engineering.

## Render performance (this Mac, PoC 15 s at 1080p30)

≈ 100 s per full render with 6 workers (H.264 CRF 15, ≈ 10 Mbit/s, 20 MB). 4K is about 4× longer.
