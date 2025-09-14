require('dotenv').config();
const Parser = require('rss-parser');
const parser = new Parser();
const crypto = require('crypto');
const { getEmbedding } = require('./lib/embeddings');
const { ensureCollection, upsertPoints } = require('./lib/qdrantClient');


const RSS_FEEDS = [
    // curated list; extend to reach ~50 articles
    "http://feeds.bbci.co.uk/news/rss.xml",
    "https://rss.cnn.com/rss/edition.rss",
    "https://www.theguardian.com/world/rss",
    "https://feeds.npr.org/1001/rss.xml",
    "https://www.aljazeera.com/xml/rss/all.xml",
    "https://www.reutersagency.com/feed/?best-topics=world&post_type=best",
    "https://www.politico.com/rss/politics08.xml",
    "https://www.theverge.com/rss/index.xml",
    "https://feeds.arstechnica.com/arstechnica/index",
    "https://www.ft.com/?format=rss"
    // Add more feeds until you reach ~50 articles total
];
  

function clean(text) {
    if (!text) return '';
    return text.replace(/\s+/g, ' ').replace(/<[^>]*>/g, '').trim();
}

function chunkText(text, sizeWords = 200, overlap = 40) {
    const words = text.split(/\s+/);
    const out = [];
    let i = 0;
    while (i < words.length) {
        out.push(words.slice(i, i + sizeWords).join(' '));
        i += (sizeWords - overlap);
    }

    return out;
}

function idFor(url, idx) {
    // Generate a UUID v4 (random)
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}


async function fetchArticles() {
    const arts = [];
    console.log(`\n🔍 Fetching articles from ${RSS_FEEDS.length} RSS feeds...`);
    
    for (const feed of RSS_FEEDS) {
        try {
            console.log(`\n📡 Fetching: ${feed}`);
            const res = await parser.parseURL(feed);
            console.log(`✅ Successfully fetched ${res.items?.length || 0} items`);
            
            if (!res.items || res.items.length === 0) {
                console.warn(`⚠️  No items found in feed: ${feed}`);
                continue;
            }
            
            let validArticles = 0;
            for (const item of res.items) {
                try {
                    const title = item.title?.trim() || 'Untitled';
                    const content = item.contentSnippet || item.content || item.summary || item.description || '';
                    const url = item.link || '';
                    const text = clean(`${title}\n\n${content}`);
                    
                    if (text.length > 50) {
                        arts.push({ 
                            title, 
                            url, 
                            text,
                            pubDate: item.pubDate || new Date().toISOString(),
                            source: new URL(feed).hostname
                        });
                        validArticles++;
                    }
                } catch (itemError) {
                    console.error(`Error processing item in ${feed}:`, itemError.message);
                }
            }
            console.log(`   Added ${validArticles} valid articles`);
            
        } catch (e) {
            console.error(`❌ Failed to fetch ${feed}:`, e.message);
            // Continue with next feed even if one fails
        }
    }

    console.log(`\n📊 Total articles fetched: ${arts.length}`);
    return arts;
}


async function main() {
    console.log('\n🚀 Starting RSS feed ingestion process...');
    
    // Fetch articles from all RSS feeds
    console.log('\n📡 Fetching articles...');
    const articles = await fetchArticles();
    
    if (articles.length === 0) {
        console.error('❌ No articles were fetched. Please check your internet connection and RSS feed URLs.');
        process.exit(1);
    }
    
    console.log(`\n🔧 Processing ${articles.length} articles...`);
    const points = [];
    let processedChunks = 0;
    let failedChunks = 0;
    
    // Process each article
    for (let artIndex = 0; artIndex < articles.length; artIndex++) {
        const art = articles[artIndex];
        console.log(`\n📰 [${artIndex + 1}/${articles.length}] Processing: ${art.title.substring(0, 60)}...`);
        
        try {
            // Split article into chunks
            const chunks = chunkText(art.text, 250, 50);
            console.log(`   Found ${chunks.length} chunks`);
            
            // Process each chunk
            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];
                const chunkId = `${artIndex + 1}.${i + 1}`;
                
                try {
                    console.log(`   🏷️  Chunk ${chunkId}: Generating embedding...`);
                    const startTime = Date.now();
                    
                    // Get embedding for the chunk
                    const embedding = await getEmbedding(chunk);
                    
                    // Create a unique ID for this chunk
                    const id = idFor(art.url || chunk.slice(0, 40), i);
                    
                    // Add to points array
                    points.push({
                        id,
                        vector: embedding,
                        payload: {
                            text: chunk,
                            title: art.title,
                            url: art.url,
                            chunk_index: i,
                            source: art.source || new URL(art.url).hostname,
                            pub_date: art.pubDate || new Date().toISOString()
                        }
                    });
                    
                    processedChunks++;
                    console.log(`   ✅ Chunk ${chunkId} processed in ${Date.now() - startTime}ms`);
                    
                } catch (chunkError) {
                    failedChunks++;
                    console.error(`   ❌ Error in chunk ${chunkId}:`, chunkError.message);
                    // Continue with next chunk even if one fails
                }
            }
            
        } catch (articleError) {
            console.error(`❌ Error processing article: ${art.title}`, articleError.message);
            // Continue with next article even if one fails
        }
    }
    
    console.log(`\n📊 Processing complete!`);
    console.log(`   - Total chunks processed: ${processedChunks}`);
    console.log(`   - Failed chunks: ${failedChunks}`);
    
    if (points.length === 0) {
        console.error('❌ No valid points were generated. Check for errors in the processing steps.');
        process.exit(1);
    }

    console.log(`\n✅ Successfully processed ${points.length} chunks from ${articles.length} articles`);
    console.log(`Vector dimension: ${points[0].vector.length}`);
    
    try {
        // Ensure collection exists with the correct vector size
        console.log('\n🔍 Ensuring collection exists...');
        if (!points || points.length === 0) {
            throw new Error('No points available to determine vector size');
        }
        const vectorSize = points[0].vector.length;
        console.log(`Vector size determined: ${vectorSize}`);
        
        await ensureCollection(vectorSize);
        console.log(`✅ Collection 'news_chunks' is ready (vector size: ${vectorSize})`);

        // Configure batch processing
        const BATCH_SIZE = 100;
        let successfulUpserts = 0;
        let failedBatches = 0;
        
        console.log(`\n🚀 Starting batch upsert of ${points.length} points...`);
        
        // Process points in batches
        for (let i = 0; i < points.length; i += BATCH_SIZE) {
            const batch = points.slice(i, i + BATCH_SIZE);
            const batchNum = Math.floor(i/BATCH_SIZE) + 1;
            const totalBatches = Math.ceil(points.length/BATCH_SIZE);
            const startIdx = i;
            const endIdx = Math.min(i + BATCH_SIZE, points.length) - 1;
            
            console.log(`\n📦 Processing batch ${batchNum}/${totalBatches} (points ${startIdx}-${endIdx})`);
            
            try {
                console.log(`   ⏳ Upserting ${batch.length} points...`);
                const startTime = Date.now();
                
                // Upsert the batch
                await upsertPoints(batch);
                
                const batchTime = Date.now() - startTime;
                successfulUpserts += batch.length;
                
                console.log(`   ✅ Batch ${batchNum} upserted in ${batchTime}ms`);
                console.log(`   📊 Progress: ${Math.min(endIdx + 1, points.length)}/${points.length} points (${Math.round(((endIdx + 1) / points.length) * 100)}%)`);
                
                // Add a small delay between batches to avoid overwhelming the server
                if (i + BATCH_SIZE < points.length) {
                    await new Promise(resolve => setTimeout(resolve, 500));
                }
                
            } catch (batchError) {
                failedBatches++;
                console.error(`   ❌ Error in batch ${batchNum}:`, batchError.message);
                console.error('   Error details:', {
                    name: batchError.name,
                    code: batchError.code,
                    stack: batchError.stack
                });
                console.log('   ⚠️  Continuing with next batch...');
                
                // Add a longer delay after a failure
                await new Promise(resolve => setTimeout(resolve, 2000));
                
                // If we have too many consecutive failures, abort
                if (failedBatches >= 3) {
                    console.error('   ❌ Too many batch upsert failures. Aborting.');
                    throw new Error(`Failed to upsert batch ${batchNum} after 3 attempts: ${batchError.message}`);
                }
            }
        }
        
        // Final summary
        console.log('\n🎉 Ingestion completed!');
        console.log('='.repeat(50));
        console.log('📊 Ingestion Summary');
        console.log('='.repeat(50));
        console.log(`   • Total articles processed: ${articles.length}`);
        console.log(`   • Total chunks generated: ${points.length}`);
        console.log(`   • Successfully upserted: ${successfulUpserts} points`);
        console.log(`   • Failed batches: ${failedBatches}`);
        console.log('='.repeat(50));
        
        if (successfulUpserts === 0) {
            throw new Error('No points were successfully upserted. Check for errors above.');
        }
        
    } catch (error) {
        console.error('\n❌ Fatal error during ingestion:', error.message);
        console.error('Stack:', error.stack);
        process.exit(1);
    }
}


main().catch(e => { console.error(e); process.exit(1); });