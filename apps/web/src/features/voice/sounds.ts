import { getVoicePrefs } from "./voice-prefs";

/**
 * 🎵 Soft UI chimes, GENERATED in code (Web Audio) — no audio files to download.
 *   start  → rising two-note "I'm listening"
 *   stop   → falling two-note "got it"
 *   send   → a short airy "whoosh" (sent to the AI)
 *   cancel → one low soft note
 * Quiet on purpose; turn off in Profile → Voice.
 */
type Chime = "start" | "stop" | "send" | "cancel";

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null; // no Web Audio → silently skip
  }
}

function tone(ac: AudioContext, freq: number, at: number, dur: number, volume = 0.07, type: OscillatorType = "sine") {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  // gentle envelope: quick fade-in, smooth fade-out (no clicks)
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export function playChime(kind: Chime) {
  if (!getVoicePrefs().sounds) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  switch (kind) {
    case "start":
      tone(ac, 660, t, 0.12);
      tone(ac, 990, t + 0.09, 0.18);
      break;
    case "stop":
      tone(ac, 880, t, 0.12);
      tone(ac, 587, t + 0.09, 0.2);
      break;
    case "send": {
      // a quick upward glide
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(1250, t + 0.16);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain).connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.22);
      break;
    }
    case "cancel":
      tone(ac, 330, t, 0.18, 0.05);
      break;
  }
}
