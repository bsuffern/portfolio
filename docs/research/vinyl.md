# Vinyl grooves (new direction, from 2026-11-27)

## Brief

Broden, 2026-11-27: "I really want something unique that connects with music. What I was thinking was the background
be some sort of white vinyl and the content like text is made from vinyl grooves that are like moving as a vinyl would
to indicate that the record is spinning ... apart from the white of the vinyl my portfolio will be duotone with vibrant
well picked colors like pink and cyan etc."

Why: unique portfolios stand out and get hired (see `decisions.md`, 2026-11-27).

**Reference:** an artist header image Broden shared (from Spotify). It's a head and shoulders drawn only as glowing
white contour lines on black: concentric lines follow the forms of the face, ears and neck like a topographic map.
The image isn't stored in the repo because it's third-party art.

## Reading of the brief

- **The page is a white record:** fine spiral grooves, a stationary sheen where the light catches, a little dust
  turning with it. A rotating spiral makes the grooves appear to creep inward, so it reads as spinning.
- **Headings are made of grooves:** contour lines at regular distances from the letter edges, like the reference.
  The lines flow slowly.
- **Duotone:** two vibrant inks (pink and cyan first) over the vinyl white, slightly off-register like a riso print.
  Overlaps make a third colour.
- **Body text stays normal type** for reading and accessibility; groove type is for display sizes.

## Technique

- **Signed distance field (SDF) of the text:** draw the text to a canvas, then compute the distance to the nearest
  edge for every pixel (Felzenszwalb exact distance transform). Upload it as a half-float texture.
- **One full-screen WebGL2 fragment shader:**
  - **Vinyl:** a spiral groove phase, `r/spacing + θ/2π + time·rev/s`, plus a slight eccentric wobble, the sheen and
    dust.
  - **Text grooves:** lines at `fract(distance/spacing − flow)`. Two layers, one per ink, sampled slightly apart, with
    the second's phase offset by half a groove so the colours interleave. The inks multiply onto the vinyl.

## Prototype 1, 2026-11-27

`/proto/vinyl/`: a standalone page (`src/proto/vinyl.njk`, `src/assets/js/proto/vinyl.js`), raw WebGL2 with no
libraries.

- **Hero:** a full-viewport white record, with "BRODEN / SUFFERN" in Mona Sans 900 ultra-expanded. The type is sized
  from its measured width so it fits any screen.
  - The tagline, nav and body copy are normal HTML type in ink and the pink accent.
  - A visually hidden `h1` carries the name for screen readers; the canvas is `aria-hidden`.
- **The vinyl:**
  - A spiral groove whose centre sits just off the right edge, so the grooves sweep as large arcs.
  - The spin makes the spiral creep inward, and the centre wobbles about 1.5 px like an off-centre pressing.
  - A stationary sheen wedge (the light stays put while the record turns), and dust that rotates with the record.
- **Three groove styles** (picker, keys 1–3):
  1. **Contour:** grooves follow the letter shapes and flow outward, with rings around the type, like the reference.
  2. **Cut:** the record's own spiral grooves change ink inside the letters. At this record size they read as fine
     diagonal hatching.
  3. **Ripple:** contours spread from the letters across the whole record. Very bold; it competes with the tagline.
- **Inks:** pink · cyan (#ff2e88 / #00b8f0), tomato · cobalt, violet · orange, pink · teal. The page accent
  follows the chosen pair.
- **Sliders:** groove spacing 7 px, groove width 42%, spin 0.33 rev/s (about 20 rpm), sheen 60%, off-register 2.5 px,
  rings around type 6, pointer ripple 0.6 (the grooves ripple around the cursor like a stylus touching them).
- **Reduced motion:** a still frame.
- **Dev note:** this server's headless Chromium fails CSS `@font-face` loads (status "error") unless preloaded, so the
  page also loads Mona Sans through the FontFace API before drawing canvas text. Real browsers are fine either way.
- **Status:** superseded by the clarification below.

## Clarification, 2026-11-27

Broden: "the content will be highlighted with its color only through the vinyl grooves. The vinyl grooves apart from
the content are invisible."

So the record is plain white. Its grooves (one continuous spiral, spinning) exist everywhere but are invisible, and
content is a window that lights up the grooves passing through it in that content's ink. The content has no outline or
fill of its own.

Prototype 2 changes (same page):
- **Record grooves** (shader mode 1) is the first and default style. Contour and Ripple stay as comparisons.
- **Grooves outside content:** invisible by default ("Grooves outside content" slider, 0). Only a soft sheen (35%)
  and faint dust remain to suggest the material. The outline round the letters is gone.
- **Two-channel distance field (RG16F):** channel A is content in ink A, channel B is content in ink B.
  - "Ink per line" (default): BRODEN pink, SUFFERN cyan.
  - "Both inks": both lines in both channels, with B's grooves interleaved between A's.
- **Record centre:** middle (default), right, or off the edge. In the middle, the spiral is visible winding tight
  inside a letter, so it reads as one record.
- **Defaults:** spacing 6 px, groove width 50%, off-register 0.

Second clarification, same day. Broden: "I actually wanted the centre of the vinyl like off screen and we would just
see micro movements in the grooves going across."
- **Centre:** set by distance (× screen width) and direction from the middle of the screen. Default 1.8 × width,
  directly below, so the grooves run across the content as gently curved lines.
- **Micro movement only:** groove creep at 0.15 rev/s (a groove every ~6.7 s) and an off-centre wobble of 1.2 px.
  Both are on sliders. The middle/right/off-edge buttons were replaced by these sliders.

## Feedback round 3, 2026-11-27

Broden: "I meant duotone as white and another color and secondly the grooves are too uniform. I want it to be complex
like polynomials and run through like grooves and the vinyl is actually spinning. Also my name is too big and it isn't
very stylish word mark."

- **Duotone = vinyl white + one ink.** Ink choices: hot pink #ff2e88 (default), cyan #00a8e8, cobalt #2b4fff,
  tomato #ff4a2e, violet #7b2cff, emerald #00a676. The page accent follows the ink. The two-ink split is gone.
- **Complex grooves**, still one continuous spiral:
  - **Bends:** large organic curves from fbm noise in record-fixed coordinates (bends 0.9, bend size 420 px), like
    contour lines.
  - **Audio wiggle:** three harmonics with whole cycles per turn (no seam), gated by a "loudness" that varies by
    passage. Loudness also thickens the groove.
  - Both are fixed to the record, so as it spins they visibly travel across the content.
- **Actually spinning:** "surface speed" (default 40 px/s at the middle of the screen) sets the record's angular speed.
  The centre is still 1.8 × width below.
- **Wordmarks, smaller** (picker, keys 1–3):
  - **Condensed:** stacked caps, 900 condensed, about a third of the hero width.
  - **Lowercase:** "broden suffern", 820, tight tracking.
  - **Spaced:** caps, 760 expanded, wide tracking.
- **Retired:** the Contour and Ripple styles (they're in git history).
- **Dev note:** canvas `ctx.font` resets `ctx.fontStretch`, so the width keyword goes inside the font shorthand.

## Feedback round 4, 2026-11-27

Broden: "the lines are wriggled but it seems like they are too thick. They are not like the photo I sent you. I want the
lines to genuinely be unique and following some sort of algorithm."

- **Grooves are contour (level) lines of a smooth field.** The phase is `(r + field(q) + emboss) / spacing + turn`.
  - **Line width:** constant in screen pixels (1.3 px), measured with `fwidth`. Lines fade where they'd be closer than
    about 2 px.
  - The audio wiggle and the bends are gone.
- **The field is fixed to the record, so it travels as it spins. Three algorithms** (picker, keys 1–3):
  1. **Topographic:** domain-warped fbm (noise fed through noise twice), giving marbled, flowing shapes.
  2. **Polynomial:** record-fixed sites around the ring that passes the screen. Each site has its own cubic surface
     (`c1·x³ + c2·y³ + c3·xy + c4·(x² − y²) + 0.4·(x² + y²)`, rotated, coefficients hashed from the site index),
     blended by a Gaussian window. Only the five nearest sites are summed. It gives saddles, lobes and small closed
     loops.
  3. **Interference:** circular waves from the same sites, faded with distance.
- **Emboss:** content raises the surface by 2.5 line spacings over a 13 px band inside its edge. The lines pack along
  every letter edge (which is what makes the reference's face readable) and flow freely inside.
- **Sliders:** line spacing 6 px, line width 1.3 px, field strength 0.55, feature size 560 px, edge lines (emboss) 2.5,
  edge band 13 px.
- **Wordmark choice** moved into the panel. Condensed is a bit bigger again (42% of the width), since thin lines need
  the room.

## Feedback round 5, 2026-11-27: real vinyl behind

Broden: "I really like topographic but it needs to look like when the vinyl we add behind is spinning that it actually is
some sort of groove ... We will add a white vinyl (record) spinning behind it and there should be realistic shadows on
the parts that aren't exposed as the color lines that way people know it is a vinyl. Keep in mind the vinyl centre is
off screen."

- **Topographic is the chosen algorithm** (the default; the other two stay in the picker for now).
- **The whole page is the record's grooves as shaded relief** (white on white). Only inside content does the groove
  bottom show the ink.
  - **Relief:** each groove has a V profile. The per-pixel normal comes from the screen-space gradient of the groove
    phase (`dFdx`/`dFdy`). Light from a fixed direction (125°) lights one wall and shadows the other. Shade is about
    0.9 ± 0.1, plus slight occlusion in the valley. Relief fades out where grooves get too dense to draw.
  - **Vinyl streak:** an anisotropic (Kajiya-Kay style) highlight along the groove tangent, plus small glints on the
    walls. It stays put while the record turns, as on a real record.
  - **Visible spin:** a very soft large-scale shading fixed to the record (the pressing isn't perfectly flat) and dust
    specks drift past as it turns.
- **Topography is concentrated near content.** Away from it the grooves are calm and near-concentric ("Topography away
  from content" 12%). Within about 5 edge bands of the content they become fully topographic. The same grooves flow
  into the letters, and the emboss makes the name read as a raised patch of record.
- **New sliders:** topography away from content, vinyl relief visible (80%), groove depth (0.6), vinyl highlight (1),
  light direction (125°).
- **Note:** the relief looks best on high-DPI screens. At 1× it can read as stripes; the relief slider or finer spacing
  helps.

Later, for the whole site: any element marked as groove content would be rasterised into the distance field at its
place on the page (scroll offset in a uniform), with its ink as a data attribute.

## Restart, step 1: realistic grooves on their own (2026-11-29)

New order (see `decisions.md`, 2026-11-29): first the grooves alone, then content that colours them.

**Prototype:** `/proto/grooves/` (`src/proto/grooves.njk`, `src/assets/js/proto/grooves.js`,
`src/assets/js/proto/grooves-signal.js`). Nothing sits on top yet.

**How the side is cut (`grooves-signal.js`):**
- One revolution holds 1.8 s of signal (33⅓ rpm), stored as 4096 samples of sideways swing (lateral) and up-down
  (vertical, which changes the groove's width).
- A side is 15–21 minutes: a lead-in, 3–7 songs with short silent gaps between them, and a wide run-out spiral.
- Each song has its own random character: loudness (loud songs are compressed, so they're dense and busy), swing size and
  length, how much fine wiggle and fizz ride on top, random hits (steady or scattered), sections that rise and fall, and
  fade-ins and fade-outs.
- The curves are band-passed noise whose centre frequency keeps wandering, so swings stretch, squash, bunch up and spread
  out, and no two stretches repeat. The seed is in the URL (`?seed=`). "Cut a new side" makes a new one.

**How it's laid out and drawn (`grooves.js`):**
- **Lathe pitch:** like a cutting lathe with look-ahead, each revolution steps inward just far enough for the groove
  width, the gap, and however far the next groove swings towards it. Loud passages take more room, quiet ones pack
  tight, and grooves never cross.
- **One WebGL2 shader:** a lookup texture gives the groove row near each pixel. It checks a few neighbouring grooves,
  each a Catmull-Rom curve through its samples, and keeps the nearest. The groove is shaded as a V (one wall lit, one in
  shadow, a darker bottom) with flat polished land between grooves.
- **Light:** a light bar that stays put while the record turns, and swinging grooves break it into glints.
- **Wear:** dust and hairline scratches, fixed to the record.
- **Views (picker, keys 1–3):**
  - **Close:** the centre is 2600 px below the middle of the screen, in absolute px, so it looks the same on a phone
    and a desktop.
  - **Macro:** 4× closer.
  - **Whole record:** the grooves blur into sheen at this size, so the track bands show as different textures. It spins
    at a real 33⅓ rpm.
- **Panel:** the track list, with each track's character, and the track under the middle of the screen. Clicking a track
  jumps to it.
  - **Sliders:** swing, groove width, gap, width wobble, place on the side, centre distance, spin, wobble, wall
    steepness, light direction and height, sheen, dust and scratches.
  - **Defaults:** swing 8 px, width 2.4 px, gap 1.1 px, spin 40 px/s.

**Status:** waiting for Broden's reaction.

**Next:**
- Tune the grooves until they look right.
- Then step 2: content that colours the grooves it overlaps.
- Phone performance: each pixel reads about 10–25 texels. Check frame rate on a real phone.

## Step 2: the magic path (2026-11-29)

Broden: "i would now like to do the magic path while keeping the labs for the grooves that way I can see how it looks
for some content".

**Same prototype:** `/proto/grooves/` now has real content on top (name, section headings, the real project from
`projects.json`, a button and a star SVG). The groove lab panel is unchanged.

**How it works (`src/assets/js/proto/grooves-content.js`):**
- **Marking content:** any element with `data-groove` is drawn into a mask of the whole page, in its ink (CSS custom
  property `--groove-ink`).
  - **Text** is drawn word by word at positions measured from the browser's own layout (Range rects). The font, size,
    width, tracking, wrapping and uppercase always match the real HTML.
  - **`data-groove="box"`** fills the element's box (with its corner radius) and cuts its text out, as on the
    "Now playing" button.
  - **`<img>` / `<svg>`** draws the shape's alpha in the ink.
- **The mask** is one texture for the whole document (scroll position is a uniform), rebuilt on load, font load,
  resize, layout change and ink change.
- **The real element stays in the DOM:** it's selectable and screen readers read it, but it turns transparent once the
  mask is ready (`.grooved` on `<html>`). Without WebGL2 the content shows as normal HTML.
- **Body copy** stays normal type.

**Content styles (picker, keys 1–4):**
1. **Groove ink:** only the grooves inside content take the ink, with their light and shade. The land stays white.
2. **Land ink:** the flat land between grooves takes the ink, and the grooves stay white.
3. **Tinted:** the whole area becomes coloured vinyl, with the groove relief on top. The most legible.
4. **Engraved:** grooves swell inside content (weight slider, 1–5×) without ever merging, like an engraving.

**New panel controls:**
- **Ink:** hot pink, cyan, cobalt, tomato, violet, emerald.
- **Grooves outside content:** fade the grooves to plain white vinyl away from content (default 25%). This is close
  to the 2026-11-27 idea that grooves are invisible except inside content.
- **Record stays put / scrolls with the page.**
- **View:** close, macro, whole record. This moved into the panel from the picker.

**Broden's pick, 2026-11-29:** Groove ink, with the grooves outside content less visible. The default for "Grooves
outside content" is now 25% (see `decisions.md`).

**Findings from screenshots:**
- On desktop all four styles read well at heading sizes.
- On a phone (390 px wide) the name is only about 10 grooves tall, so thin Groove ink is hard to read there. Tinted and
  Engraved hold up. Options: bigger type on phones, finer grooves on small screens, or Engraved/Tinted for the name.

**Status:** waiting for Broden's reaction.
