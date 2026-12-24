/**
 * music-generator.ts
 * Zero-dependency procedural background music generator using Web Audio OfflineAudioContext.
 * Renders real stereo AudioBuffers + WAV blobs that work seamlessly with timeline waveforms,
 * IndexedDB autosave, ZIP backup/restore, and Mediabunny MP4/WebM export.
 */

export type MusicThemeId =
  | 'lofi'
  | 'synthwave'
  | 'gaming'
  | 'corporate'
  | 'cinematic'
  | 'minimal';

export interface MusicThemeInfo {
  id: MusicThemeId;
  name: string;
  description: string;
  defaultBpm: number;
  bpmRange: [number, number];
}

export const MUSIC_THEMES: MusicThemeInfo[] = [
  {
    id: 'lofi',
    name: 'Lo-Fi Chill',
    description: 'Warm electric-piano chords, mellow bass, soft boom-bap & light vinyl',
    defaultBpm: 78,
    bpmRange: [65, 95],
  },
  {
    id: 'synthwave',
    name: 'Synthwave / Cyber',
    description: 'Driving 8th-note bass arp, gated snare & detuned retro pads',
    defaultBpm: 112,
    bpmRange: [95, 130],
  },
  {
    id: 'gaming',
    name: 'Gaming / Hype',
    description: 'Punchy 808 sub bass, rolling hi-hats & bright energetic plucks',
    defaultBpm: 135,
    bpmRange: [115, 160],
  },
  {
    id: 'corporate',
    name: 'Corporate / Tech',
    description: 'Clean upbeat pluck arpeggios & steady four-on-the-floor pulse',
    defaultBpm: 118,
    bpmRange: [100, 135],
  },
  {
    id: 'cinematic',
    name: 'Cinematic / Ambient',
    description: 'Evolving stereo pads, deep sub swells & shimmering chimes',
    defaultBpm: 72,
    bpmRange: [55, 95],
  },
  {
    id: 'minimal',
    name: 'Tutorial / Minimal',
    description: 'Subtle warm pulse designed to sit cleanly behind voiceovers',
    defaultBpm: 96,
    bpmRange: [80, 115],
  },
];

export interface GeneratedMusicResult {
  name: string;
  theme: MusicThemeId;
  bpm: number;
  duration: number;
  blob: Blob;
  objectUrl: string;
  audioBuffer: AudioBuffer;
  waveform: number[];
}

// Seeded PRNG for reproducible yet regenerable variations
function createRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playKick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  gainAmount = 0.55,
  decay = 0.22
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.08);
  osc.frequency.exponentialRampToValueAtTime(28, time + decay);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount, time + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);
}

function playSnare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount = 0.22,
  decay = 0.16,
  filterFreq = 1800
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, time);
  filter.Q.setValueAtTime(0.8, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainAmount, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + decay + 0.02);
}

function playHiHat(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount = 0.07,
  decay = 0.05
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(6500, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainAmount, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + decay + 0.02);
}

function playTone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  duration: number,
  type: OscillatorType,
  gainAmount: number,
  attack = 0.02,
  cutoff?: number
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0008, time);
  gain.gain.linearRampToValueAtTime(gainAmount, time + Math.min(attack, duration * 0.4));
  gain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

  if (cutoff) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(dest);

  osc.start(time);
  osc.stop(time + duration + 0.04);
}

function playPadChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  notes: number[],
  time: number,
  duration: number,
  gainPerNote = 0.055,
  type: OscillatorType = 'triangle',
  cutoff = 1100
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff * 0.7, time);
  filter.frequency.linearRampToValueAtTime(cutoff, time + duration * 0.4);
  filter.frequency.linearRampToValueAtTime(cutoff * 0.65, time + duration);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0008, time);
  gain.gain.linearRampToValueAtTime(gainPerNote, time + Math.min(0.35, duration * 0.25));
  gain.gain.setValueAtTime(gainPerNote * 0.85, time + duration * 0.78);
  gain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

  filter.connect(gain);
  gain.connect(dest);

  notes.forEach((midi) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToFreq(midi), time);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + duration + 0.05);
  });
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function extractWaveform(audioBuffer: AudioBuffer, samples = 60): number[] {
  const raw = audioBuffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(raw.length / samples));
  const peaks: number[] = [];
  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (let j = 0; j < blockSize; j++) {
      sum += Math.abs(raw[i * blockSize + j] || 0);
    }
    peaks.push(Math.min(1, (sum / blockSize) * 2.5));
  }
  return peaks;
}

export async function generateThemeMusic(
  theme: MusicThemeId,
  options: { bpm?: number; duration?: number; seed?: number } = {}
): Promise<GeneratedMusicResult> {
  const info = MUSIC_THEMES.find((t) => t.id === theme) || MUSIC_THEMES[0];
  const bpm = Math.max(50, Math.min(180, Math.round(options.bpm || info.defaultBpm)));
  const duration = Math.max(2, Math.min(180, Number(options.duration) || 12));
  const seed = options.seed ?? Math.floor(Math.random() * 100000);
  const rng = createRng(seed);

  const sampleRate = 44100;
  const offline = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);

  const master = offline.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.75, Math.min(0.4, duration * 0.1));
  if (duration > 1.2) {
    master.gain.setValueAtTime(0.75, duration - 0.8);
    master.gain.exponentialRampToValueAtTime(0.001, duration);
  }
  master.connect(offline.destination);

  // Subtle stereo echo bus for warmth and depth
  const delayL = offline.createDelay(1.0);
  const delayR = offline.createDelay(1.0);
  const beat = 60 / bpm;
  delayL.delayTime.value = Math.min(0.5, beat * 0.75);
  delayR.delayTime.value = Math.min(0.6, beat * 0.5);
  const fbGain = offline.createGain();
  fbGain.gain.value = 0.22;
  const wetGain = offline.createGain();
  wetGain.gain.value = theme === 'cinematic' ? 0.34 : 0.18;

  delayL.connect(fbGain);
  fbGain.connect(delayR);
  delayR.connect(wetGain);
  delayL.connect(wetGain);
  wetGain.connect(master);

  const noiseBuffer = createNoiseBuffer(offline, 1.0);
  const barDur = beat * 4;
  const totalBars = Math.ceil(duration / barDur);

  // Musical progressions (MIDI notes)
  const progressions: Record<MusicThemeId, number[][][]> = {
    lofi: [
      [
        [57, 60, 64, 67], // Am7
        [53, 57, 60, 64], // Fmaj7
        [55, 59, 62, 65], // G7
        [52, 55, 59, 62], // Em7
      ],
      [
        [62, 65, 69, 72], // Dm7
        [55, 59, 62, 65], // G7
        [60, 64, 67, 71], // Cmaj7
        [57, 60, 64, 67], // Am7
      ],
    ],
    synthwave: [
      [
        [45, 52, 57, 60], // Am
        [41, 48, 53, 57], // F
        [48, 55, 60, 64], // C
        [43, 50, 55, 59], // G
      ],
    ],
    gaming: [
      [
        [40, 47, 52, 55], // Em
        [48, 55, 60, 64], // C
        [43, 50, 55, 59], // G
        [45, 52, 57, 60], // Am
      ],
    ],
    corporate: [
      [
        [60, 64, 67, 71], // Cmaj7
        [55, 59, 62, 67], // G
        [57, 60, 64, 69], // Am
        [53, 57, 60, 65], // F
      ],
    ],
    cinematic: [
      [
        [50, 57, 62, 65], // Dm
        [46, 53, 58, 62], // Bb
        [48, 55, 60, 64], // C
        [45, 52, 57, 61], // A
      ],
    ],
    minimal: [
      [
        [57, 60, 64], // Am
        [53, 57, 60], // F
        [60, 64, 67], // C
        [55, 59, 62], // G
      ],
    ],
  };

  const progChoices = progressions[theme];
  const chords = progChoices[Math.floor(rng() * progChoices.length)];

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    const chord = chords[bar % chords.length];
    const rootMidi = chord[0];

    if (theme === 'lofi') {
      playPadChord(offline, master, chord, barStart, barDur * 0.96, 0.08, 'triangle', 950);
      playTone(offline, master, midiToFreq(rootMidi - 12), barStart, barDur * 0.9, 'sine', 0.22, 0.03);
      playKick(offline, master, barStart, 0.42, 0.2);
      playKick(offline, master, barStart + beat * 2.5, 0.34, 0.18);
      playSnare(offline, master, noiseBuffer, barStart + beat, 0.14, 0.13, 1200);
      playSnare(offline, master, noiseBuffer, barStart + beat * 3, 0.14, 0.13, 1200);
      for (let step = 0; step < 8; step++) {
        const swing = step % 2 === 1 ? beat * 0.06 : 0;
        playHiHat(offline, master, noiseBuffer, barStart + step * (beat * 0.5) + swing, 0.035, 0.045);
      }
      // Occasional soft electric-piano melody note
      if (rng() > 0.3) {
        const mNote = chord[Math.floor(rng() * chord.length)] + 12;
        playTone(offline, delayL, midiToFreq(mNote), barStart + beat * (1.5 + Math.floor(rng() * 2)), beat * 1.2, 'sine', 0.07, 0.015);
      }
    } else if (theme === 'synthwave') {
      playPadChord(offline, master, chord.map((n) => n + 12), barStart, barDur * 0.98, 0.045, 'sawtooth', 850);
      for (let step = 0; step < 8; step++) {
        const t = barStart + step * (beat * 0.5);
        const bassNote = step % 4 === 3 ? rootMidi + 7 : rootMidi;
        playTone(offline, master, midiToFreq(bassNote - 12), t, beat * 0.42, 'sawtooth', 0.14, 0.01, 520);
        if (step % 2 === 0) {
          playKick(offline, master, t, 0.48, 0.22);
        } else {
          playHiHat(offline, master, noiseBuffer, t, 0.05, 0.05);
        }
      }
      playSnare(offline, master, noiseBuffer, barStart + beat, 0.22, 0.24, 1500);
      playSnare(offline, master, noiseBuffer, barStart + beat * 3, 0.22, 0.24, 1500);
      // Shimmer arp
      for (let step = 0; step < 4; step++) {
        const arpNote = chord[step % chord.length] + 12;
        playTone(offline, delayL, midiToFreq(arpNote), barStart + step * beat + beat * 0.5, beat * 0.4, 'triangle', 0.06, 0.01);
      }
    } else if (theme === 'gaming') {
      playKick(offline, master, barStart, 0.62, 0.26);
      playKick(offline, master, barStart + beat * 1.5, 0.48, 0.2);
      playKick(offline, master, barStart + beat * 2.75, 0.52, 0.22);
      playSnare(offline, master, noiseBuffer, barStart + beat, 0.24, 0.15, 2200);
      playSnare(offline, master, noiseBuffer, barStart + beat * 3, 0.24, 0.15, 2200);
      playTone(offline, master, midiToFreq(rootMidi - 12), barStart, beat * 1.4, 'sine', 0.34, 0.01);
      playTone(offline, master, midiToFreq(rootMidi - 12), barStart + beat * 2, beat * 1.7, 'sine', 0.3, 0.01);
      for (let step = 0; step < 16; step++) {
        const roll = step >= 12 ? 0.065 : 0.038;
        playHiHat(offline, master, noiseBuffer, barStart + step * (beat * 0.25), roll, 0.035);
      }
      for (let step = 0; step < 8; step++) {
        if (rng() > 0.35) {
          const note = chord[Math.floor(rng() * chord.length)] + 24;
          playTone(offline, delayL, midiToFreq(note), barStart + step * (beat * 0.5), beat * 0.28, 'square', 0.04, 0.006, 1900);
        }
      }
    } else if (theme === 'corporate') {
      playPadChord(offline, master, chord, barStart, barDur * 0.96, 0.05, 'triangle', 1200);
      for (let b = 0; b < 4; b++) {
        playKick(offline, master, barStart + b * beat, 0.34, 0.16);
        playHiHat(offline, master, noiseBuffer, barStart + b * beat + beat * 0.5, 0.04, 0.04);
      }
      for (let step = 0; step < 8; step++) {
        const note = chord[step % chord.length] + (step >= 4 ? 12 : 0);
        playTone(offline, delayL, midiToFreq(note), barStart + step * (beat * 0.5), beat * 0.35, 'triangle', 0.09, 0.01);
      }
      playTone(offline, master, midiToFreq(rootMidi - 12), barStart, barDur * 0.9, 'sine', 0.18, 0.02);
    } else if (theme === 'cinematic') {
      playPadChord(offline, master, chord, barStart, barDur * 1.05, 0.09, 'sawtooth', 720);
      playTone(offline, master, midiToFreq(rootMidi - 24), barStart, barDur * 0.95, 'sine', 0.26, 0.35);
      // Shimmer chime on bar transitions
      if (bar % 2 === 0) {
        const chime = chord[chord.length - 1] + 24;
        playTone(offline, delayL, midiToFreq(chime), barStart + 0.05, barDur * 0.8, 'sine', 0.06, 0.02);
      }
    } else {
      // minimal / tutorial
      playPadChord(offline, master, chord, barStart, barDur * 0.95, 0.045, 'sine', 900);
      playKick(offline, master, barStart, 0.26, 0.16);
      playKick(offline, master, barStart + beat * 2, 0.22, 0.16);
      for (let step = 0; step < 4; step++) {
        playHiHat(offline, master, noiseBuffer, barStart + step * beat + beat * 0.5, 0.025, 0.03);
      }
    }
  }

  const audioBuffer = await offline.startRendering();
  const blob = encodeAudioBufferToWav(audioBuffer);
  const objectUrl = URL.createObjectURL(blob);
  const waveform = extractWaveform(audioBuffer, 60);

  return {
    name: `${info.name} (${bpm} BPM).wav`,
    theme,
    bpm,
    duration,
    blob,
    objectUrl,
    audioBuffer,
    waveform,
  };
}
