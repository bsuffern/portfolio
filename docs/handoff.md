# Handoff: where the portfolio stands (2026-11-28)

A summary for picking this up on another device or in a new session. Details live in `decisions.md` and
`research/*.md`; this file only points the way.

## The site

Broden's personal portfolio: Eleventy 3, plain CSS and JS, on the `v2` branch (all pushed to GitHub). The real pages
are home, projects, writing and inspiration, plus a music player that keeps playing across pages. See `README.md`.

## Latest (2026-11-29): restarted in the right order

Step 1 is realistic grooves on their own at `/proto/grooves/`, with the groove signal made by a random algorithm.
Step 2, the "magic path" (content marked `data-groove` colours the grooves it overlaps, in four styles), is on the same
page alongside the groove lab. See `decisions.md` (2026-11-29) and `research/vinyl.md`
("Restart, step 1"). The notes below describe the earlier attempt at `/proto/vinyl/`.

## Earlier: vinyl grooves (from 2026-11-27)

**Prototype:** `/proto/vinyl/` (`src/proto/vinyl.njk`, `src/assets/js/proto/vinyl.js`). Full notes, round by round, are
in `research/vinyl.md`.

**The idea:**
- **The page is a white record spinning behind everything.** Its centre is far off screen (1.8 × the screen width
  below), so we only see a section of grooves running across.
- **The grooves are shaded relief** (white on white, with light, shadow and a vinyl streak), so it reads as a real
  record.
- **Content shows only through the grooves.** Inside content the groove bottoms show one ink. "Duotone" means vinyl
  white + one colour, hot pink #ff2e88 by default.
- **The grooves are contour lines of an algorithmic field:** Topographic, Broden's pick, is domain-warped noise. The
  field is fixed to the record, so its shapes travel as it spins.
- **Content embosses the surface,** so lines pack along letter edges (like the reference image: a face drawn only in
  contour lines).
- **Body copy stays normal HTML type** for reading and accessibility.

**How it's built:**
- Content (for now the wordmark) is drawn to a canvas, then turned into a signed distance field by an exact
  distance transform, then uploaded as an R16F texture.
- One WebGL2 fragment shader draws everything. There are no libraries.

**Where it stands:**
- Topographic chosen. Wordmark: Condensed (stacked caps, Mona Sans 900 condensed). Lowercase and Spaced are also in the
  panel.
- The real-vinyl relief was just added and is waiting for Broden's reaction on his phone.

**Open questions / next steps:**
1. Does the relief read as vinyl on a phone? Tune it (relief visible, depth, highlight, light direction).
2. Pick the wordmark and ink for good.
3. Apply it to the whole site: any element marked as groove content gets rasterised into the distance field at its
   page position (scroll offset as a uniform), with the record behind the full page.
4. Performance on phones, and a static fallback (reduced motion / no WebGL).

## History in one breath

Music-scene centrepiece → rainy café prototypes (pixel, paper, fogged glass) → moodboard (Japanese woodblock prints
won) → 3D + print shader → woodblock print → image-model art (via Codex) → pixel-art splats → low-poly coffee shop with
animated people (person model, animator, style pass) → **parked all of it** (tag `proto-lowpoly-cafe-v1`) to pivot to
something more unique → **vinyl grooves**. Every decision and the reason for it is in `decisions.md`.

Reusable from parked work: `src/assets/js/proto/lowpoly/` (person model with Broden's tuned `BODY`, layered animator,
scene builder, style pass). Tags `proto-splat-cafe-v1` and `proto-lowpoly-cafe-v1` mark the parked states. All
prototypes are listed at `/proto/` and are left out of production builds.

## Running it

```sh
npm install
npm run dev        # http://localhost:8080 ; prototypes at /proto/
```

On Broden's VPS (environment-specific, not needed elsewhere):
- Node is at `~/.local/node/bin`.
- tmux session `main`: window `portfolio-dev` runs the dev server, `portfolio-tunnel` runs a Cloudflare quick tunnel
  (its URL changes each time it starts).
- Headless screenshots need `LD_LIBRARY_PATH=~/.local/pwlibs/root/usr/lib/x86_64-linux-gnu` and the Chromium flags
  `--disable-gpu --no-zygote --disable-dev-shm-usage`, with one page per browser.
- Codex CLI is still signed in to Broden's ChatGPT account from the image experiments; `codex logout` undoes it.

## Working agreements

- Record research, Broden's reactions (in his words) and decisions in `docs/` as the work happens (see `CLAUDE.md`).
- People in any scene stay faceless.
- Commit in small steps on `v2` and push.
