/**
 * 👑 TEMU VIP EMPIRE — Auto-Reprocessor v2.0 (Dual-Engine)
 * 
 * Role: Automatically finds products with missing or empty descriptions
 *       and uses Alibaba Qwen (Primary) or Gemini AI (Fallback) to generate copy.
 */

require('dotenv').config();
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { Pool } = require('pg');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { cleanProductTitle, isJunkProduct } = require('./utils/productGuard');
const fetch = globalThis.fetch || require('node-fetch');

if (!process.env.DATABASE_URL) {
    console.error("❌ Missing DATABASE_URL");
    process.exit(1);
}

if (!process.env.ALIBABA_API_KEY && !process.env.GEMINI_API_KEY) {
    console.error("❌ Missing BOTH ALIBABA_API_KEY and GEMINI_API_KEY");
    process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'dummy');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const args = process.argv.slice(2);
const EXECUTE = args.includes('--execute');

function isQuotaError(msg) { return msg && (msg.includes('429') || msg.includes('quota')); }

async function discoverAndGetModel() {
    if (!process.env.GEMINI_API_KEY) return { model: null, modelName: 'Alibaba-Only' };
    const models = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];
    for (const name of models) {
        try {
            const model = genAI.getGenerativeModel({ model: name });
            await model.generateContent("Hi");
            return { model, modelName: name };
        } catch (err) {}
    }
    return { model: null, modelName: 'Alibaba-Only' };
}

// 🚀 سحر المحرك المزدوج (Dual-Engine AI)
async function generateProductContent(modelInfo, rawTitle, price) {
    const prompt = `Elite e-commerce copywriter. JSON only. No markdown.
CRITICAL: "seo_title" MUST be catchy and STRICTLY under 80 chars.
Title: "${rawTitle}"
Price: ${price}
Format:
{
  "seo_title": "Catchy title (max 80 chars)",
  "clean_description": "2 short selling paragraphs",
  "bullet_points": ["feature 1", "feature 2"]
}`;

    // 1. المحرك الرئيسي: ALIBABA QWEN
    if (process.env.ALIBABA_API_KEY) {
        try {
            console.log('  🤖 Triggering Alibaba Qwen...');
            const alibabaRes = await fetch('https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.ALIBABA_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: "qwen-plus",
                    messages: [
                        { role: "system", content: "You are an elite e-commerce copywriter. Output strictly raw JSON format without markdown ticks." },
                        { role: "user", content: prompt }
                    ]
                })
            });

            if (alibabaRes.ok) {
                const data = await alibabaRes.json();
                let text = data.choices?.[0]?.message?.content?.trim();
                if (text) {
                    text = text.replace(/^\uFEFF/, '').replace(/```json/gi, '').replace(/```/g, '').trim();
                    return { content: JSON.parse(text), quotaExceeded: false };
                }
            } else {
                console.warn(`  ⚠️ Alibaba API returned ${alibabaRes.status}, falling back to Gemini...`);
            }
        } catch (error) {
            console.warn(`  ⚠️ Alibaba Qwen failed: ${error.message}`);
        }
    }

    // 2. المحرك الاحتياطي: GOOGLE GEMINI
    if (modelInfo.model && process.env.GEMINI_API_KEY) {
        try {
            console.log(`  🔄 Triggering Fallback: Gemini (${modelInfo.modelName})...`);
            const result = await modelInfo.model.generateContent(prompt);
            let text = (await result.response).text().replace(/^\uFEFF/, '').replace(/```json/g, '').replace(/```/g, '').trim();
            return { content: JSON.parse(text), quotaExceeded: false };
        } catch (error) { 
            return { content: null, quotaExceeded: isQuotaError(error.message) }; 
        }
    }

    return { content: null, quotaExceeded: false };
}

async function autoReprocess() {
    console.log(`\n🤖 [AUTO-REPROCESSOR v2.0] Scanning for missing descriptions...`);
    const client = await pool.connect();
    
    try {
        const { rows: products } = await client.query(`
            SELECT sku, title, selling_price, product_details 
            FROM products 
            WHERE product_details IS NULL 
               OR product_details->>'description' IS NULL 
               OR product_details->>'description' = ''
               OR product_details->>'clean_description' IS NULL
               OR product_details->>'clean_description' = ''
            LIMIT 50;
        `);

        console.log(`🔍 Found ${products.length} products needing AI descriptions.`);
        if (products.length === 0) return;

        if (!EXECUTE) {
            console.log('ℹ️ DRY-RUN MODE. Run with --execute to apply AI processing.\n');
            return;
        }

        const modelInfo = await discoverAndGetModel();
        console.log(`🚀 Primary Engine: Alibaba Qwen | Fallback: ${modelInfo.modelName}\n`);

        for (let i = 0; i < products.length; i++) {
            const p = products[i];
            console.log(`[${i+1}/${products.length}] Processing: ${p.sku} - ${p.title.substring(0, 30)}...`);
            
            const aiResult = await generateProductContent(modelInfo, p.title, `$${p.selling_price}`);
            
            if (aiResult.quotaExceeded) {
                console.log(`⚠️ Gemini Quota Exceeded. Stopping batch.`);
                break;
            }
            
            if (aiResult.content && !isJunkProduct(aiResult.content.seo_title)) {
                let existingDetails = {};
                try { 
                    existingDetails = typeof p.product_details === 'string' ? JSON.parse(p.product_details) : (p.product_details || {}); 
                } catch(e){}
                
                let newSpecs = existingDetails.specs || [];
                if (aiResult.content.bullet_points?.length > 0) {
                    newSpecs = aiResult.content.bullet_points.map((bp, idx) => ({ label: `Feature ${idx + 1}`, value: bp }));
                }

                const updatedDetails = {
                    ...existingDetails,
                    clean_description: aiResult.content.clean_description || '',
                    description: aiResult.content.clean_description || '',
                    specs: newSpecs
                };

                await client.query(
                    'UPDATE products SET title = $1, product_details = $2 WHERE sku = $3', 
                    [cleanProductTitle(aiResult.content.seo_title), JSON.stringify(updatedDetails), p.sku]
                );
                console.log(`   ✅ Success! Description injected.\n`);
            } else {
                console.log(`   ❌ AI failed or returned junk for ${p.sku}.\n`);
            }
            
            // Protect Rate Limit
            await sleep(3000);
        }
        
        console.log(`🎉 Auto-Reprocessing Complete. Run Export V2 again!`);

    } finally { 
        client.release(); 
    }
}

autoReprocess().finally(() => pool.end());