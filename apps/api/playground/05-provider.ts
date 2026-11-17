import { GeminiChatProvider } from '../src/ai/providers/gemini-chat.provider';
import { AiError } from '../src/ai/providers/chat-provider';

async function main() {
  const provider = new GeminiChatProvider(
    process.env.GEMINI_API_KEY ?? '',
    'gemini-3.5-flash-lite',
  );

  const result = await provider.generate({
    system: "Fix grammar. Return only the corrected text.",
    messages: [{ role: 'user', content: "i has went to market yesterday" }],
  });

  console.log("Corrected text:", result.text);
  console.log("Token usage:", result.tokenUsage);
  console.log("Model used:", result.model);}

main().catch((e) => {
    if (e instanceof AiError) {
        console.error(`AI Error [${e.kind}]: ${e.message}`);
    } else {
        console.error("Unexpected error:", e);
    }
});





// import { GeminiChatProvider } from '../src/ai/providers/gemini-chat.provider';
// import { AiError } from '../src/ai/providers/chat-provider';

// async function main() {
//   const provider = new GeminiChatProvider(
//     process.env.GEMINI_API_KEY ?? '',
//     'gemini-3.5-flash-lite',
//   );

// //   const result = await provider.generate({
// //     system: "Fix grammar. Return only the corrected text.",
// //     messages: [{ role: 'user', content: "i has went to market yesterday" }],
// //   });

// const stream =  provider.stream({
//     system: "elobarate the story in 150 words",
//     messages: [{ role: 'user', content: "Write a 150-word story about a robot learning to cook." }],
//   });

// let chunkCount = 0;
//   for await (const chunk of stream) {
//     if (chunkCount === 2) {
//         console.log("Breaking after 2 chunks for demonstration purposes.");
//         break;
//     }
//     process.stdout.write(chunk);
//     chunkCount++;
//   }
//   console.log(`\nTotal chunks received: ${chunkCount}`);
// }
// main().catch((e) => {
//     if (e instanceof AiError) {
//         console.error(`AI Error [${e.kind}]: ${e.message}`);
//     } else {
//         console.error("Unexpected error:", e);
//     }
// });

