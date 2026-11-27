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
