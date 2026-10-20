// Keep breathing gaps and short word boundaries, but shorten long TTS pauses.
export const VOICE_TTS_RATE = '--rate=-2%';
export const VOICE_AUDIO_FILTER = [
  'aresample=44100',
  'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-45dB:stop_silence=0.08',
  'asetrate=44100*0.97', 'aresample=44100', 'atempo=1.03',
  'highpass=f=65', 'equalizer=f=150:t=q:w=1:g=3',
  'aecho=0.8:0.88:65|110:0.08|0.04', 'loudnorm=I=-17:TP=-2:LRA=9',
].join(',');
