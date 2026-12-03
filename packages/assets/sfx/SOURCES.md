# SFX sources

Every sound is **CC0 1.0** (public domain dedication: no attribution required, commercial use
allowed). The licence was read on 2026-12-02 from each Kenney pack's `License.txt` and from each
Freesound sound page. The `25 §5` moment each one serves is in the second column.

| File                  | Moment                  | Source                                                                                                                                                                                 | Author           |
| --------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `correct.m4a`         | 1 Correct answer        | `confirmation_001.ogg`, [Interface Sounds](https://kenney.nl/assets/interface-sounds)                                                                                                  | Kenney           |
| `wrong.m4a`           | 2 Wrong answer          | `minimize_008.ogg`, [Interface Sounds](https://kenney.nl/assets/interface-sounds)                                                                                                      | Kenney           |
| `lesson-complete.m4a` | 3 Lesson complete       | `jingles_STEEL10.ogg`, [Music Jingles](https://kenney.nl/assets/music-jingles)                                                                                                         | Kenney           |
| `xp-tick.m4a`         | 4 XP count-up tick      | `tick_004.ogg`, [Interface Sounds](https://kenney.nl/assets/interface-sounds)                                                                                                          | Kenney           |
| `streak-tick.m4a`     | 5 Streak tick           | "ESE - WHOOSH - CALM - Fire Flame", [freesound.org/s/475879](https://freesound.org/s/475879/)                                                                                          | EpicSoundEffects |
| `tree-stage-up.m4a`   | 6 Tree stage up         | `jingles_PIZZI02.ogg`, [Music Jingles](https://kenney.nl/assets/music-jingles)                                                                                                         | Kenney           |
| `pearl.m4a`           | 7 Pearl collected       | `glass_001.ogg`, [Interface Sounds](https://kenney.nl/assets/interface-sounds)                                                                                                         | Kenney           |
| `chest-open.m4a`      | 8 Chest open            | `creak3.ogg`, [RPG Audio](https://kenney.nl/assets/rpg-audio), mixed with "Cartoon Wink Sparkle" (×0.8, entering at 0.15 s), [freesound.org/s/880770](https://freesound.org/s/880770/) | Kenney, Qvantor  |
| `achievement.m4a`     | 9 Achievement unlocked  | `jingles_SAX10.ogg`, [Music Jingles](https://kenney.nl/assets/music-jingles)                                                                                                           | Kenney           |
| `tap.m4a`             | 10 Button tap           | `impactSoft_medium_000.ogg`, [Impact Sounds](https://kenney.nl/assets/impact-sounds)                                                                                                   | Kenney           |
| `bubble.m4a`          | 11 Bubble               | "Bubbles_Single2", [freesound.org/s/96125](https://freesound.org/s/96125/)                                                                                                             | BMacZero         |
| `sheet.m4a`           | 12 Sheet open and close | `bookFlip3.ogg`, [RPG Audio](https://kenney.nl/assets/rpg-audio)                                                                                                                       | Kenney           |

## How the files were made

- `_source/*.wav`: the source with leading and trailing silence trimmed, at its native rate (44.1 or
  48 kHz). The Freesound sources are the site's public HQ previews (~128 kbps MP3), because original
  uploads need a signed-in download.
- `*.m4a`: ffmpeg, `-ac 1 -c:a aac -b:a 96k`, resampled to 48 kHz, peak-normalised to −1 dBFS. Three
  exceptions:
  - `xp-tick` peaks at −14 dBFS, because `25 §5` asks for a "very quiet" tick.
  - `tap` is a soft muffled thud, chosen by the founder by ear from four candidates (2026-12-03,
    `24 §5` P93): cut to 60 ms with a 20 ms fade-out, low-passed at 3 kHz and high-passed at
    120 Hz to take the harshness off, peaking at −16 dBFS. The first one, `click_002` at −18 dBFS,
    could not be heard on a phone at all; brighter ticks at −8 dBFS were too loud and harsh.
  - `sheet` (open and close) is the page flip softened, chosen by the founder by ear from four
    candidates (2026-12-03, P93): low-passed at 2 kHz and high-passed at 150 Hz, with a 10 ms
    fade-in and an 80 ms fade-out, peaking at −20 dBFS. Normalised to −1 dBFS it was harsh.
  - `streak-tick` is cut to 0.75 s with a 0.25 s fade-out; the source is 1.7 s.
- **Picked by measurement, not by ear:** duration, pitch contour and brightness against `25 §5`'s
  descriptions. Listen to each one before wiring it.
