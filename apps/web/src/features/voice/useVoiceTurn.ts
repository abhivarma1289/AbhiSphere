import { useRef, useState } from "react";

/**
 * 🎧 Voice mode's ears — the way Gemini / ChatGPT voice work, instead of the phone's built-in recogniser
 * (which drops a lone "hi" or "yes" as noise on Android).
 *
 *   1. We RECORD the mic ourselves (MediaRecorder).
 *   2. We watch the VOLUME (Web Audio analyser) → "you're talking" / "you stopped".
 *   3. Talking, then ~1 s of quiet → the turn ends → `onTurn(clip)`; the page sends the clip to the server,
 *      Gemini writes down the words.
 *   No talking at all for a while → `onTurn(null)` ("didn't catch that").
 *
 * 🎧 The mic is opened for ONE listening turn and fully closed right after. An open mic puts Android into
 * "call mode" — Bluetooth headphones then drop to the phone-call profile (8–16 kHz mono) and the AI's
 * voice sounds garbled ("gur gur"). Closed mic → headphones go back to music quality while the AI speaks.
 * (Re-opening is quick and doesn't ask for permission again.)
 */

const TICK_MS = 50;
const SILENCE_MS = 1000; // quiet this long after talking = your turn is over
const NO_SPEECH_MS = 8000; // nobody talks → give up
const MAX_TURN_MS = 30_000; // one turn can't grow forever
const GRACE_MS = 250; // ignore the start (our own chime, mic click)
const MIN_TALK_MS = 120; // this much loud sound = real speech (a short "hi" is ~200 ms)

/** The first format this browser can record (Chrome → webm, iPhone → mp4). */
function pickMimeType(): string {
  const options = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export function useVoiceTurn(onTurn: (clip: Blob | null) => void) {
  const supported =
    typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false); // live: is the user's voice coming in right now?
  const [error, setError] = useState("");

  const onTurnRef = useRef(onTurn);
  onTurnRef.current = onTurn; // always the LATEST callback

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const discardRef = useRef<{ current: boolean }>({ current: false }); // cancel() → throw THIS turn's clip away
  const forceRef = useRef(false); // stop() → send whatever was recorded, even if quiet

  /** Opens the mic once per voice session. */
  async function ensureMic(): Promise<MediaStream> {
    const live = streamRef.current?.getAudioTracks().some((t) => t.readyState === "live");
    if (streamRef.current && live) return streamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    streamRef.current = stream;
    ctxRef.current = ctx;
    analyserRef.current = analyser;
    return stream;
  }

  /** 🎧 Mic fully off (the phone leaves "call mode", headphones go back to music quality). */
  function closeMic() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    analyserRef.current = null;
  }

  /** How loud the mic is right now (0 = silence … ~0.5 = shouting). */
  function volume(buf: Float32Array<ArrayBuffer>): number {
    analyserRef.current?.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  }

  /** Starts listening for ONE turn. */
  async function start() {
    if (!supported || recorderRef.current) return;
    setError("");
    let stream: MediaStream;
    try {
      stream = await ensureMic();
      if (ctxRef.current?.state === "suspended") await ctxRef.current.resume();
    } catch {
      setError("Microphone permission denied.");
      onTurnRef.current(null);
      return;
    }

    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    let heardSpeech = false;
    forceRef.current = false;

    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const discarded = { current: false }; // THIS turn's own flag (a new turn may already have started)
    recorder.onstop = () => {
      clearInterval(tick);
      if (recorderRef.current === recorder) {
        recorderRef.current = null;
        setListening(false);
        setTalking(false);
      }
      // turn over → mic off (unless a NEW turn already opened its own)
      if (!recorderRef.current && streamRef.current === stream) closeMic();
      if (discarded.current) return;
      const send = heardSpeech || forceRef.current;
      onTurnRef.current(send && chunks.length ? new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }) : null);
    };

    recorderRef.current = recorder;
    discardRef.current = discarded;
    recorder.start(250);
    setListening(true);

    // 🔊 the "are you talking?" detector
    const startedAt = Date.now();
    const buf = new Float32Array(analyserRef.current?.fftSize ?? 1024);
    let floor = 0.01; // background noise level, learned while it's quiet
    let loudMs = 0;
    let lastLoudAt = 0;
    const tick = setInterval(() => {
      const now = Date.now();
      const age = now - startedAt;
      if (age < GRACE_MS) return;
      const v = volume(buf);
      const threshold = Math.max(0.02, floor * 3);
      if (v > threshold) {
        loudMs += TICK_MS;
        lastLoudAt = now;
        if (loudMs >= MIN_TALK_MS && !heardSpeech) {
          heardSpeech = true;
          setTalking(true);
        }
      } else {
        floor = floor * 0.95 + v * 0.05; // slowly learn the room's noise
        if (!heardSpeech && now - lastLoudAt > 400) loudMs = 0; // a click, not a word
        if (heardSpeech && now - lastLoudAt > 300) setTalking(false);
      }
      const done =
        (heardSpeech && now - lastLoudAt > SILENCE_MS) || // talked, then quiet → turn over
        (!heardSpeech && age > NO_SPEECH_MS) || // nobody talked
        age > MAX_TURN_MS;
      if (done && recorder.state !== "inactive") recorder.stop();
    }, TICK_MS);
  }

  /** "I'm done" (tapped the orb) → send what was recorded now. */
  function stop() {
    forceRef.current = true;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  /** Stop and throw the recording away (paused, notes toggled…). */
  function cancel() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    discardRef.current.current = true;
    recorderRef.current = null; // free right away → a new turn can start immediately
    setListening(false);
    setTalking(false);
    if (recorder.state === "recording") recorder.stop(); // its onstop clears its own timer
    closeMic();
  }

  /** Voice mode closed → close the mic completely (the phone's mic indicator goes off). */
  function release() {
    cancel();
    closeMic();
  }

  return { supported, listening, talking, error, start, stop, cancel, release };
}
