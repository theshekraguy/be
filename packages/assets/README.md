# packages/assets

Art and sound that code cannot draw (`04 §10`). The workspace package `@boro/assets` holds files
only: an app imports one by its path (`@boro/assets/badges/frames/gold.svg`), and Metro bundles it
as an asset (`svg` and `m4a` are in Metro's default `assetExts`). SVGs are drawn with `expo-image`, never as components.

| Folder | What | Status |
|---|---|---|
| `brand/` | `app-icon.svg` (`04 §1.1` short mark) and `app-icon-foreground.svg` (adaptive-icon layer) | **Wired**: `apps/mobile/assets/icon.png` and `adaptive-icon.png`, set in `app.config.ts` |
| `mascots/` | `ilu/<expression>.svg` (neutral, happy, surprised, worried, proud, thinking: `04 §1.3`), `boro-bhai.svg`, `chingri.svg`, `kakra.svg`, `shapla.svg` | **Wired** via `apps/mobile/src/mascots/art.ts` (`24 §5` P90) |
| `badges/frames/` | `bronze.svg`, `silver.svg`, `gold.svg`, the rickshaw-art frames for tiers 1, 2 and 3 | **Wired**: `AchievementBadge` via `apps/mobile/src/achievements/art.ts` (`24 §5` P89) |
| `badges/emblems/` | one emblem per achievement, named by its slug (`03 GM-10`, migration `0010`) | **Wired**, with the frames. The emblem sits in the frame's cream centre at half the badge's diameter |
| `sfx/` | 13 SFX, 48 kHz mono AAC, under 14 KB each; `_source/` holds the WAVs; `SOURCES.md` lists provenance | **8 wired** by `apps/mobile/src/platform/sfx.ts` (`24 §5` P91). Not bundled: `xp-tick`, `pearl` and `streak-tick` (their beats fall inside the lesson-complete chime), `chest-open` (no chests in v0.1), `bubble` (forest ships silent, `04 §11` DQ4) |

## What was changed from the files as delivered

The art arrived as SVGs from the founder (2026-12-03). These edits make the files work in the app.
Nothing was redrawn.

- **Backgrounds removed.** Every mascot, frame and emblem had a full-canvas white or near-white
  rectangle, which shows as a white box on the dark theme. Only shapes that covered over 90% of the
  canvas and were white were removed. Renders on `meghna.700` were checked by eye, before and after.
- **Scripts baked out of `bronze.svg` and `silver.svg`.** Their dotted outer ring was drawn by an inline
  `<script>`, which `react-native-svg` never runs. The ring is now static markup, captured from Chrome
  after the script ran.
- **`chingri.svg`** is the founder's vector redraw (`chingri_mascot_vector.svg`, 2026-12-03): paths and
  gradients only, no embedded image or script. It replaced the first delivery, which only wrapped a
  1.6 MB base64 PNG.
- **Ilu's sheet was split** into one file per expression (`ilu/`). Each file keeps the sheet's shared
  `<defs>` and one cell, with the viewBox set to that cell; the drawing is unchanged.
- **The adaptive-icon foreground** is `app-icon.svg` without its navy rectangle, scaled 0.72 about the
  centre so the tail tip stays inside the 66% safe zone.

## Rendering the icon PNGs

Both PNGs are 1024 × 1024. They were rendered with headless Chrome: `icon.png` from `app-icon.svg`,
and `adaptive-icon.png` from `app-icon-foreground.svg` with a transparent background. Any SVG
renderer gives the same result. Re-render both when the SVGs change.

## Known art issues

- Kakra's outline (`#02223a`) and Chingri's (`#051e35`) are near-black navy, so they almost disappear on
  the dark theme; Chingri's worry marks vanish entirely. Both need an outline or halo variant for dark
  surfaces.
- Licensing and ownership of AI-assisted art: `04 §11` DQ7 and `25 §6` (both arrive with PR #199).
