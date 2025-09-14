const { hfGenerate } = require('./hfClient');
const LLM_MODEL = process.env.LLM_MODEL || 'google/flan-t5-small';


// async function generateAIAnswer(query, contextChunks = []) {
//     console.log("Generating AI answer for:", query);
    
//     try {
//         // Build context if available
//         let contextText = '';
//         if (contextChunks.length > 0) {
//             contextText = contextChunks.map(chunk => 
//                 `${chunk.metadata?.title || 'Article'}: ${chunk.text}`
//             ).join('\n\n');
//         }
        
//         // Create a proper prompt for AI
//         const prompt = contextText 
//             ? `Context: ${contextText}\n\nUser Question: ${query}\n\nBased on the context above, provide a helpful answer:`
//             : `User Question: ${query}\n\nProvide a helpful, informative answer about this topic:`;
        
//         console.log("Sending to HuggingFace text generation...");
        
//         // Call HuggingFace TEXT GENERATION API (not embeddings!)
//         const response = await axios.post(
//             'https://api-inference.huggingface.co/models/microsoft/DialoGPT-medium',
//             {
//                 inputs: prompt,
//                 parameters: {
//                     max_new_tokens: 150,
//                     temperature: 0.7,
//                     do_sample: true,
//                     return_full_text: false
//                 }
//             },
//             {
//                 headers: {
//                     'Authorization': `Bearer ${process.env.HUGGING_FACE_TOKEN}`,
//                     'Content-Type': 'application/json'
//                 },
//                 timeout: 30000
//             }
//         );
        
//         console.log("HuggingFace response received:", response.data);
        
//         // Extract the generated text
//         if (response.data && response.data[0] && response.data[0].generated_text) {
//             return response.data[0].generated_text.trim();
//         }
        
//         // Fallback if response format is different
//         return "I apologize, but I'm having trouble generating a response right now. Please try again.";
        
//     } catch (error) {
//         console.error("HuggingFace AI generation error:", error.response?.data || error.message);
        
//         // Try a different model as fallback
//         try {
//             console.log("Trying alternative model...");
//             const fallbackResponse = await axios.post(
//                 'https://api-inference.huggingface.co/models/google/flan-t5-large',
//                 {
//                     inputs: `Answer this question: ${query}`,
//                     parameters: {
//                         max_new_tokens: 100,
//                         temperature: 0.6
//                     }
//                 },
//                 {
//                     headers: {
//                         'Authorization': `Bearer ${process.env.HUGGING_FACE_TOKEN}`,
//                         'Content-Type': 'application/json'
//                     },
//                     timeout: 30000
//                 }
//             );
            
//             console.log("Fallback response:", fallbackResponse.data);
            
//             if (fallbackResponse.data && fallbackResponse.data[0] && fallbackResponse.data[0].generated_text) {
//                 return fallbackResponse.data[0].generated_text.trim();
//             }
            
//         } catch (fallbackError) {
//             console.error("Fallback also failed:", fallbackError.message);
//         }
        
//         // Final fallback
//         return `I understand you're asking about "${query}". While I'm having some technical difficulties right now, this seems like an interesting topic. For the most current information, I'd recommend checking relevant news sources or official websites related to your question.`;
//     }
// }

// // Replace your existing generateAnswer function with this:
// async function generateAnswer({ query, contextChunks }) {
//     console.log("=== Starting Answer Generation ===");
//     console.log("Query:", query);
//     console.log("Context chunks:", contextChunks?.length || 0);
    
//     // Use the AI generation function instead of manual responses
//     const aiAnswer = await generateAIAnswer(query, contextChunks);
    
//     console.log("Generated answer:", aiAnswer);
//     return aiAnswer;
// }

// const { hfGenerate } = require('./hfClient');
// const LLM_MODEL = process.env.LLM_MODEL || 'google/flan-t5-small';

// async function generateAnswer({ query, contextChunks }) {
//   // Build prompt: provide passages then ask to answer concisely with sources
//   const contextText = contextChunks.map((c, i) => `Passage ${i+1} (source: ${c.metadata.url}):\n${c.text}\n`).join("\n");
//   const prompt = `You are a helpful news assistant. Use the context passages to answer the user's question. Cite the sources in parentheses.\n\nContext:\n${contextText}\n\nQuestion: ${query}\nAnswer concisely:`;
//   // Generate (HF LLMs might truncate long contexts; this is fine for prototype)
//   const answer = await hfGenerate(LLM_MODEL, prompt, 256);
//   return answer;
// }

// module.exports = { generateAnswer, LLM_MODEL };


async function generateAnswer({ query, contextChunks }) {
    const chunks = contextChunks || [];
    console.log("Generating answer for:", query);
    console.log("Context chunks available:", chunks.length);
    
    if (chunks.length === 0) {
        console.log("No context available, generating topic-specific response");
        
        // Make responses dynamic based on the question
        const lowerQuery = query.toLowerCase();
        
        if (lowerQuery.includes('ai') || lowerQuery.includes('artificial intelligence') || lowerQuery.includes('machine learning')) {
            return `You're asking about AI developments! Here's what I can tell you: AI is rapidly evolving with major breakthroughs in large language models, computer vision, and robotics. Key areas include ChatGPT and GPT models, AI safety research, autonomous vehicles, and AI integration in healthcare. For the latest AI news, check OpenAI's blog, Google AI, or AI research publications.`;
        }
        
        if (lowerQuery.includes('technology') || lowerQuery.includes('tech news')) {
            return `You're interested in technology news! The tech world is always buzzing with innovations in areas like smartphones, electric vehicles, cloud computing, cybersecurity, and software development. Major companies like Apple, Google, Microsoft, and Tesla regularly announce new products and services. For current tech news, I recommend TechCrunch, The Verge, Wired, or Ars Technica.`;
        }
        
        if (lowerQuery.includes('startup') || lowerQuery.includes('business')) {
            return `You're asking about startup and business news! The startup ecosystem includes venture capital funding, new company launches, IPOs, and entrepreneurship trends. Key areas to watch include fintech, healthtech, edtech, and climate tech startups. Check out TechCrunch, Pitchbook, or CB Insights for startup news and funding information.`;
        }
        
        if (lowerQuery.includes('crypto') || lowerQuery.includes('blockchain') || lowerQuery.includes('bitcoin')) {
            return `You're interested in cryptocurrency and blockchain! This space includes Bitcoin, Ethereum, DeFi (decentralized finance), NFTs, and blockchain technology applications. The crypto market is highly volatile with regulatory developments, new protocols, and adoption by traditional finance. For crypto news, check CoinDesk, CoinTelegraph, or The Block.`;
        }
        
        if (lowerQuery.includes('programming') || lowerQuery.includes('coding') || lowerQuery.includes('software development')) {
            return `You're asking about programming and software development! Current trends include cloud-native development, AI-assisted coding, microservices, containerization with Docker/Kubernetes, and new programming languages and frameworks. Popular areas include web development, mobile apps, and DevOps practices. Check GitHub trends, Stack Overflow, or dev.to for programming news.`;
        }
        
        if (lowerQuery.includes('mobile') || lowerQuery.includes('smartphone') || lowerQuery.includes('ios') || lowerQuery.includes('android')) {
            return `You're interested in mobile technology! This includes new smartphone releases, iOS and Android updates, mobile app development, 5G technology, and mobile gaming. Major players include Apple with iPhone, Google with Android, and Samsung. For mobile news, check 9to5Mac, Android Authority, or GSMArena.`;
        }
        
        if (lowerQuery.includes('game') || lowerQuery.includes('gaming')) {
            return `You're asking about gaming news! The gaming industry includes console releases, PC gaming, mobile games, VR/AR gaming, esports, and game development. Major platforms include PlayStation, Xbox, Nintendo Switch, and Steam. Current trends include cloud gaming, AI in games, and indie game development. Check IGN, GameSpot, or Polygon for gaming news.`;
        }
        
        if (lowerQuery.includes('cloud') || lowerQuery.includes('aws') || lowerQuery.includes('azure')) {
            return `You're interested in cloud computing! This includes AWS, Microsoft Azure, Google Cloud Platform, serverless computing, containers, and cloud security. Cloud technology enables scalable applications, remote work infrastructure, and AI/ML services. Major trends include multi-cloud strategies and edge computing. Check cloud provider blogs or InfoWorld for cloud news.`;
        }
        
        // Default response for other topics
        return `Thanks for your question about "${query}"! While I don't have access to real-time information, I'd be happy to help. Your question seems to be about technology or current events. For the most up-to-date information, I recommend checking reputable news sources, official websites, or industry publications related to your specific topic of interest.`;
    }
    
    try {
        // If we have context chunks, use them
        const context = chunks.map(chunk => {
            return `Title: ${chunk.metadata?.title || 'Unknown'}\nContent: ${chunk.text}`;
        }).join('\n\n---\n\n');
        
        return `Based on available information:\n\n${context.substring(0, 1000)}${context.length > 1000 ? '...' : ''}`;
        
    } catch (error) {
        console.error("Error in generateAnswer:", error);
        return "I apologize, but I encountered an error while processing your request. Please try again.";
    }
}

module.exports = { generateAnswer, LLM_MODEL };