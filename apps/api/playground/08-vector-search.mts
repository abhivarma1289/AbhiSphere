import mongoose from "mongoose";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = "gemini-embedding-2";
const DIMENSIONS = 3072; // must match the model's output length
const INDEX_NAME = "notes_vector_index";

// Two users — to prove the userId filter keeps notes private
const notes = [
  { userId: "abhi", text: "Buy milk, eggs and bread on the way home" },
  { userId: "abhi", text: "Dentist appointment on Friday at 5pm" },
  { userId: "abhi", text: "Car needs an oil change and new tyres" },
  { userId: "abhi", text: "Pay the electricity bill before the 10th" },
  { userId: "abhi", text: "Book flight tickets to Hyderabad for Diwali" },
  { userId: "ravi", text: "Buy vegetables and rice for the week" }, // ← someone else's grocery note!
  { userId: "ravi", text: "Renew my passport next month" },
];

/** Embeds many texts in ONE call (one content object per text — remember the trap). */
async function embed(texts: string[]): Promise<number[][]> {
  const res = await ai.models.embedContent({
    model: MODEL,
    contents: texts.map((t) => ({ parts: [{ text: t }] })),
  });
  return (res.embeddings ?? []).map((e) => e.values ?? []);
}

await mongoose.connect(process.env.MONGO_URI ?? "");
const col = mongoose.connection.db!.collection("playground_notes");

// ── TODO 1: start clean ─────────────────────────────────────────────
//   delete all documents in `col` (hint: deleteMany with an empty filter {})
const deleteResult = await col.deleteMany({});
console.log(`Deleted ${deleteResult.deletedCount} documents from the collection.`);

// ── TODO 2: embed all notes ONCE and store them ─────────────────────
//   const vectors = await embed(notes.map((n) => n.text));
//   insert one document per note:  { userId, text, embedding: vectors[i] }
//   (hint: col.insertMany(notes.map((n, i) => ({ ... }))))

const vectors = await embed(notes.map((n) => n.text));
const documentsToInsert = notes.map((n, i)=>({
  userId: n.userId,
  text: n.text,
  embedding: vectors[i],
}))
await col.insertMany(documentsToInsert);
console.log(`Inserted ${documentsToInsert.length} documents into the collection.`);
const count = await col.countDocuments();
console.log(`Total documents in the collection: ${count}`);
const sampleDocs = await col.find().limit(5).toArray();
console.log("Sample documents:", sampleDocs);

// ── TODO 3: create the vector index (only if it doesn't exist yet) ──
//   Check: const existing = await col.listSearchIndexes(INDEX_NAME).toArray();
//   If existing.length === 0 → create it:
//     await col.createSearchIndex({
//       name: INDEX_NAME,
//       type: "vectorSearch",
//       definition: {
//         fields: [
//           { type: "vector", path: ..., numDimensions: ..., similarity: ... },
//           { type: "filter", path: ... },     ← lets us filter by user
//         ],
//       },
//     });
//   Then wait until it's ready (the index is built in the background):
const existing = await col.listSearchIndexes(INDEX_NAME).toArray();
if (existing.length === 0) {
  await col.createSearchIndex({
    name: INDEX_NAME,
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding", numDimensions: DIMENSIONS, similarity: "cosine" },
        { type: "filter", path: "userId" }, // lets us filter by user
      ],
    },
  });
  console.log(`Created vector index "${INDEX_NAME}".`);
} else {
  console.log(`Vector index "${INDEX_NAME}" already exists.`);
}
await waitForIndex();

// ── TODO 4: search as "abhi" ────────────────────────────────────────
//   const [questionVector] = await embed(["what groceries do I need?"]);
//   const results = await col.aggregate([
//     {
//       $vectorSearch: {
//         index: INDEX_NAME,
//         path: "embedding",
//         queryVector: questionVector,
//         numCandidates: 50,   ← how many to look at (the "library sections" idea)
//         limit: 3,            ← top-K
//         filter: { userId: "abhi" },
//       },
//     },
//     { $project: { _id: 0, text: 1, userId: 1, score: { $meta: "vectorSearchScore" } } },
//   ]).toArray();
//   print each: score (toFixed(3)), userId, text
const [questionVector] = await embed(["what groceries do I need?"]);
const results = await col.aggregate([
  {
    $vectorSearch: {
      index: INDEX_NAME,
      path: "embedding",
      queryVector: questionVector,
      numCandidates: 50,
      limit: 3,
      filter: { userId: "abhi" },
    },
  },
  { $project: { _id: 0, text: 1, userId: 1, score: { $meta: "vectorSearchScore" } } },
]).toArray();
//   print each: score (toFixed(3)), userId, text
results.forEach((doc) => {
  console.log(`Score: ${doc.score.toFixed(3)}, User ID: ${doc.userId}, Text: ${doc.text}`);
});

// ── TODO 5 (experiments) ────────────────────────────────────────────
//   a) REMOVE the filter line and run again. Whose notes show up now? Why is that dangerous?
//   b) Compare the scores with your 07 results (0.773 for milk). Are they the same? (guess first!)

console.log("Experiment: Remove the filter and run again to see whose notes show up.");
const resultsWithoutFilter = await col.aggregate([
  {
    $vectorSearch: {
      index: INDEX_NAME,
      path: "embedding",
      queryVector: questionVector,
      numCandidates: 50,
      limit: 3,
      // filter: { userId: "abhi" },
    },
  },
  { $project: { _id: 0, text: 1, userId: 1, score: { $meta: "vectorSearchScore" } } },
]).toArray();
//   print each: score (toFixed(3)), userId, text
resultsWithoutFilter.forEach((doc) => {
  console.log(`Score: ${doc.score.toFixed(3)}, User ID: ${doc.userId}, Text: ${doc.text}`);
});

await mongoose.disconnect();

// ---------- helper (given) ----------
async function waitForIndex() {
  for (let i = 0; i < 60; i++) {
    const [idx] = await col.listSearchIndexes(INDEX_NAME).toArray();
    if (idx?.status === "READY") return console.log("index ready ✅");
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("index not ready after 60s");
}
