const { pipeline } = require('@xenova/transformers');

// Initialize the embedding pipeline
let embedder = null;

// Preload the model when the module is imported
(async function init() {
    try {
        console.log('Loading sentence-transformers model...');
        embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
        console.log('Model loaded successfully!');
    } catch (error) {
        console.error('Failed to load model:', error);
    }
})();

// async function hfEmbed(models, texts) {
//     const payload = Array.isArray(texts) ? texts : [texts];
//     const url = `${HF_BASE}/${models}`;
//     console.log("Calling URL", url);
//     console.log("Payload", payload);
    
//     const resp = await axios.post(url, {
//         inputs: payload  // Change this line - wrap in object with 'inputs' key
//     }, {
//         headers: { 
//             Authorization: `Bearer ${HF_TOKEN}`,
//             "Content-Type": "application/json" 
//         },
//         params: { wait_for_model: true },
//         timeout: 120000
//     });

//     console.log("response", resp.data);
    
//     if (Array.isArray(resp.data) && resp.data[0] && resp.data[0].embedding) {
//         return resp.data.map(d => d.embedding);
//     }

//     if (resp.data && resp.data.length && typeof resp.data[0] === 'number') {
//         return [resp.data];
//     }

//     return resp.data;
// }
async function hfEmbed(model, texts) {
    const inputs = Array.isArray(texts) ? texts : [texts];
    
    try {
        // Wait for the model to be loaded
        if (!embedder) {
            console.log('Waiting for model to load...');
            let attempts = 0;
            while (!embedder && attempts < 10) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                attempts++;
            }
            if (!embedder) {
                throw new Error('Model failed to load after 10 seconds');
            }
        }
        
        console.log("Generating embeddings locally...");
        const output = await embedder(inputs[0], { pooling: 'mean', normalize: true });
        
        // Extract the embeddings from the output
        let embeddings;
        if (Array.isArray(output)) {
            // Handle array output
            embeddings = output[0]?.data || output[0] || output;
        } else if (output && typeof output === 'object' && output.data) {
            // Handle tensor output
            embeddings = Array.from(output.data);
        } else {
            throw new Error('Unexpected output format from model');
        }
        // console.log(">>>embeddings", embeddings);
        console.log("✅ Embedding successful!");
        return embeddings;
        
    } catch (error) {
        console.error("❌ Local embedding failed:", error.message);
        throw new Error(`Local embedding failed: ${error.message}`);
    }
}







async function hfGenerate(model,prompt,maxTokens = 256) {
    const url = `${HF_BASE}/${model}`;
    const input = typeof prompt === 'string' ? prompt : JSON.stringify(prompt);
    const resp = await axios.post(url, { inputs: input, parameters: { max_new_tokens: maxTokens } }, {
        headers: { Authorization: `Bearer ${HF_TOKEN}` },
        timeout: 120000
    });
    if (Array.isArray(resp.data) && resp.data[0] && resp.data[0].generated_text) {
        return resp.data[0].generated_text;
    }

    if (typeof resp.data === 'string') return resp.data;

    return JSON.stringify(resp.data);
}

module.exports = { hfEmbed, hfGenerate };