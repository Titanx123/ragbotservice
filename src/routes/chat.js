const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const redis = require('../lib/redisclient');
const { getEmbedding } = require('../lib/embeddings');
const { searchVector } = require('../lib/qdrantClient');
const { generateAnswer } = require('../lib/llmClient');


const SESSION_TTL = parseInt(process.env.SESSION_TTL_SECONDS || '1800');
const TOP_K = parseInt(process.env.TOP_K || '5');


router.post('/start', async (req, res) => { 
    const sessionId = uuidv4();
    await redis.del(`session:${sessionId}`);
    await redis.expire(`session:${sessionId}`, SESSION_TTL);
    res.json({ sessionId });
});


// router.post('/:sessionId/message', async (req, res) => {
//     try {
//         console.log("sessionId",req.params)
//         console.log("Message",req.body)
//         const { sessionId } = req.params;
//         const { message } = req.body;
//         if (!message) return res.status(400).json({ error: 'message required' });

//         const userMsg = { role: 'user', text: message, ts: Date.now() };
//         await redis.rpush(`session:${sessionId}`, JSON.stringify(userMsg));
//         await redis.expire(`session:${sessionId}`,SESSSION_TTL);

//         const emb = await getEmbedding(message);
//         const hits = await searchVector(emb, TOP_K);

//         const contextChunks = hits.map(h => ({
//             text: h.payload.text,
//             metadata: { title: h.payload.title, url: h.payload.url, chunk_index: h.payload.chunk_index },
//             score:h.score
//         }));

//         const answer = await generateAnswer({ query: message, contextChunks });

//         const botMsg = { role: 'assistant', text: answer, ts: Date.now() };
//         await redis.rpush(`session:${sessionId}`, JSON.stringify(botMsg));
//         await redis.expire(`session:${sessionId}`, SESSION_TTL);

//         res.json({ answer, hits: contextChunks });
//     } catch (err) {
//         console.error(err);
//         res.status(500).json({ error: err.toString() });
//     }
// })

router.post('/:sessionId/message', async (req, res) => {
    // Declare contextChunks at the top level
    let contextChunks = [];
    
    try {
        console.log("sessionId", req.params);
        console.log("Message", req.body);
        
        const { sessionId } = req.params;
        const { message } = req.body;
        
        if (!message) {
            return res.status(400).json({ error: 'message required' });
        }

        const userMsg = { role: 'user', text: message, ts: Date.now() };
        await redis.rpush(`session:${sessionId}`, JSON.stringify(userMsg));
        await redis.expire(`session:${sessionId}`, SESSION_TTL);

        // Try to get embeddings and search
        try {
            console.log("Getting embedding...");
            const emb = await getEmbedding(message);
            console.log(">>>>embedding successfull")
            console.log("Embedding successful, length:", emb?.length);
            
            console.log("Searching vector database...");
            const hits = await searchVector(emb, TOP_K);
            console.log("Search successful, hits:", hits?.length);
            
            contextChunks = hits.map(h => ({
                text: h.payload.text,
                metadata: { 
                    title: h.payload.title, 
                    url: h.payload.url, 
                    chunk_index: h.payload.chunk_index 
                },
                score: h.score
            }));
            
        } catch (embeddingError) {
            console.error("Embedding/Search failed:", embeddingError.message);
            console.log("Continuing without context...");
            // contextChunks remains empty array
        }

        console.log("Generating answer with context chunks:", contextChunks.length);
        const answer = await generateAnswer({ query: message, contextChunks });

        const botMsg = { role: 'assistant', text: answer, ts: Date.now() };
        await redis.rpush(`session:${sessionId}`, JSON.stringify(botMsg));
        await redis.expire(`session:${sessionId}`, SESSION_TTL);

        res.json({ answer, hits: contextChunks });
        
    } catch (err) {
        console.error("Route error:", err);
        res.status(500).json({ 
            error: 'Internal server error', 
            details: err.message 
        });
    }
});


router.get('/:sessionId/history', async (req, res) => {
    const { sessionId } = req.params;
    const items = await redis.lrange(`session:${sessionId}`, 0, -1);
    const parsed = items.map(i => JSON.parse(i));
    res.json({ history: parsed });
});

router.post('/:sessionId/reset', async (req, res) => {
    const { sessionId } = req.params;
    await redis.del(`session:${sessionId}`);
    res.json({ ok: true });
});


module.exports = router;