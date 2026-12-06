import tap from './assets/audio/se_tap.mp3';
import yes from './assets/audio/se_yes.m4a';
import no from './assets/audio/se_no.m4a';

export function prepareEntryCues() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context;
  try {
    if (AudioContext) context = new AudioContext({ latencyHint: 'interactive' });
  } catch {
    // The prepared media elements still work when Web Audio is unavailable.
  }

  const cues = new Map();
  for (const [name, data] of Object.entries({ tap, yes, no })) {
    const type = name === 'tap' ? 'audio/mpeg' : 'audio/mp4';
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = .6;
    audio.src = audio.canPlayType(type)
      ? URL.createObjectURL(new Blob([data], { type }))
      : `assets/audio/se_${name}.mp3`;
    const cue = { audio, buffer: null };
    if (context) {
      try {
        const decoding = context.decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
          buffer => { cue.buffer = buffer; }, () => {});
        if (decoding) decoding.catch(() => {});
      } catch {
        // Play the already prepared media element if this decoder rejects the format.
      }
    }
    cues.set(name, cue);
  }

  function playMedia(audio) {
    if (audio.readyState > 0) audio.currentTime = 0;
    const playing = audio.play();
    if (playing) playing.catch(() => {});
  }

  return {
    get running() { return context && context.state === 'running'; },
    play(name) {
      const cue = cues.get(name);
      if (!cue) return false;
      if (!context || !cue.buffer || !['running', 'suspended'].includes(context.state)) {
        playMedia(cue.audio);
        return true;
      }

      try {
        const source = context.createBufferSource();
        const volume = context.createGain();
        source.buffer = cue.buffer;
        volume.gain.value = .6;
        source.connect(volume);
        volume.connect(context.destination);
        source.onended = () => {
          source.disconnect();
          volume.disconnect();
        };
        if (context.state === 'suspended') {
          context.resume().catch(() => {
            source.stop();
            playMedia(cue.audio);
          });
        }
        source.start();
      } catch {
        playMedia(cue.audio);
      }
      return true;
    }
  };
}
