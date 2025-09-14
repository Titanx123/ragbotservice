require('dotenv').config();

// Using the REST client for Qdrant Cloud
const { QdrantClient } = require('@qdrant/js-client-rest');

// Initialize Qdrant client
const client = new QdrantClient({
    url: process.env.QDRANT_URL,
    apiKey: process.env.QDRANT_API_KEY,
    timeout: 300000  // 5 minutes in milliseconds
});
console.log(">>>", process.env.QDRANT_URL);
console.log(">>>", process.env.QDRANT_API_KEY);
// Add this test function
async function testConnection() {
    try {
        console.log('Testing Qdrant connection to:', process.env.QDRANT_URL);
        console.log('Using API Key:', process.env.QDRANT_API_KEY ? 'Yes' : 'No');
        
        // Test basic HTTP connection first
        try {
            const health = await fetch(`${process.env.QDRANT_URL}/healthz`).then(r => r.json());
            console.log('Health check:', health);
        } catch (e) {
            console.error('Basic HTTP connection failed:', e.message);
        }

        const collections = await client.getCollections();
        console.log('✅ Connection successful! Collections:', collections.collections);
        return true;
    } catch (error) {
        console.error('❌ Connection failed:', error.message);
        if (error.response) {
            console.error('Response status:', error.response.status);
            console.error('Response data:', error.response.data);
        }
        if (error.request) {
            console.error('Request details:', error.request);
        }
        return false;
    }
}

// Collection name
const COLLECTION = 'news_chunks';


async function ensureCollection(vectorSize = 384) {
    try {
        console.log('🔍 Checking if collection exists...');
        
        // First, list all collections to see if ours exists
        const collections = await client.getCollections();
        console.log('Available collections:', collections);
        
        const collectionExists = collections.collections.some(c => c.name === COLLECTION);
        
        if (collectionExists) {
            console.log(`✅ Collection '${COLLECTION}' exists`);
            return true;
        }
        
        console.log(`🔄 Collection '${COLLECTION}' not found, creating...`);
        
        // Create collection with a simpler configuration first
        const createParams = {
            vectors: { 
                size: vectorSize, 
                distance: 'Cosine' 
            }
        };
        
        console.log('Create params:', JSON.stringify(createParams, null, 2));
        
        const response = await client.createCollection(COLLECTION, createParams);
        console.log('Create collection response:', response);
        
        // If we get here, assume success
        console.log(`✅ Successfully created collection '${COLLECTION}'`);
        return true;
        
    } catch (error) {
        console.error('❌ Error in ensureCollection:', error);
        
        // If the error is that the collection already exists, that's fine
        if (error.message.includes('already exists') || 
            (error.response && error.response.data && 
             error.response.data.status && 
             error.response.data.status.error.includes('already exists'))) {
            console.log(`✅ Collection '${COLLECTION}' exists`);
            return true;
        }
        
        console.error('❌ Failed to ensure collection exists:', error.message);
        if (error.response) {
            console.error('Response data:', error.response.data);
        }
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
                limit: topK*3,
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
            // Filter duplicates by combining title and content
        const uniqueHits = [];
        const seenItems = new Set();

        for (const hit of searchResults) {
            const key = `${hit.payload.title || ''}||${hit.payload.text || ''}`;
            if (!seenItems.has(key)) {
                seenItems.add(key);
                uniqueHits.push(hit);
                
                if (uniqueHits.length >= topK) {
                    break;
                }
            }
        }

        console.log(`✅ Search complete in ${Date.now() - startTime}ms. Found ${uniqueHits.length} unique results.`);
        return uniqueHits;
            // if (searchResults?.length > 0) {
            //     console.log("First result score:", searchResults[0].score);
            //     if (searchResults[0].payload) {
            //         console.log("First result payload keys:", Object.keys(searchResults[0].payload));
            //     }
            // }
            
            // return searchResults || [];
            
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

module.exports = { ensureCollection, upsertPoints, searchVector, listSamplePoints, COLLECTION ,testConnection};