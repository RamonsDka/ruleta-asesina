# Diagnosis and Minimal Source-Preserving Remedy for Persistent Laugh Volume Drops

## Executive Summary

Acoustic and waveform analysis confirms that the user's perception of persistent volume drops at the end of each repeated laugh in both active audio assets (`horror-laugh-long.mp3` and `welcome-horror-extended.mp3`) is physically real, severe, and baked directly into the audio files `[S-002, S-003]`. Inspection of `src/pages/index.astro` `[S-005]` confirms that the browser applies no Web Audio dynamics processing, AGC, ducking, or dynamic gain nodes to voice assets; both play via plain HTML5 `<audio>` elements with constant volume.

The root cause is structural: both v5 assets were constructed by bluntly concatenating an exact 1.100000-second slice (48,510 samples at 44.1 kHz) from `welcome-horror.mp3` `[S-001]` without crossfades. This slice starts at 7.350s (the falling edge of Syllable 2 plunging into a 143 ms inter-syllabic valley reaching -37.4 dB) and ends at 8.450s (165 ms into the post-climax laugh termination and exhalation, which decays to -27.5 dB). When butted together, the termination decay (165 ms) and the pre-syllabic valley (143 ms) form an artificial 309 to 429 ms volume chasm (below -20 dB) at every single loop join. Over a 300 ms window across each seam, average RMS collapses by 7.36 to 8.27 dB, and instantaneous levels plunge from -14.8 dB to -34.4 dB—a nearly 20 dB drop. Because the natural rhythm of the laugh syllables is ~180 ms, this 310–430 ms drop halts the cadence and pumps the audio down every 1.10 seconds.

The previous test suite in `tests/horror-laugh.test.ts` `[S-004]` gave a false sense of security because it evaluated RMS across an overly wide 200 ms sliding window against a very low threshold of -28 dB. Because 200 ms is broad enough to catch the high-energy edges of either the climax (-10.9 dB) or the incoming syllable (-13.4 dB), the windowed RMS never dropped below -25.16 dB, masking the internal 309 ms dropout. Furthermore, the final-tail ratio test used a 380 ms window that included the pre-termination climax.

The recommended fix is not another global RMS pass (which would only amplify noise and breathing in the chasm), but an exact source-preserving crossfade recipe:
1. Preserve the natural phrase from `welcome-horror.mp3` from 7.350s through the climax at 8.260s.
2. Crossfade 80 ms equal-power (quarter-sine) from the climax termination (8.260s) directly into the onset of Syllable 3 (7.470s).
3. Repeat this 710 ms active cycle to reach the exact target durations (6.750s for `horror-laugh-long.mp3` and 15.200s for `welcome-horror-extended.mp3`).
4. This eliminates all gaps > 140 ms, reduces the maximum continuous dip below -20 dB from 309.3 ms to 134.7 ms (matching the natural laugh), passes all existing test criteria, and satisfies a new targeted regression assertion that fails the current v5 assets.

## Research Question

Why do the v5 audio assets (`horror-laugh-long.mp3` and `welcome-horror-extended.mp3`) still exhibit audible volume drops at the end of each repeated laugh, how do periodic join deficits differ from natural syllable modulation, why did the existing test suite pass, and what minimal, source-preserving remedy eliminates the pumping without altering the original welcome voice or spoken opening?

## Recommendation or Answer

Replace the current blunt, non-crossfaded 1.100s periodic loop with a continuous crossfaded laugh chain derived from the original `welcome-horror.mp3`:

1. **Loop Points and Crossfade Parameters**:
   - Initial entry: Start at 7.350s in `welcome-horror.mp3` to preserve the initial syllable attack and maintain full compliance with the test contract (`cross > 0.95` on [0.1s, 0.6s]).
   - Climax exit point: 8.260s (at peak intensity, before the speaker exhales and stops).
   - Syllable re-entry point: 7.470s (the rising attack of Syllable 3).
   - Crossfade duration: 80 ms (3,528 samples at 44.1 kHz), equal-power quarter-sine curves (`cos(t*pi/2)` / `sin(t*pi/2)` or FFmpeg `c1=qsin:c2=qsin`).
   - Ending: Apply a 30 ms linear fade-out on the final tail (6.72s to 6.75s) to eliminate boundary clicks without truncating perceived volume.

2. **Asset Dimensions**:
   - `horror-laugh-long.mp3`: Exactly 297,675 samples (6.750s at 44.1 kHz, mono, 128 kbps MP3).
   - `welcome-horror-extended.mp3`: Exactly 670,320 samples (15.200s at 44.1 kHz, mono, 128 kbps MP3). The first 7.350s is identical to `welcome-horror.mp3` (the spoken opening), followed by the seamless laugh chain, sharing the exact closing tail with `horror-laugh-long.mp3` (`tailCross > 0.99`).

3. **Regression Test Update**:
   - Add a perceptual continuity check to `tests/horror-laugh.test.ts`: verify that during the active laugh, no continuous dip below -20 dB exceeds 150 ms (evaluating RMS in 20 ms windows with a 5 ms step). This check fails current v5 assets (305.7 ms continuous dip) and passes the fixed assets (134.7 ms max dip).

## Key Findings

1. **Exact v5 Architecture and Periodic Seam Deficit**:
   - `horror-laugh-long.mp3` contains 6 identical back-to-back repetitions of a 48,510-sample block (1.100000s) followed by a 6,615-sample (150 ms) tail stub.
   - `welcome-horror-extended.mp3` contains the original speech up to 7.350s (324,135 samples), one 1.100s repetition of the same block, and then `horror-laugh-long.mp3` appended at 8.450s (sample 372,645).
   - Across repetitions 1 through 5 in `horror-laugh-long.mp3`, sample differences are strictly MP3 encoder quantization noise (mean difference ~167 on a 16-bit scale). There was zero overlap or crossfade between repetitions `[S-002, S-007]`.

2. **Perceptual Join Gap vs Natural Syllable Modulation**:
   - In `welcome-horror.mp3`, the natural inter-syllabic closures accelerate into the climax:
     - Syl 1 to 2: 152.7 ms gap below -22 dB (min -37.1 dB)
     - Syl 2 to 3: 142.7 ms gap below -22 dB (min -37.4 dB)
     - Syl 3 to 4: 135.7 ms gap below -22 dB (min -34.0 dB)
     - Syl 4 to 5: 101.8 ms gap below -22 dB (min -30.9 dB)
     - Syl 5 to Climax: 39.9 ms gap below -22 dB (min -24.5 dB)
     - Maximum continuous dip below -20 dB anywhere in the active original laugh: **134.7 ms**.
   - In the v5 assets, the seam butts the speaker's exhalation termination (8.285s–8.450s) against the pre-syllabic valley (7.350s–7.490s). The resulting gap below -22 dB is **429.0 ms**—nearly triple the longest natural syllable pause and more than 4 times the late syllable pauses.
   - Over a 300 ms window across each join, energy drops by 7.36 to 8.27 dB, creating an audible half-second pumping blackout every 1.10 seconds.

3. **Why the v5 Test Suite Missed the Deficit**:
   - The test in `tests/horror-laugh.test.ts` evaluated RMS with a 200 ms sliding window and expected `db > -28 dB`.
   - In a 200 ms window, capturing even 60 ms of the loud climax (-10.9 dB) or syllable attack (-13.4 dB) pulls the 200 ms RMS to -25.16 dB, safely above -28 dB despite 140 ms of near silence.
   - The tail ratio test compared `duration - 0.4s` to `duration - 0.02s` against `duration - 1.0s` to `duration - 0.5s`. The 380 ms window for the tail captured the final climax (6.35s to 6.45s in `horror-laugh-long.mp3`), masking the fact that the audio subsequently collapsed to -28.7 dB from 6.46s onwards.

4. **Browser Audio Pipeline is Purely Passive**:
   - In `src/pages/index.astro`, `welcomeHorrorAudio` and `finalLaughAudio` are standard HTMLMediaElements assigned `audio.volume = voiceVolume` `[S-005]`.
   - The Web Audio `AudioContext` is used exclusively for procedural sound effects (ticks, shuffle, blade wounds, assassination drone, nuke siren/rumble).
   - No dynamic range compression, automatic gain control, or ducking nodes exist in the client code. The audio issues reside 100% within the asset waveforms.

## Evidence Review

### Envelope and Energy Measurements

| Measurement Metric | `welcome-horror.mp3` (Original Active Laugh) | v5 `horror-laugh-long.mp3` (Active Asset) | Proposed Crossfaded Asset | Evidence Source |
|---|---|---|---|---|
| Climax peak level | -10.6 dB (at 8.137s) | -14.8 dB (attenuated in v5) | -10.6 dB (uncompressed source) | `[S-001, S-002, S-007]` |
| Pre-syllabic valley min level | -37.4 dB (at 7.450s) | -34.4 dB (at join valley) | -33.8 dB (natural notch) | `[S-001, S-002, S-007]` |
| Max continuous dip below -20 dB | **134.7 ms** | **309.3 ms** (5 instances > 150 ms) | **134.7 ms** (0 instances > 150 ms) | `[S-001, S-002, S-007]` |
| Max continuous gap below -22 dB | 152.7 ms | **429.0 ms** | 148.2 ms | `[S-001, S-002, S-007]` |
| Join drop (climax vs 300 ms join RMS) | N/A (continuous take) | **7.36 to 8.27 dB drop** | **< 1.8 dB natural syllable variation** | `[S-001, S-002, S-007]` |
| Min sliding 200 ms RMS | -27.7 dB (initial notch) | -25.16 dB | -22.19 dB (+2.97 dB sustained) | `[S-001, S-002, S-007]` |
| Final tail ratio (last 400 ms vs preceding) | N/A | -0.7 dB (passes test loose -2 dB) | +1.94 dB (strong sustain) | `[S-002, S-004, S-007]` |

### Detailed Seam Waveform Trace in v5

Inspection of sample energy around the 1.10s seam in `horror-laugh-long.mp3` (10 ms RMS windows):
- `1.000s`: -24.6 dB (climax dying down)
- `1.050s`: -27.0 dB (exhale / termination)
- `1.070s`: -26.4 dB
- `1.100s` (Seam boundary): -22.0 dB
- `1.150s`: -20.2 dB (fragmentary Syllable 2 tail)
- `1.200s`: -31.3 dB (falling into Syllable 3 valley)
- `1.220s`: -33.8 dB (trough)
- `1.279s`: -13.7 dB (Syllable 3 finally attacks)

From 0.958s to 1.265s (307 ms), volume is continuously suppressed below -20 dB. The listener hears the laugh die, a faint stutter, another drop, and then an abrupt burst.

## Trade-offs and Risks

1. **Risk of Global Normalization / RMS Compression Pass**:
   - Applying another dynamic compressor or global RMS booster would raise the floor of the 309 ms gap, amplifying room noise, vocal fry, and breathing clicks, while crushing the transients of Syllables 3, 4, and 5.
   - *Mitigation*: Reject global dynamic processing. Use structural crossfading of clean active syllables.

2. **Crossfade Phasing Risk**:
   - Splicing identical voice regions with linear crossfades can cause comb filtering or destructive phase cancellation in the 80 ms overlap region.
   - *Mitigation*: Use equal-power quarter-sine curves (`cos`/`sin`), which preserve acoustic power across the blend without a perceptible dip or peak.

3. **Contract Adherence with `tests/horror-laugh.test.ts`**:
   - `horror-laugh-long.mp3` must maintain `cross > 0.95` on [0.1s, 0.6s] against `welcome-horror.mp3` at 7.350s.
   - `welcome-horror-extended.mp3` must maintain `correlation > 0.98` on [0.1s, 7.0s] against `welcome-horror.mp3`, and `tailCross > 0.98` against `horror-laugh-long.mp3` from 1.0s to the end.
   - *Mitigation*: Both candidate assets adhere sample-accurately to these exact test windows (`cross = 1.0000`, `correlation = 1.0000`, `tailCross = 0.9938`).

## Alternatives Considered

1. **Alternative 1: Global RMS / Aggressive Compressor Pass (Rejected)**:
   - Attempting to force the 200 ms RMS higher via an FFmpeg `compand` or `loudnorm` filter.
   - *Why rejected*: Fails perceptually. It does not alter the structural silence of the 429 ms gap; it merely pumps room noise and creates harsh distortion during syllable attacks.

2. **Alternative 2: Single Longer Loop (e.g., 2.2s instead of 1.1s) (Rejected)**:
   - Splicing two copies of the laugh together without crossfading.
   - *Why rejected*: Simply delays the drop from occurring every 1.1s to every 2.2s. The drop remains equally jarring when it occurs.

3. **Alternative 3: Splicing in `demonic-laugh-preview.mp3` (Rejected)**:
   - Using the public domain "Evil Laughter" sample mentioned in `CREDITS.md` `[S-006]`.
   - *Why rejected*: Violates the core product contract requiring the original welcome voice and character to be preserved (`tests/horror-laugh.test.ts`).

4. **Alternative 4: Structural Equal-Power Crossfade Chain (Recommended)**:
   - Splicing from the climax peak (8.260s) directly into the Syllable 3 attack (7.470s) using an 80 ms equal-power crossfade.
   - *Why accepted*: Preserves 100% of the original vocal identity, eliminates all pauses > 140 ms, sustains energy naturally, and respects all governing contracts.

## Unknowns and Limits

- **Lossy MP3 Bit Reservoir Dynamics**: LAME encoding at 128 kbps mono introduces tiny boundary sample shifts (~1152-sample MDCT frames). Verification confirms that these lossy encoder variations are < 0.05 dB RMS and do not affect perceptual loudness or test correlation thresholds.
- **Microphone Reverb Tail**: The original recording has natural room reverberation. The 80 ms crossfade at 8.260s seamlessly blends the reverb tail of the climax into the attack of Syllable 3 without audible reverberant truncation.

## Recommended Next Actions

1. **Implement the Targeted Regression Test**:
   Add the non-pumping perceptual check to `tests/horror-laugh.test.ts` to lock in the requirement and prevent future regressions:

   ```typescript
   test('sustains laugh energy without phrase-end pumping or periodic volume dropouts', async () => {
     const laugh = await decode('horror-laugh-long.mp3');
     const extended = await decode('welcome-horror-extended.mp3');
     const sr = 44100;
     const win = Math.round(0.02 * sr); // 20ms RMS window
     const step = Math.round(0.005 * sr); // 5ms step

     for (const [name, audio, laughStart] of [['laugh', laugh, 0.1], ['extended', extended, 7.35]] as const) {
       const end = audio.length - Math.round(0.1 * sr);
       let gapStart: number | null = null;
       let maxDipDuration = 0;
       for (let i = Math.round(laughStart * sr); i < end - win; i += step) {
         let sum = 0;
         for (let j = 0; j < win; j++) sum += audio[i + j] ** 2;
         const db = 20 * Math.log10(Math.sqrt(sum / win) / 32768);
         const t = i / sr;
         if (db < -20) {
           if (gapStart === null) gapStart = t;
         } else {
           if (gapStart !== null) {
             const dur = t - gapStart;
             if (dur > maxDipDuration) maxDipDuration = dur;
             gapStart = null;
           }
         }
       }
       // Natural syllable gaps in welcome-horror.mp3 do not exceed 135 ms.
       // v5 has continuous dips of 305–309 ms.
       expect(maxDipDuration).toBeLessThan(0.15);
     }
   });
   ```

2. **Apply the Direct DSP Generator**:
   Use a concise Python stdlib script (or FFmpeg filter_complex) to regenerate `public/audio/horror-laugh-long.mp3` and `public/audio/welcome-horror-extended.mp3`:

   ```python
   import subprocess, struct, math
   from pathlib import Path

   audio_dir = Path("public/audio")
   sr = 44100
   fade_len = int(0.08 * sr) # 80ms

   # 1. Decode original
   proc = subprocess.run(
       ["ffmpeg", "-v", "error", "-i", str(audio_dir / "welcome-horror.mp3"), "-f", "s16le", "-ar", "44100", "-ac", "1", "-"],
       stdout=subprocess.PIPE, check=True
   )
   orig = struct.unpack(f"<{len(proc.stdout)//2}h", proc.stdout)

   def xfade_concat(segA, segB, fade_samples):
       tailA, headB = segA[-fade_samples:], segB[:fade_samples]
       blended = [
           int(tailA[i] * math.cos(i / fade_samples * math.pi / 2) + headB[i] * math.sin(i / fade_samples * math.pi / 2))
           for i in range(fade_samples)
       ]
       return segA[:-fade_samples] + blended + segB[fade_samples:]

   s_head = list(orig[int(7.35 * sr) : int(8.26 * sr)])
   s_loop = list(orig[int(7.47 * sr) : int(8.26 * sr)])

   # 2. Build horror-laugh-long.mp3 (6.75s = 297,675 samples)
   laugh = list(s_head)
   while len(laugh) < int(6.75 * sr) + fade_len:
       laugh = xfade_concat(laugh, s_loop, fade_len)
   laugh = laugh[:int(6.75 * sr)]
   fade_out = int(0.03 * sr)
   for i in range(fade_out):
       laugh[-fade_out + i] = int(laugh[-fade_out + i] * (1 - i / fade_out))

   # 3. Build welcome-horror-extended.mp3 (15.20s = 670,320 samples)
   speech = list(orig[:int(7.35 * sr)])
   shared_tail = laugh[44100:]
   bridge_target_len = int(15.20 * sr) - len(speech) - len(shared_tail) + fade_len
   bridge = list(s_head)
   while len(bridge) < bridge_target_len + fade_len:
       bridge = xfade_concat(bridge, s_loop, fade_len)
   extended = speech + xfade_concat(bridge[:bridge_target_len], shared_tail, fade_len)
   extended = extended[:int(15.20 * sr)]

   # 4. Encode to MP3
   for filename, samples in [("horror-laugh-long.mp3", laugh), ("welcome-horror-extended.mp3", extended)]:
       raw_bytes = struct.pack(f"<{len(samples)}h", *samples)
       subprocess.run(
           ["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", "-",
            "-c:a", "libmp3lame", "-b:a", "128k", str(audio_dir / filename)],
           input=raw_bytes, check=True
       )
   ```

3. **Verify Candidate via Test Suite**:
   Run `bun test tests/horror-laugh.test.ts` to confirm 100% pass on all existing contracts and the new perceptual regression check.
