# Sources

## Source Index

### S-001: Original immutable welcome recording (welcome-horror.mp3)
- Family: PRIMARY
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/public/audio/welcome-horror.mp3`
- Date/version: v1 original audio asset, 408,061 samples (9.253s), 44.1 kHz mono MP3
- Access method: read, ffprobe, ffmpeg PCM s16le decode via Python stdlib
- Used for: Baseline voice recording; measuring spoken opening duration (0.0s to 5.75s), natural laugh syllable onsets, inter-syllabic closure durations (39.9 ms to 152.7 ms), climax sustain (8.01s to 8.28s), and post-climax decay (8.28s to 8.75s).
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Immutable reference asset governed by project contract. Ground truth for vocal timbre, pitch, and natural speech-to-laugh phrasing.

### S-002: Active long laugh closing asset (horror-laugh-long.mp3)
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/public/audio/horror-laugh-long.mp3`
- Date/version: v5 asset, 297,675 samples (6.750s), 44.1 kHz mono MP3
- Access method: read, ffprobe, ffmpeg PCM s16le decode via Python stdlib
- Used for: Diagnosing exact loop structure (6 repetitions of 48,510 samples + 6,615 sample stub), measuring join energy collapse (429.0 ms below -22 dB, 309.3 ms continuous dip below -20 dB), and measuring the 7.36 to 8.27 dB drop across each repetition seam.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Disproves previous v5 claims of sustained volume. Evidence directly demonstrates that the 1.100s slice butted post-climax decay to pre-syllabic valley without crossfades.

### S-003: Active extended welcome audio asset (welcome-horror-extended.mp3)
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/public/audio/welcome-horror-extended.mp3`
- Date/version: v5 asset, 670,320 samples (15.200s), 44.1 kHz mono MP3
- Access method: read, ffprobe, ffmpeg PCM s16le decode via Python stdlib
- Used for: Verifying spoken opening conservation (0.0s to 7.35s), confirming exact structural composition (one 1.100s repetition followed by `horror-laugh-long.mp3`), and measuring join deficits at 8.45s, 9.55s, 10.65s, 11.75s, 12.85s, and 13.95s.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Exhibits identical periodic join deficits as `horror-laugh-long.mp3` due to shared repetition blocks.

### S-004: Automated laugh regression test suite (tests/horror-laugh.test.ts)
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/tests/horror-laugh.test.ts`
- Date/version: Active Bun test file (commit revision current workspace)
- Access method: read
- Used for: Analyzing governing contracts (speech correlation > 0.98, laugh start correlation > 0.95, tailCross > 0.98), diagnosing why previous test passed despite user-reported pumping (200 ms RMS window > -28 dB and tail ratio window > -2 dB), and designing the updated regression assertion.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Governing specification for compatibility; defines exact sample offsets (`offset = 7.35 * 44100`, `tailOffset = extended.length - laugh.length`, `i = 44100`).

### S-005: Application entrypoint and audio playback runtime (src/pages/index.astro)
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/src/pages/index.astro`
- Date/version: Active Astro page script (v5 asset references)
- Access method: read
- Used for: Inspecting client browser audio gain, Web Audio Context usage, volume controls, and playback invocation for `welcomeHorrorAudio` and `finalLaughAudio`.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirmed that browser playback is completely passive (native HTMLAudioElement with constant `.volume`). No Web Audio compressor, AGC, or gain modulation is attached to voice elements.

### S-006: Audio credits and adaptation documentation (public/audio/CREDITS.md)
- Family: PRIMARY
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/public/audio/CREDITS.md`
- Date/version: Markdown documentation in public audio directory
- Access method: read
- Used for: Context on intended adaptation design, origin of audio cuts, rationale for discarding `demonic-laugh-preview.mp3`, and documented target durations (6.75s and 15.2s).
- Usefulness: SUPPORTING
- Confidence impact: MEDIUM
- Notes: Documented intent ("repetición con solapamientos") contradicted actual implementation evidence (concatenation with zero crossfades/overlaps).

### S-007: Audio analysis and DSP synthesis tools (FFmpeg 7.1.5 & Python 3.14 stdlib)
- Family: RESEARCH
- URL or locator: System binaries (`/usr/bin/ffmpeg`, `/usr/bin/python3`)
- Date/version: FFmpeg 7.1.5-0+deb13u1, Python 3.14.3
- Access method: bash subprocess execution
- Used for: Exact s16le PCM decoding, 10ms/20ms/50ms/100ms/200ms RMS sliding window energy computations, cross-correlation calculations, autocorrelation shift analysis, equal-power crossfade prototyping, and verification of proposed fix.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Standard library only (no external dependencies, no PyPI packages). Reproduces exact Bun / TypeScript DSP operations.
