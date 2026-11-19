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
 const response = await ai.models.embedContent({
  model: MODEL,
  contents: notes.map((t) => ({ parts: [{ text: t }] })),
});

console.log("Number of embeddings:", response.embeddings?.length ?? 0 );
console.log("Length of first embedding:", response.embeddings?.[0]?.values?.length ?? 0);

// TODO 2: embed the question (same model!)
const questionResponse = await ai.models.embedContent({
  model: MODEL,
  contents: [{ parts: [{ text: question }] }],
});

const questionEmbedding = questionResponse.embeddings?.[0]?.values ?? [];
console.log("Length of question embedding:", questionEmbedding.length);

// TODO 3: write cosine similarity yourself
//   function cosine(a: number[], b: number[]): number
//     dot   = Σ a[i] * b[i]
//     normA = √(Σ a[i]²)
//     normB = √(Σ b[i]²)
//     return dot / (normA * normB)
function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

// TODO 4: score every note against the question, sort high → low, print:
//   0.812  Buy milk, eggs and bread on the way home
//   0.401  ...
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const scores = notes.map((note, index) => ({
  note,
  score: cosine(response.embeddings[index].values, questionEmbedding),
}));

scores.sort((a, b) => b.score - a.score);

console.log("Scores (high → low):");
scores.forEach(({ note, score }) => {
  console.log(score.toFixed(3), note);
});

// TODO 5 (experiment): change `question` and re-run. Try:
//   - "when is my doctor visit?"     (no word overlap with "Dentist"!)
//   - "vehicle maintenance"
//   - "festival travel plans"
//   Does the right note win each time?
 const newQuestions = [
  "when is my doctor visit?",
  "vehicle maintenance",
  "festival travel plans",
  "what is my wifi password?"
 ];

for (const newQuestion of newQuestions) {
  const newQuestionResponse = await ai.models.embedContent({
    model: MODEL,
    contents: [{ parts: [{ text: newQuestion }] }],
  });

  const newQuestionEmbedding = newQuestionResponse.embeddings[0].values ?? [];

  const newScores = notes.map((note, index) => ({
    note,
    score: cosine(response.embeddings[index].values, newQuestionEmbedding),
  }));

  newScores.sort((a, b) => b.score - a.score);

  console.log(`\nScores for question: "${newQuestion}" (high → low):`);
  newScores.forEach(({ note, score }) => {
    console.log(score.toFixed(3), note);
  });
}

