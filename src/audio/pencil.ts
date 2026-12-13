/**
 * The scratch of a pencil on paper, for the journal page being written: filtered noise whose
 * loudness follows the writing (`level`, 0 to 1, called every frame). Made on the device, no
 * sound file. Silent where the browser has no Web Audio or has not allowed sound yet.
 */
class PencilSound {
  #ctx: AudioContext | null = null;
  #noise: AudioBuffer | null = null;
  #source: AudioBufferSourceNode | null = null;
  #gain: GainNode | null = null;

  /** Starts the (silent) scratch; `level` makes it heard. */
  start(): void {
    if (this.#source || typeof AudioContext === 'undefined') return;
    try {
      this.#ctx ??= new AudioContext();
      const ctx = this.#ctx;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      if (!this.#noise) {
        const length = ctx.sampleRate * 2;
        this.#noise = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = this.#noise.getChannelData(0);
        // Grainy noise: paper fibres under the graphite.
        for (let i = 0; i < length; i++)
          data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.03 ? 1 : 0.45);
      }
      const source = ctx.createBufferSource();
      source.buffer = this.#noise;
      source.loop = true;
      const high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 1400;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 3800;
      band.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(high).connect(band).connect(gain).connect(ctx.destination);
      source.start();
      this.#source = source;
      this.#gain = gain;
    } catch {
      this.#source = null;
    }
  }

  /** How hard the pencil presses right now (0: lifted). */
  level(value: number): void {
    if (!this.#ctx || !this.#gain) return;
    const v = Math.max(0, Math.min(1, value));
    this.#gain.gain.setTargetAtTime(v * 0.22, this.#ctx.currentTime, 0.015);
  }

  stop(): void {
    const source = this.#source;
    if (!source || !this.#ctx || !this.#gain) return;
    this.#gain.gain.setTargetAtTime(0, this.#ctx.currentTime, 0.02);
    try {
      source.stop(this.#ctx.currentTime + 0.15);
    } catch {
      // Already stopped.
    }
    this.#source = null;
    this.#gain = null;
  }
}

export const pencilSound = new PencilSound();
