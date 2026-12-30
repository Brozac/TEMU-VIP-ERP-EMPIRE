import { NextResponse } from 'next/server';
import pool from '@/lib/db';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function firstArrayValue(value: unknown) {
  return Array.isArray(value) ? value[0] : undefined;
}

// ─────────────────────────────────────────────
// Helpers: extraction défensive (l'API RapidAPI ne renvoie pas toujours
// le champ attendu comme string/number simple — parfois un objet imbriqué,
// ou un range de prix "79.00-339.00")
// ─────────────────────────────────────────────
function extractString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object') {
    const record = asRecord(value);
    if (!record) return null;
    return (
      extractString(record.value) ||
      extractString(record.text) ||
      extractString(record.en) ||
      extractString(record.zh) ||
      extractString(record.title) ||
      null
    );
  }
  return null;
}

function extractNumber(value: unknown): number | null {
  if (typeof value === 'number' && !isNaN(value) && value > 0) return value;
  if (typeof value === 'string') {
    // certains prix arrivent en range "79.00-339.00" — on prend le premier (le plus bas)
    const firstSegment = value.split('-')[0];
    const cleaned = firstSegment.replace(/[^\d.]/g, '');
    const n = parseFloat(cleaned);
    if (!isNaN(n) && n > 0) return n;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = asRecord(await request.json());
    const url = body?.url;
    if (typeof url !== 'string') {
      return NextResponse.json({ error: 'A valid 1688 product URL is required.' }, { status: 400 });
    }

    const match = url.match(/offer\/(\d+)\.html/) || url.match(/itemId=(\d+)/) || url.match(/offerId=(\d+)/);
    const productId = match ? match[1] : null;

    if (!productId) {
      return NextResponse.json({ error: 'Could not extract Product ID from URL' }, { status: 400 });
    }

    console.log(`[Backend] Fetching live data for 1688 Product ID: ${productId}`);

    // الاتصال بـ RapidAPI لجلب البيانات الحقيقية
    const RAPID_API_KEY = process.env.RAPIDAPI_KEY;
    if (!RAPID_API_KEY) {
      // ⚠️ ماكانش fallback بمفتاح مكتوب فالكود — خطر أمني إذا تسربات (git/repo عام)
      throw new Error('RAPIDAPI_KEY is missing from environment variables');
    }
    const RAPID_API_HOST = 'alibaba-1688-api.p.rapidapi.com';
    const endpoint = `https://${RAPID_API_HOST}/api/1688/get-item-detail/v1?itemId=${productId}`;

    const apiResponse = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'x-rapidapi-key': RAPID_API_KEY,
        'x-rapidapi-host': RAPID_API_HOST,
        'Content-Type': 'application/json'
      }
    });

    if (!apiResponse.ok) throw new Error(`API Provider Error: ${apiResponse.status}`);

    const data = asRecord(await apiResponse.json()) || {};

    // 🔍 DEBUG: خليها باش تشوف الـ response كاملة فالـ logs إذا رجع مشكل آخر مستقبلا
    console.log('[Backend] RAW API RESPONSE:', JSON.stringify(data, null, 2));

    const itemData = asRecord(data.data) || asRecord(data.result) || asRecord(data.item) || data;
    const itemDetails = asRecord(itemData.item);
    const mainPic = asRecord(itemData.mainPic);
    const offerInfo = asRecord(mainPic?.offerInfoModel);
    const price = asRecord(itemData.price);
    const priceModel = asRecord(price?.priceModel);
    const currentPrices = Array.isArray(priceModel?.currentPrices) ? priceModel.currentPrices : [];
    const currentPrice = asRecord(currentPrices[0]);
    const priceInfo = asRecord(itemData.priceInfo);
    const priceRanges = Array.isArray(itemData.priceRanges) ? itemData.priceRanges : [];
    const firstPriceRange = asRecord(priceRanges[0]);
    const primarySkuList = Array.isArray(itemData.skuList) ? itemData.skuList : [];

    // ── عنوان (title) ──
    const rawTitle =
      extractString(itemData.title) ||
      extractString(itemData.subject) ||
      extractString(itemData.name) ||
      'Imported Product';

    // ── سعر (price) — ترتيب الـ paths حسب الشكل الحقيقي المؤكد من الـ raw response ──
    let priceRMB =
      extractNumber(itemDetails?.price) ??
      extractNumber(currentPrice?.price) ??
      extractNumber(offerInfo?.price) ??
      extractNumber(priceInfo?.price) ??
      extractNumber(firstPriceRange?.price) ??
      extractNumber(asRecord(primarySkuList[0])?.price) ??
      null;

    if (priceRMB === null) {
      console.warn(
        `[Backend] ⚠️ Aucun prix valide trouvé dans la réponse API pour ${productId} — vérifie le RAW RESPONSE ci-dessus pour trouver le vrai champ. Fallback 10 RMB utilisé.`
      );
      priceRMB = 10.0;
    }

// معادلة التسعير الآمنة (للمنتج الأساسي)
    const configuredExchangeRate = Number.parseFloat(process.env.RMB_EXCHANGE_RATE || '7.2');
    const configuredMultiplier = Number.parseFloat(process.env.STORE_B_MULTIPLIER || '3.0');
    const exchangeRate = Number.isFinite(configuredExchangeRate) && configuredExchangeRate > 0 ? configuredExchangeRate : 7.2;
    const multiplier = Number.isFinite(configuredMultiplier) && configuredMultiplier > 0 ? configuredMultiplier : 3.0;
    const costInUSD = priceRMB / exchangeRate;
    const sellingPriceUSD = Number((costInUSD * multiplier).toFixed(2));
    const generatedSKU = `1688-${productId.substring(0, 8)}`;

    // ── 🖼️ استخراج صورة المنتج (Image) ──
    const imageUrl =
      extractString(itemData.pic_url) ||
      extractString(firstArrayValue(mainPic?.offerImgList)) ||
      extractString(firstArrayValue(itemData.images)) ||
      '';

// ── 🗂️ استخراج كامل المتغيرات (Variants) من جميع المسارات المحتملة في 1688 ──
    const rawSkus = [
      itemData.skuList,
      itemDetails?.skuList,
      itemData.skuInfos,
      itemData.skuArray,
      priceInfo?.skuList,
    ].find(Array.isArray) as unknown[] | undefined;

    let variants: Array<{ name: string | null; priceUSD: number; stock: number }> = [];
    if (rawSkus?.length) {
      variants = rawSkus.map((rawSku) => {
        const sku = asRecord(rawSku) || {};
        const vPriceRMB = extractNumber(sku.price) || extractNumber(sku.salePrice) || priceRMB;
        const vSellingPriceUSD = Number(((vPriceRMB / exchangeRate) * multiplier).toFixed(2));
        
        return {
          name: extractString(sku.skuName) || extractString(sku.name) || extractString(sku.properties) || extractString(sku.skuId) || 'Variant',
          priceUSD: vSellingPriceUSD,
          stock: extractNumber(sku.canBookCount) || extractNumber(sku.quantity) || extractNumber(sku.stock) || 0
        };
      });
    } else {
      variants = [{ name: 'Default', priceUSD: sellingPriceUSD, stock: 99 }];
    }
    const variantsJSON = JSON.stringify(variants);

    // ==========================================
    // 🪄 سحر الذكاء الاصطناعي (Gemini AI SEO) - عبر REST API
    // ==========================================
    let finalTitle = String(rawTitle).substring(0, 200);

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (apiKey) {
        console.log('[Backend] Triggering Gemini AI via REST API...');

        const prompt = `Act as an expert e-commerce copywriter. I have a Chinese product title from 1688: "${rawTitle}".
        Translate it to English and optimize it into a catchy, SEO-friendly title suitable for the US/European market on Temu or Amazon.
        Keep it strictly under 150 characters. Do not include quotes or any other text, just the final title.`;

        // ⚠️ تم تصحيح اسم الموديل إلى الإصدار الحقيقي (gemini-1.5-flash)
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

        const aiResponseRaw = await fetch(geminiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }]
          })
        });

        if (aiResponseRaw.ok) {
          const aiData = asRecord(await aiResponseRaw.json());
          const candidates = Array.isArray(aiData?.candidates) ? aiData.candidates : [];
          const candidate = asRecord(candidates[0]);
          const content = asRecord(candidate?.content);
          const parts = Array.isArray(content?.parts) ? content.parts : [];
          const aiTextValue = asRecord(parts[0])?.text;
          const aiText = typeof aiTextValue === 'string' ? aiTextValue.trim() : null;
          if (aiText) {
            finalTitle = aiText.substring(0, 200).replace(/"/g, '');
            console.log(`[Backend] 🪄 Gemini Generated Title: ${finalTitle}`);
          }
        } else {
          const aiErr = await aiResponseRaw.text();
          console.error('[Backend] Gemini REST API Error:', aiErr);
        }
      } else {
        console.log('[Backend] Warning: GEMINI_API_KEY not found in .env.local');
      }
    } catch (aiError) {
      console.error('[Backend] Gemini AI failed. Details:', aiError);
    }

    // ==========================================
    // 💾 الحفظ في قاعدة البيانات (معمارية المتاجر المتعددة)
    // ==========================================
    const client = await pool.connect();
    try {
      // 🚀 تمت إضافة store_type = 'B' لأن القناص يخدم فقط علامة النخبة
      await client.query(
        `
        INSERT INTO products (sku, title, category, selling_price, stock_quantity, image_url, variants, store_type)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (sku) DO UPDATE
        SET selling_price = EXCLUDED.selling_price, 
            title = EXCLUDED.title,
            image_url = EXCLUDED.image_url,
            variants = EXCLUDED.variants,
            store_type = EXCLUDED.store_type
      `,
        [generatedSKU, finalTitle, '1688 AI Import', sellingPriceUSD, 0, imageUrl, variantsJSON, 'B']
      );
    } finally {
      client.release();
    }

    console.log(`[Backend] Product ${generatedSKU} successfully saved to DB (Store B) with Image and ${variants.length} Variants!`);

    return NextResponse.json({
      success: true,
      product: {
        sku: generatedSKU,
        title: finalTitle,
        cost: costInUSD.toFixed(2),
        price: sellingPriceUSD,
        image: imageUrl,
        variants_count: variants.length,
        store_type: 'B' // 🚀 إرسال المعلومة للفرونتاند
      }
    });
  } catch (error) {
    console.error('[Backend] Error processing 1688 import:', error);
    return NextResponse.json({ error: 'Failed to extract data' }, { status: 500 });
  }
}