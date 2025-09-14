// Using the older qdrant-js client which has a more stable API
const { QdrantClient } = require('@qdrant/qdrant-js');

// Initialize Qdrant client
const client = new QdrantClient({
    url: process.env.QDRANT_URL || 'http://localhost:6333',
    preferGrpc: false,  // Force using HTTP instead of gRPC
    timeout: 60,        // Increase timeout to 60 seconds
    maxRetries: 3       // Add retry logic
});

// Collection name
const COLLECTION = 'news_chunks';


async function ensureCollection(vectorSize = 384) {
    try {
        await client.getCollection(COLLECTION);
        console.log(`✅ Collection '${COLLECTION}' exists`);
        return true;
    } catch (error) {
        if (error.message.includes('Not found')) {
            console.log(`🔄 Creating collection '${COLLECTION}'...`);
            try {
                await client.createCollection({
                    collectionName: COLLECTION,
                    vectors: { 
                        size: vectorSize, 
                        distance: 'Cosine' 
                    },
                    optimizers_config: {
                        default_segment_number: 2,
                        indexing_threshold: 100
                    },
                    hnsw_config: {
                        payload_m: 16,
                        m: 0,
                        ef_construct: 100
                    }
                });
                console.log(`✅ Created collection '${COLLECTION}' with vector size ${vectorSize}`);
                return true;
            } catch (createError) {
                console.error(`❌ Failed to create collection '${COLLECTION}':`, createError.message);
                throw createError;
            }
        }
        console.error(`❌ Failed to check collection '${COLLECTION}':`, error.message);
        throw error;
    }
}

async function upsertPoints(points) {
    if (!points || points.length === 0) {
        console.warn('No points provided for upsert');
        return { success: false, count: 0 };
    }

    try {
        console.log(`Upserting ${points.length} points to collection '${COLLECTION}'`);
        
        // Process points in smaller batches
        const BATCH_SIZE = 20;
        let successCount = 0;
        
        for (let i = 0; i < points.length; i += BATCH_SIZE) {
            const batch = points.slice(i, i + BATCH_SIZE);
            console.log(`  Processing batch ${Math.floor(i/BATCH_SIZE) + 1}/${Math.ceil(points.length/BATCH_SIZE)}`);
            
            // Process each point in the batch
            const operations = batch.map(point => {
                // Ensure vector is a plain array
                const vector = Array.isArray(point.vector) ? point.vector : Array.from(point.vector);
                
                // Prepare the point data
                return {
                    id: point.id,
                    vector,
                    payload: point.payload || {}
                };
            });
            
            // Use batch upsert
            await client.upsert(COLLECTION, {
                wait: true,
                batch: {
                    ids: operations.map(op => op.id),
                    vectors: operations.map(op => op.vector),
                    payloads: operations.map(op => op.payload)
                }
            });
            
            successCount += batch.length;
            console.log(`  ✅ Processed ${successCount}/${points.length} points`);
        }
        
        console.log(`✅ Successfully upserted ${successCount} points`);
        return { success: true, count: successCount };
        
    } catch (error) {
        console.error('❌ Failed to upsert points:', error.message);
        if (error.response) {
            console.error('Error details:', JSON.stringify(error.response.data, null, 2));
        } else if (error.request) {
            console.error('No response received:', error.request);
        } else {
            console.error('Error details:', error);
        }
        throw error;
    }
}

async function searchVector(vector, topK = 5) {
    console.log("🔍 Starting vector search...");
    console.log("Vector length:", vector?.length || 0);
    
    try {
        // Verify vector is valid
        if (!Array.isArray(vector) || vector.length === 0) {
            throw new Error('Invalid vector format: Expected non-empty array');
        }
        
        // Convert vector to array of numbers if it's a TypedArray
        const searchVector = Array.isArray(vector) ? vector : Array.from(vector);
        
        console.log("Search parameters:", {
            collection: COLLECTION,
            vectorLength: searchVector.length,
            topK
        });
        
        const startTime = Date.now();
        
        try {
            // First check if collection exists
            await client.getCollection(COLLECTION);
            
            // Perform the search
            const searchResults = await client.search(COLLECTION, {
                vector: searchVector,
                limit: topK,
                with_payload: true,
                with_vector: false,
                params: {
                    hnsw_ef: 128,
                    exact: false
                }
            });

            const searchTime = Date.now() - startTime;
            console.log(`✅ Search completed in ${searchTime}ms`);
            console.log(`Found ${searchResults?.length || 0} results`);
            
            if (searchResults?.length > 0) {
                console.log("First result score:", searchResults[0].score);
                if (searchResults[0].payload) {
                    console.log("First result payload keys:", Object.keys(searchResults[0].payload));
                }
            }
            
            return searchResults || [];
            
        } catch (searchError) {
            if (searchError.message.includes('not found')) {
                console.warn(`⚠️  Collection '${COLLECTION}' does not exist`);
                return [];
            }
            throw searchError;
        }
        
    } catch (error) {
        console.error("❌ Search failed:", {
            error: error.message,
            vectorLength: vector?.length,
            vectorType: Array.isArray(vector) ? 'array' : typeof vector
        });
        return [];
    }
}


async function listSamplePoints(limit = 3) {
    try {
        const response = await client.scroll(COLLECTION, {
            limit,
            with_payload: true,
            with_vector: false
        });
        
        console.log(`\nSample points from '${COLLECTION}':`);
        
        // The response has a points array and an optional offset
        const points = response.points || [];
        
        if (points.length === 0) {
            console.log("No points found in the collection");
        } else {
            points.forEach((point, i) => {
                console.log(`\nPoint ${i + 1}:`);
                console.log("ID:", point.id);
                console.log("Payload:", JSON.stringify(point.payload, null, 2));
                console.log("-".repeat(50));
            });
        }
        return points;
    } catch (error) {
        console.error("Error listing points:", error);
        throw error;
    }
}

module.exports = { ensureCollection, upsertPoints, searchVector, listSamplePoints, COLLECTION };