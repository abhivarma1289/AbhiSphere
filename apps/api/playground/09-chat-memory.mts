import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.AI_CHAT_MODEL ?? "gemini-3.5-flash-lite";

// Gemini's message shape: role is "user" or "model" (not "assistant"), text goes in parts.
type Content = { role: "user" | "model"; parts: { text: string }[] };

/** Sends a list of messages, returns the reply text + how many tokens we SENT. */
async function send(contents: Content[]) {
  const res = await ai.models.generateContent({ model: MODEL, contents });
  return {
    text: res.text ?? "",
    inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
  };
}

// ── EXPERIMENT A: no history — two separate calls ───────────────────
console.log("── A: without history ──");
// Call 1: tell it my name. Note the [ ] — send() takes a LIST of messages.
const reply1 = await send([
  { role: "user", parts: [{ text: "My name is Abhi and I love biryani." }] },
]);
console.log("Call 1:", reply1.text);

// Call 2: a brand-new request. It contains ONLY this question — nothing from call 1.
const reply2 = await send([
  { role: "user", parts: [{ text: "What is my name and what food do I like?" }] },
]);
console.log("Call 2:", reply2.text);

// ── EXPERIMENT B: WITH history — the chat-app trick ─────────────────
console.log("\n── B: with history ──");
const history: Content[] = [];

/** One chat turn: add my message → send EVERYTHING → add the reply → return it. */
async function chat(userText: string) {
  // a) my new message goes to the END of the list
  history.push({ role: "user", parts: [{ text: userText }] });

  // b) send the WHOLE list — this is the "memory"
  const { text, inputTokens } = await send(history);

  // c) the AI's reply goes into the list too, so the NEXT turn includes it
  history.push({ role: "model", parts: [{ text }] });

  // d) history.length - 1 = how many messages we just sent (the reply wasn't sent)
  console.log(`\n[sent ${history.length - 1} messages, ${inputTokens} input tokens]\nYou: ${userText}\nAI:  ${text}`);
  return text;
}

// One after another (await!) — turn 2 must see turn 1's reply in the history.
await chat("My name is Abhi and I love biryani.");
await chat("What is my name and what food do I like?");
await chat("Suggest one weekend plan for me in 1 line.");
await chat("What did I tell you in my first message?");

// ── THINK (answer in chat, no code) ─────────────────────────────────
//   1. Look at the "input tokens" numbers in B. What happens to them each turn? Why?
//   2. If a chat has 200 turns, what problem does that cause? (2 problems!)
