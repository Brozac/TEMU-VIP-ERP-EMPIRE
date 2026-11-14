const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CONFIG = {
    searchQuery: "mens personal care",
    outputDir: path.join(__dirname, '..', 'temu_output'),
    cookiesPath: path.join(__dirname, '..', 'data', 'cookies.json'),
    baseUrl: "https://www.temu.com/search_result.html?search_key=",
    timeout: 180000,
    useRealChrome: true,
    chromeChannel: 'msedge', 
    headless: false,
    bundles: {
        "01_grooming_shaving": {
            name: "Grooming & Shaving Masters",
            nameAr: "الحلاقة والتهذيب الاحترافي",
            keywords: ["grooming", "shaving", "beard", "razor", "clipper", "trimmer", 
                       "comb", "scissors", "nose hair", "nail clipper", "body groomer", "hair cut"],
            products: []
        },
        "02_skin_body_care": {
            name: "Skin & Body Care Essentials",
            nameAr: "العناية بالبشرة والجسم والنظافة",
            keywords: ["skincare", "skin care", "shower", "bath", "towel", "brush", 
                       "deodorant", "soap", "shampoo", "toothpaste", "teeth", "serum", 
                       "cleanser", "moisturizer", "balm", "perfume", "fragrance", "oil control",
                       "facial", "exfoliator", "hydrated", "charcoal", "powder"],
            products: []
        },
        "03_electric_devices": {
            name: "Electric Personal Care Devices",
            nameAr: "الأجهزة الكهربائية للعناية الشخصية",
            keywords: ["electric", "rechargeable", "usb", "toothbrush", "massage gun", 
                       "shaver", "cordless", "lcd", "ipx", "automatic", "rotating", "smart",
                       "digital display", "reciprocating", "foil razor", "body groomer"],
            products: []
        }
    }
};

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function extractNumericPrice(priceStr) {
    const match = String(priceStr).match(/[\d.]+/);
    return match ? parseFloat(match[0]) : 0;
}

function parseReviews(revStr) {
    if (!revStr || revStr === '0' || revStr === 'N/A') return 0;
    let str = String(revStr).toUpperCase().replace(/[^\d.K+]/g, '');
    let multi = 1;
    if (str.includes('K')) { multi = 1000; str = str.replace('K', ''); }
    str = str.replace('+', '');
    const num = parseFloat(str);
    return isNaN(num) ? 0 : num * multi;
}

function classifyProduct(product) {
    const title = (product.name || product.title || "").toLowerCase();
    if (!title) return "02_skin_body_care";

    for (const kw of CONFIG.bundles["03_electric_devices"].keywords) {
        if (title.includes(kw)) return "03_electric_devices";
    }
    for (const kw of CONFIG.bundles["01_grooming_shaving"].keywords) {
        if (title.includes(kw)) return "01_grooming_shaving";
    }
    for (const kw of CONFIG.bundles["02_skin_body_care"].keywords) {
        if (title.includes(kw)) return "02_skin_body_care";
    }

    const price = extractNumericPrice(product.offers?.price || "0");
    if (price > 10) return "03_electric_devices";
    return "02_skin_body_care";
}

function generateCSV(products) {
    const headers = ["ID", "Title", "Price", "Currency", "Rating", "Sales_Reviews", "URL", "Image"];
    const rows = products.map((p, idx) => [
        idx + 1,
        `"${(p.name || "").replace(/"/g, '""')}"`,
        p.offers?.price || "N/A",
        p.offers?.priceCurrency || "USD",
        p.aggregateRating?.ratingValue || "N/A",
        p.aggregateRating?.reviewCount || "0",
        p.url || "",
        p.image || ""
    ]);
    return [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
}

function generateSummary(bundles) {
    const summary = {};
    for (const [key, bundle] of Object.entries(bundles)) {
        const products = bundle.products;
        const prices = products.map(p => extractNumericPrice(p.offers?.price || "0")).filter(v => v > 0);
        const ratings = products.map(p => parseFloat(p.aggregateRating?.ratingValue || "0")).filter(v => v > 0);
        const totalSales = products.reduce((sum, p) => sum + parseReviews(p.aggregateRating?.reviewCount), 0);

        summary[key] = {
            bundle_name: bundle.name,
            bundle_name_ar: bundle.nameAr,
            product_count: products.length,
            avg_price: prices.length ? (prices.reduce((a,b) => a+b, 0) / prices.length).toFixed(2) : 0,
            price_range: prices.length ? `$${Math.min(...prices).toFixed(2)} - $${Math.max(...prices).toFixed(2)}` : "N/A",
            avg_rating: ratings.length ? (ratings.reduce((a,b) => a+b, 0) / ratings.length).toFixed(2) : "N/A",
            total_sales_volume: totalSales,
            keywords: bundle.keywords.slice(0, 5)
        };
    }
    return summary;
}

async function scrapeWithRealBrowser() {
    console.log(`\n🌐 MODE B: Opening REAL browser with DYNAMIC RADAR Extractor...`);
    
    ensureDir(CONFIG.outputDir);

    const browser = await chromium.launch({
        channel: CONFIG.chromeChannel,
        headless: CONFIG.headless,
        args: [
            '--disable-blink-features=AutomationControlled',
            '--disable-features=IsolateOrigins,site-per-process',
            '--disable-site-isolation-trials',
            '--disable-web-security',
            '--window-size=1366,768',
            '--start-maximized'
        ],
        slowMo: 100
    });

    const context = await browser.newContext({
        viewport: { width: 1366, height: 768 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    });

    // 🌟 التعديل الجديد: نظام التنبيه الذكي للكوكيز 🌟
    try {
        if (fs.existsSync(CONFIG.cookiesPath)) {
            const cookiesString = fs.readFileSync(CONFIG.cookiesPath, 'utf8');
            let rawCookies = JSON.parse(cookiesString);
            
            let validCookies = rawCookies.map(c => {
                let cleanCookie = {
                    name: c.name, value: c.value,
                    domain: c.domain || '.temu.com', path: c.path || '/'
                };
                if (c.expirationDate) cleanCookie.expires = parseFloat(c.expirationDate);
                else if (c.expires) cleanCookie.expires = parseFloat(c.expires);
                if (typeof c.httpOnly === 'boolean') cleanCookie.httpOnly = c.httpOnly;
                if (typeof c.secure === 'boolean') cleanCookie.secure = c.secure;
                if (c.sameSite) {
                    const ss = String(c.sameSite).toLowerCase();
                    if (ss === 'lax') cleanCookie.sameSite = 'Lax';
                    else if (ss === 'strict') cleanCookie.sameSite = 'Strict';
                    else if (ss === 'none' || ss.includes('no_restriction')) cleanCookie.sameSite = 'None';
                }
                return cleanCookie;
            });
            await context.addCookies(validCookies);
            console.log(`🍪 [SUCCESS] Injected ${validCookies.length} cookies successfully!`);
        } else {
            console.log(`⚠️ [WARNING] No cookies.json found in data folder. Scraping as Guest.`);
        }
    } catch (err) {
        console.error(`❌ [ERROR] Failed to parse or load cookies:`, err.message);
    }

    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    const page = await context.newPage();
    const targetUrl = `${CONFIG.baseUrl}${encodeURIComponent(CONFIG.searchQuery)}`;

    try {
        console.log(`[1/5] Navigating to: ${targetUrl}`);
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: CONFIG.timeout });
        
        console.log(`[2/5] Waiting for initial render...`);
        await page.waitForTimeout(6000);

        console.log(`[3/5] Smooth scrolling to trick Lazy Loading (takes ~10 seconds)...`);
        await page.evaluate(async () => {
            await new Promise((resolve) => {
                let totalHeight = 0;
                const distance = 400;
                const timer = setInterval(() => {
                    window.scrollBy(0, distance);
                    totalHeight += distance;
                    if (totalHeight >= document.body.scrollHeight || totalHeight > 8000) {
                        clearInterval(timer);
                        resolve();
                    }
                }, 600);
            });
        });
        await page.waitForTimeout(4000);

        console.log(`[4/5] Running Dynamic Radar Data Extraction...\n`);

        const products = await page.evaluate(() => {
            const results = [];
            const seen = new Set();
            
            // 🧠 تقنية الرادار: نجيبو قاع التصاور، ونطلعو منهم للفوق باش نلقاو الكارطة نتاع المنتج
            const images = document.querySelectorAll('img');

            images.forEach(img => {
                // تيمو يخبيو العناوين في الـ alt
                let title = img.getAttribute('alt') || img.getAttribute('aria-label') || '';
                if (!title || title.length < 10 || title.toLowerCase().includes('original price')) return;

                let container = img.parentElement;
                let maxDepth = 8; // نطلعو 8 درجات في كود الـ HTML كأقصى حد
                let validContainer = null;

                // البحث عن الحاوية اللي فيها السعر
                while (container && maxDepth > 0) {
                    let txt = container.textContent || '';
                    if (txt.includes('$')) {
                        validContainer = container;
                        break;
                    }
                    container = container.parentElement;
                    maxDepth--;
                }

                if (!validContainer) return;

                // تنظيف النص لتسهيل استخراج الداتا
                const fullText = validContainer.textContent.replace(/\s+/g, ' '); 

                // استخراج السعر
                const priceMatch = fullText.match(/\$\s*([0-9]{1,4}(?:[,.][0-9]{2})?)/);
                if (!priceMatch) return;
                
                const priceVal = parseFloat(priceMatch[1].replace(',', '.'));
                if (priceVal === 0 || priceVal > 1000) return; // فلتر الأسعار الوهمية

                if (seen.has(title)) return;
                seen.add(title);

                // استخراج الرابط إذا كان موجود
                let href = '';
                const linkEl = validContainer.querySelector('a');
                if(linkEl) href = linkEl.getAttribute('href') || '';

                // استخراج التقييم والمبيعات
                let rating = 'N/A';
                const ratingMatch = fullText.match(/([0-5](?:\.[0-9])?)\s*(?:star|⭐)/i);
                if (ratingMatch) rating = ratingMatch[1];

                let reviews = '0';
                const soldMatch = fullText.match(/([0-9.,]+[Kk+]*)\s*(?:sold)/i);
                if (soldMatch) reviews = soldMatch[1];

                results.push({
                    name: title.trim(),
                    url: href.startsWith('http') ? href : (href ? `https://www.temu.com${href}` : ''),
                    image: img.src || '',
                    offers: { price: '$' + priceVal.toFixed(2), priceCurrency: 'USD' },
                    aggregateRating: { ratingValue: rating, reviewCount: reviews }
                });
            });

            return results;
        });

        if (products.length === 0) {
            console.log(`⚠️ [WARNING] 0 Products found! Saving debug screenshot...`);
            await page.screenshot({ path: path.join(CONFIG.outputDir, 'debug_view.png'), fullPage: true });
        }

        console.log(`[5/5] Successfully extracted ${products.length} products!`);
        return products;

    } catch (error) {
        console.error(`\n❌ Error: ${error.message}`);
        return [];
    } finally {
        await browser.close();
    }
}

async function main() {
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  TEMU INTELLIGENCE SCRAPER v4.8 — DYNAMIC RADAR EDITION");
    console.log("═══════════════════════════════════════════════════════════════\n");

    const products = await scrapeWithRealBrowser();

    if (!products || !products.length) {
        console.log("\n❌ FAILED: No products extracted.");
        return;
    }

    for (const key of Object.keys(CONFIG.bundles)) CONFIG.bundles[key].products = [];
    
    for (const p of products) {
        const key = classifyProduct(p);
        CONFIG.bundles[key].products.push(p);
    }

    ensureDir(CONFIG.outputDir);
    let totalSaved = 0;
    
    for (const [key, bundle] of Object.entries(CONFIG.bundles)) {
        if (!bundle.products.length) continue;
        fs.writeFileSync(path.join(CONFIG.outputDir, `${key}.json`), JSON.stringify(bundle.products, null, 2), 'utf-8');
        fs.writeFileSync(path.join(CONFIG.outputDir, `${key}.csv`), generateCSV(bundle.products), 'utf-8');
        totalSaved += bundle.products.length;
    }

    const summary = generateSummary(CONFIG.bundles);
    fs.writeFileSync(path.join(CONFIG.outputDir, 'bundles_summary.json'), JSON.stringify(summary, null, 2), 'utf-8');

    console.log(`\n✅ SUCCESS! ${totalSaved} products saved to: ${CONFIG.outputDir}\n`);
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  PROFESSIONAL BUNDLE REPORT (V4.8)");
    console.log("═══════════════════════════════════════════════════════════════");

    for (const [key, data] of Object.entries(summary)) {
        console.log(`\n🔹 ${data.bundle_name}`);
        console.log(`   Products: ${data.product_count}`);
        console.log(`   Avg Price: $${data.avg_price}  |  Price Range: ${data.price_range}`);
        console.log(`   Avg Rating: ⭐ ${data.avg_rating} |  Total Sales Volume: +${data.total_sales_volume.toLocaleString()}`);
    }
    console.log("═══════════════════════════════════════════════════════════════\n");
}

main();