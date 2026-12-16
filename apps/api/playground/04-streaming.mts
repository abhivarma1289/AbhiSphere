import { GoogleGenAI ,ApiError} from "@google/genai";


const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const start = Date.now();

const stream = await ai.models.generateContentStream({
    model: "gemini-3.5-flash-lite",
    contents: "Write a 150-word story about a robot learning to cook.",
})


let fullText ="";

let chunkCount = 0;

// TODO 1: a variable to remember when the first chunk arrived

let firstChunkTime = 0;

try{
    for await (const chunk of stream) {
    // TODO 2: if this is the first chunk, record the time
    if (chunkCount === 0) {
        firstChunkTime = Date.now();
    }
  // TODO 3: print the new piece WITHOUT a newline (hint: process.stdout.write(...))
    process.stdout.write(chunk.text ?? "");
    // console.log("Received chunk:", chunk.text);
  // TODO 4: add the piece to fullText, and count the chunk
    fullText += chunk.text ?? "";
    chunkCount++;

}
} catch (error) {
    if (error instanceof ApiError) {
        console.error(`[stream interrupted after ${chunkCount} chunks — with status ${error.status}] and message ${error.message}`);
    } else {
        console.error("Unexpected error:", error);
    }
}


//  TODO 5: after the loop, print:
//   - time to first token (ms)
//   - total time (ms)
//   - number of chunks
//   - fullText.length (characters)

const timeToFirstToken = firstChunkTime - start;
const totalTime = Date.now() - start;

console.log("\nTime to first token (ms):", timeToFirstToken);
console.log("Total time (ms):", totalTime);
console.log("Number of chunks:", chunkCount);
console.log("Full text length (characters):", fullText.length);
