import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = "gemini-embedding-2";

// Pretend these are your notes
const notes = [
  "Buy milk, eggs and bread on the way home",
  "Dentist appointment on Friday at 5pm",
  "Car needs an oil change and new tyres",
  "Pay the electricity bill before the 10th",
  "Book flight tickets to Hyderabad for Diwali",
];

const question = "what groceries do I need?";

// TODO 1: embed ALL notes in one call
//   ⚠️ use one content object per note, NOT plain strings:
//     contents: notes.map((t) => ({ parts: [{ text: t }] }))
//   result: response.embeddings[i].values  → number[] for notes[i]
//   print: how many vectors you got, and the length of the first one

// TODO 2: embed the question (same model!)

// TODO 3: write cosine similarity yourself
//   function cosine(a: number[], b: number[]): number
//     dot   = Σ a[i] * b[i]
//     normA = √(Σ a[i]²)
//     normB = √(Σ b[i]²)
//     return dot / (normA * normB)

// TODO 4: score every note against the question, sort high → low, print:
//   0.812  Buy milk, eggs and bread on the way home
//   0.401  ...

// TODO 5 (experiment): change `question` and re-run. Try:
//   - "when is my doctor visit?"     (no word overlap with "Dentist"!)
//   - "vehicle maintenance"
//   - "festival travel plans"
//   Does the right note win each time?
