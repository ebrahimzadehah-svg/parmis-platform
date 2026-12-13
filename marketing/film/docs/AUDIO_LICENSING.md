# Music, sound design and licensing

> **فارسی:** موسیقی و افکت‌های نمونه‌ی اولیه را خودمان با کد ساخته‌ایم (بی هیچ نمونه‌ی صوتی بیرونی)، پس برای هر استفاده‌ای آزاد است؛ اما «موسیقی موقت» است تا زمان‌بندی و انرژی را نشان دهد. برای فیلم نهایی یکی از سه راه زیر پیشنهاد شده است و **هیچ خریدی بدون تأیید مالک انجام نمی‌شود.** قیمت‌ها از صفحه‌های رسمی، بررسی‌شده در ۱۳ دسامبر ۲۰۲۶.

## 1. What is in the proof of concept

| Item | Source | Licence |
|---|---|---|
| Score (pad, sub, arpeggio, drums, end chord) | Synthesised from code in `audio/compose.mjs` / `audio/dsp.mjs` | Original work made for PAX; no third-party material |
| Sound design (riser, reversed swell, impacts, whooshes, UI clicks, data blips, chime, thud) | Same | Same |
| Files | `public/audio/poc-mix.wav`, `poc-music.wav` (stem), `poc-sfx.wav` (stem) — 48 kHz / 16-bit stereo | — |

Structure (120 BPM, D minor): atmosphere → riser → **logo hit 2.5 s** → filtered arpeggio → whoosh and riser →
**drop 6.0 s** (Dm – B♭maj7 – Fadd9 – Csus) → data sounds on the approval (8.25 s) → breakdown under the phone
(10 s) → taps and send → snare roll → **final hit 13.0 s** → ring-out. Every hit sits on a picture cue from
`src/engine/timeline.ts`.

Honest limit: a synthesiser written in code gives exact sync and zero cost, but not the depth of a produced track
(real mixing, mastered stereo image, recorded textures). The final film should use one of the options below; the cue
sheet stays, so the edit does not change.

## 2. Options for the final film (owner's decision — new cost)

| Option | Cost (official pages) | Covers website, paid social, client presentations | Exhibitions | Notes |
|---|---|---|---|---|
| **A. Artlist — Music & SFX Pro** (recommended for value) | €299 / year | Yes (company ≤ 50 people) | Check per track | Published work stays covered after cancelling; SFX included |
| **B. Epidemic Sound — Business** | €360 / year (Business Plus €1,200 / year for live events) | Yes (revenue < $10M) | Business Plus | Published work stays covered; SFX included |
| C. Musicbed — Business | ≈ $1,200–1,320 / year | Confirm paid-ads scope with Musicbed | Confirm | Most cinematic catalogue; terms need confirming |
| D. Audio Network — Digital Advertising | €999 per video, perpetual | Yes, worldwide, unlimited spend | Excludes TV/VOD | Good for one hero film |
| **E. Commissioned original score** (most distinctive) | ≈ $1,500–6,000 freelance; $5,000–15,000+ studio (estimate) | Full buyout | Yes | A PAX sonic logo that no one else can use |

Recommendation: **A (or B) now** for the full film and cutdowns; **E later** if the owner wants a PAX sonic identity
(a 2-second sonic logo reused in product, events and ads). Exhibition use must be checked per licence before any trade show.

## 3. Rules

- No track or SFX is downloaded or bought without the owner's written approval of the cost.
- Licence certificates are stored under `docs/licences/` with the track ID, date and the plan in force on publication day.
- Personal/"creator" plans are never used (they exclude business and paid ads).
