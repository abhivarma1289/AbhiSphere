import {GoogleGenAI,ThinkingLevel,ApiError} from "@google/genai";


const googleGenAI = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});



async function main() {
  try{
  console.time('llm');
    const response= await googleGenAI.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: "i has went to market yesterday and buy vergi and apple",
        config:{
            systemInstruction: "Fix grammar. Return only the corrected text.",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
    });
    console.timeEnd('llm')
    console.log(response.text);
    console.log(response.usageMetadata);
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      console.log("AI quota reached — try again later.");
    } else if (error instanceof ApiError) {
      console.log("AI error:", error.status, error.message);
    } else {
      console.log("Unexpected error:", error);
    }
  }
}

main();