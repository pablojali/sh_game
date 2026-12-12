import type { AirSound, RadioScript } from './radioScript';

/**
 * The radio read aloud: the device's own text-to-speech voice in the game's language, framed by
 * the sounds of a receiver (squelch clicks, a hiss under the voice, bursts of static where words
 * were lost). Free and offline; on a device with no voice for the language, the radio stays
 * text only.
 *
 * Browsers do not let a page filter the speech voice itself, so the radio effect is the static
 * around and under it, a narrower range of voices and settings per speaker, and a quieter voice
 * under heavy interference.
 */

const STORAGE_KEY = 'shelter-radio-voice';

/** A full language tag for each game language (speech engines want one). */
const LANG_TAGS: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  de: 'de-DE',
  fr: 'fr-FR',
  pt: 'pt-BR',
  zh: 'zh-CN',
  ja: 'ja-JP',
};

/** How each voice of the outside world talks. Others (survivors, groups) share one. */
const PROFILES: Record<string, { pitch: number; rate: number; female: boolean }> = {
  general: { pitch: 1, rate: 0.95, female: true },
  anchor: { pitch: 0.9, rate: 1, female: false },
  rescue: { pitch: 0.85, rate: 1.05, female: false },
};
const OTHER = { pitch: 1.1, rate: 1, female: false };

const FEMALE =
  /female|woman|helena|monica|mónica|paulina|samantha|victoria|karen|moira|tessa|amelie|amélie|anna|alice|luciana|joana|kyoko|ting|mei|sabina|laura|elena|maria|marie|hortense|katja|hedda|zira|nanami|xiaoxiao/i;

/** Hiss under the voice, by how bad the air is (gain). */
const BED: Record<AirSound, number> = {
  clear: 0.015,
  partial: 0.04,
  garbled: 0.09,
  unintelligible: 0.12,
  lost: 0.08,
};

type Listener = () => void;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

class RadioVoice {
  #enabled = storage()?.getItem(STORAGE_KEY) !== 'off';
  #listeners = new Set<Listener>();
  #queue: { script: RadioScript; lang: string }[] = [];
  #playing = false;
  /** Bumped by `stop`: a job from an older generation stops at its next step. */
  #generation = 0;
  #ctx: AudioContext | null = null;
  #noise: AudioBuffer | null = null;
  #bed: { gain: GainNode; source: AudioBufferSourceNode } | null = null;

  constructor() {
    if (this.supported) speechSynthesis.addEventListener('voiceschanged', () => this.#notify());
  }

  get supported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  /** Whether the device has a voice for this game language. */
  hasVoice(lang: string): boolean {
    return this.supported && this.#voices(lang).length > 0;
  }

  get enabled(): boolean {
    return this.#enabled;
  }

  setEnabled(on: boolean): void {
    this.#enabled = on;
    storage()?.setItem(STORAGE_KEY, on ? 'on' : 'off');
    if (!on) this.stop();
    this.#notify();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** For React: changes when the setting or the device's voices change. */
  getSnapshot = (): string =>
    `${String(this.#enabled)}:${this.supported ? speechSynthesis.getVoices().length : 0}`;

  #notify(): void {
    for (const l of this.#listeners) l();
  }

  /** Plays a message after the ones already playing (only the latest few are kept). */
  play(script: RadioScript, lang: string): void {
    if (!this.#enabled || !this.supported) return;
    this.#queue = [...this.#queue, { script, lang }].slice(-2);
    if (!this.#playing) void this.#run();
  }

  /** Silences the radio now (leaving the game, muting). */
  stop(): void {
    this.#generation += 1;
    this.#queue = [];
    if (this.supported) speechSynthesis.cancel();
    this.#stopBed();
  }

  async #run(): Promise<void> {
    this.#playing = true;
    try {
      for (let job = this.#queue.shift(); job; job = this.#queue.shift()) {
        await this.#playOne(job.script, job.lang, this.#generation);
      }
    } finally {
      this.#playing = false;
    }
  }

  async #playOne(script: RadioScript, lang: string, generation: number): Promise<void> {
    const live = () => generation === this.#generation && this.#enabled;
    await this.#burst(0.12, 0.25);
    this.#startBed(script.air);
    if (script.pieces.length === 0) {
      // A voice under the static, or only static: the hiss swells and fades.
      await this.#wobble(script.air === 'unintelligible' ? 2600 : 1500);
    }
    for (const [i, piece] of script.pieces.entries()) {
      if (!live()) break;
      await this.#say(piece, lang, script.speaker, script.air);
      if (i < script.pieces.length - 1 && live()) await this.#burst(0.5, 0.3);
    }
    this.#stopBed();
    if (live()) await this.#burst(0.1, 0.2);
  }

  #voices(lang: string): SpeechSynthesisVoice[] {
    return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
  }

  #voiceFor(lang: string, speaker: string | undefined): SpeechSynthesisVoice | null {
    const voices = this.#voices(lang);
    if (voices.length === 0) return null;
    const profile = (speaker && PROFILES[speaker]) || OTHER;
    const fitting = voices.filter((v) => FEMALE.test(v.name) === profile.female);
    const pool = fitting.length > 0 ? fitting : voices;
    // A different voice per speaker where the device has several.
    const index = [...(speaker ?? '')].reduce((n, c) => n + c.charCodeAt(0), 0);
    return pool[index % pool.length] ?? null;
  }

  /** Speaks a piece, sentence by sentence (long utterances get cut off in some browsers). */
  async #say(text: string, lang: string, speaker: string | undefined, air: AirSound) {
    const profile = (speaker && PROFILES[speaker]) || OTHER;
    const voice = this.#voiceFor(lang, speaker);
    const sentences = text.split(/(?<=[.!?。！？])\s*/).filter((s) => s.trim());
    for (const sentence of sentences) {
      await new Promise<void>((done) => {
        const u = new SpeechSynthesisUtterance(sentence);
        u.lang = LANG_TAGS[lang] ?? lang;
        if (voice) u.voice = voice;
        u.pitch = profile.pitch;
        u.rate = profile.rate;
        u.volume = air === 'garbled' ? 0.65 : air === 'partial' ? 0.85 : 1;
        // Some engines never fire `end`: never wait longer than the sentence could take.
        const timer = setTimeout(done, 2000 + sentence.length * 120);
        u.onend = u.onerror = () => {
          clearTimeout(timer);
          done();
        };
        speechSynthesis.speak(u);
      });
    }
  }

  // --- Static ----------------------------------------------------------------------------------

  #audio(): { ctx: AudioContext; noise: AudioBuffer } | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!this.#ctx) {
      this.#ctx = new AudioContext();
      const length = this.#ctx.sampleRate * 2;
      this.#noise = this.#ctx.createBuffer(1, length, this.#ctx.sampleRate);
      const data = this.#noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.#ctx.state === 'suspended') void this.#ctx.resume();
    return this.#noise ? { ctx: this.#ctx, noise: this.#noise } : null;
  }

  /** Noise through a radio's narrow band, into a gain node. */
  #hiss(level: number): { gain: GainNode; source: AudioBufferSourceNode } | null {
    const audio = this.#audio();
    if (!audio) return null;
    const { ctx, noise } = audio;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800;
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(band).connect(gain).connect(ctx.destination);
    source.start();
    return { gain, source };
  }

  async #burst(seconds: number, level: number): Promise<void> {
    const hiss = this.#hiss(0);
    if (!hiss || !this.#ctx) return;
    const now = this.#ctx.currentTime;
    hiss.gain.gain.setValueAtTime(0, now);
    hiss.gain.gain.linearRampToValueAtTime(level, now + 0.02);
    hiss.gain.gain.linearRampToValueAtTime(0, now + seconds);
    hiss.source.stop(now + seconds + 0.05);
    await wait(seconds * 1000);
  }

  #startBed(air: AirSound): void {
    this.#stopBed();
    this.#bed = this.#hiss(BED[air]);
  }

  async #wobble(ms: number): Promise<void> {
    const bed = this.#bed;
    if (bed && this.#ctx) {
      const now = this.#ctx.currentTime;
      const base = bed.gain.gain.value;
      for (let t = 0; t < ms / 1000; t += 0.25)
        bed.gain.gain.linearRampToValueAtTime(
          base * (1 + 1.5 * Math.abs(Math.sin(t * 5))),
          now + t,
        );
    }
    await wait(ms);
  }

  #stopBed(): void {
    try {
      this.#bed?.source.stop();
    } catch {
      // Already stopped.
    }
    this.#bed = null;
  }
}

export const radioVoice = new RadioVoice();
