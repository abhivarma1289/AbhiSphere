/**
 * 🎙️ Live voice audio helpers.
 *   - Mic → 16 kHz, 16-bit PCM chunks (what Gemini Live wants), sent every 100 ms.
 *     Echo cancellation ON, so the AI doesn't hear itself through the speaker.
 *   - Player: plays the AI's 24 kHz PCM chunks back-to-back; stop() cuts it instantly (you interrupted).
 */

// runs on the audio thread: average down to 16 kHz, turn into 16-bit numbers, 1600 samples (100 ms) per message
const WORKLET = `
class AuraMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.acc = 0; this.sum = 0; this.cnt = 0;
    this.buf = new Int16Array(1600); this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.cnt++; this.acc += 1;
      if (this.acc >= this.ratio) {
        this.acc -= this.ratio;
        const s = Math.max(-1, Math.min(1, this.sum / this.cnt));
        this.sum = 0; this.cnt = 0;
        this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf.buffer, [this.buf.buffer]);
          this.buf = new Int16Array(1600); this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('aura-mic', AuraMic);
`;

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface Mic {
  stop: () => void;
}

/** start the mic; onChunk gets base64 PCM + a 0..1 loudness */
/**
 * echoCancel ON (speaker): the phone goes into "call mode" so the AI doesn't hear itself — but the volume
 * buttons then change CALL volume. Headphones: OFF → plays like normal media (louder, normal volume buttons).
 */
export async function startMic(onChunk: (b64: string, level: number) => void, echoCancel = true): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // noise suppression OFF: it treats a voice from across the room as noise; echo cancelling + auto-gain stay on
    audio: { echoCancellation: echoCancel, noiseSuppression: false, autoGainControl: true, channelCount: 1 },
  });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "aura-mic");
  node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    const pcm = new Int16Array(e.data);
    let sq = 0;
    for (let i = 0; i < pcm.length; i += 4) sq += (pcm[i] / 32768) ** 2;
    const level = Math.min(1, Math.sqrt(sq / (pcm.length / 4)) * 4);
    onChunk(toBase64(new Uint8Array(e.data)), level);
  };
  src.connect(node); // not connected to the speakers — we only listen
  if (ctx.state === "suspended") await ctx.resume();
  return {
    stop: () => {
      node.port.onmessage = null;
      src.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop()); // 🎧 mic fully released (Bluetooth goes back to music quality)
      void ctx.close();
    },
  };
}

/** plays the AI's voice (24 kHz PCM chunks) seamlessly */
export class Player {
  readonly ctx = new AudioContext();
  private next = 0;
  private sources = new Set<AudioBufferSourceNode>();
  // 🔊 our own volume (boost up to 3×) → a compressor so loud doesn't crackle
  private readonly gain = this.ctx.createGain();
  private readonly comp = this.ctx.createDynamicsCompressor();

  constructor(volume = 1) {
    this.comp.threshold.value = -16;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.2;
    this.gain.connect(this.comp).connect(this.ctx.destination);
    this.setVolume(volume);
  }

  setVolume(v: number) {
    this.gain.gain.setTargetAtTime(Math.max(0, Math.min(3, v)), this.ctx.currentTime, 0.05);
  }

  async resume() {
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  play(b64: string, rate = 24000) {
    const bin = atob(b64);
    const n = bin.length >> 1;
    if (!n) return;
    const buf = this.ctx.createBuffer(1, n, rate);
    const out = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      out[i] = (v >= 0x8000 ? v - 0x10000 : v) / 32768;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    const at = Math.max(this.ctx.currentTime + 0.03, this.next);
    src.start(at);
    this.next = at + buf.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
  }

  /** you started talking → cut the AI off right now */
  stop() {
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already ended */
      }
    });
    this.sources.clear();
    this.next = 0;
  }

  get playing() {
    return this.ctx.currentTime < this.next - 0.02;
  }

  close() {
    this.stop();
    void this.ctx.close();
  }
}
