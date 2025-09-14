const { hfEmbed } = require('./hfClient');


const EMB_MODEL = process.env.EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2';


// 2. FIXED: getEmbedding function with proper error handling and validation
async function getEmbedding(text) {
    if (!text || typeof text !== 'string') {
        throw new Error('Text input is required and must be a string');
    }
    console.log(">>texxt",text)
    try {
        const embeddings = await hfEmbed(EMB_MODEL, text);
        console.log("Raw embeddings response:", typeof embeddings, Array.isArray(embeddings));
        
        // FIXED: Handle different response formats properly
        if (Array.isArray(embeddings)) {
            console.log("entering embedding####")
            // If it's a 2D array, return the first embedding
            if (Array.isArray(embeddings[0])) {
                console.log("embedding id 2D########")
                return embeddings[0];
            }
            // If it's a 1D array (direct embedding), return it
            if (typeof embeddings[0] === 'number') {
                console.log("Embedding is 1D######")
                return embeddings;
            }
        }
        
        // FIXED: Handle object response format
        if (embeddings && typeof embeddings === 'object' && embeddings.embedding) {
            console.log("Embedding is an Object####")
            return embeddings.embedding;
        }

        throw new Error(`Unexpected embedding format: ${typeof embeddings}`);
        
    } catch (error) {
        console.error("Error in getEmbedding:", error.message);
        throw new Error(`Failed to generate embedding: ${error.message}`);
    }
}


module.exports = { getEmbedding, EMB_MODEL };