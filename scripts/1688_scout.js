/**
 * 👑 TEMU VIP EMPIRE — 1688 SCOUT (Ultra-Resilient Windows Edition)
 * 
 * Target: 50 products (Accepts 40+ if page 1 completes)
 * Fix: Detached Frame Navigation & Auto-Save on any unexpected stop.
 */

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());

const targetUrl = process.argv[2];
const TARGET_COUNT = 50; 
const MIN_ACCEPTABLE_COUNT = 40; // إذا وصلنا لـ 40+ وخلصت الصفحة، نعتبر الدفعة مكتملة
const linksFilePath = path.join(__dirname, '../data/links.txt');
const cookiesFilePath = path.join(__dirname, '../data/cookies.json');

if (!targetUrl || !targetUrl.startsWith('http')) {
    console.error('❌ [ERROR] Please provide a valid 1688 URL starting with http/https.');
    process.exit(1);
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// دالة الحفظ الآمن لضمان عدم ضياع أي رابط سُحب
function saveLinksSafely(linksSet) {
    const finalLinks = Array.from(linksSet);
    if (finalLinks.length > 0) {
        const outputDir = path.dirname(linksFilePath);
        if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
        fs.writeFileSync(linksFilePath, finalLinks.join('\n') + '\n', 'utf8');
        console.log(`\n  💾 [AUTO-SAVED] ${finalLinks.length} product links successfully secured in: data/links.txt`);
        return true;
    }
    return false;
}

async function runScout() {
    console.log("═══════════════════════════════════════════════════════════════");
    console.log(`  🕵️‍♂️ 1688 SCOUT ACTIVE — TARGET: ${TARGET_COUNT} PRODUCTS`);
    console.log(`  🖥️ Mode: VISIBLE BROWSER (Windows Workstation)`);
    console.log("═══════════════════════════════════════════════════════════════\n");

    let browser;
    const productLinks = new Set();

    try {
        console.log('  🌐 Launching stealth browser...');
        browser = await puppeteer.launch({
            headless: false, // 🛡️ مرئي دائماً في الميكرو باش تشوف واش يصرى
            defaultViewport: null,
            args: [
                '--start-maximized',
                '--disable-blink-features=AutomationControlled',
                '--no-sandbox',
                '--disable-dev-shm-usage'
            ]
        });

        const pages = await browser.pages();
        const page = pages.length > 0 ? pages[0] : await browser.newPage();
        page.setDefaultNavigationTimeout(60000);

        // ─── 🍪 استعادة الجلسة ───
        if (fs.existsSync(cookiesFilePath)) {
            try {
                const cookiesRaw = fs.readFileSync(cookiesFilePath, 'utf8').trim();
                if (cookiesRaw) {
                    const cookies = JSON.parse(cookiesRaw);
                    if (Array.isArray(cookies) && cookies.length > 0) {
                        await page.setCookie(...cookies);
                        console.log('  ✅ [AUTH] Session cookies injected successfully.');
                    }
                }
            } catch (e) {
                console.log('  ⚠️ cookies.json unreadable. Starting clean session.');
            }
        }

        console.log(`  🔗 Navigating to category URL...`);
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });

        console.log('  ⏳ Waiting 12s for DOM hydration & anti-bot check...');
        await sleep(12000);

        let scrollAttempts = 0;
        let staleCount = 0;
        let lastSize = 0;

        console.log(`  📜 Harvesting product links...`);

        while (productLinks.size < TARGET_COUNT && scrollAttempts < 30) {
            try {
                // سحب الروابط بدون التأثر بالـ Detached Frame
                const links = await page.evaluate(() => {
                    const anchors = Array.from(document.querySelectorAll('a[href*="detail.1688.com/offer/"]'));
                    return anchors
                        .map(a => a.href ? a.href.split('?')[0] : null)
                        .filter(href => href && href.includes('.html'));
                });

                links.forEach(link => {
                    if (productLinks.size < TARGET_COUNT) {
                        productLinks.add(link);
                    }
                });
            } catch (evalErr) {
                console.log('  ⚠️ Frame navigated. Retrying read after hydration...');
                await sleep(3000);
            }

            console.log(`  🎯 Harvested: [${productLinks.size}/${TARGET_COUNT}] links`);
            if (productLinks.size >= TARGET_COUNT) break;

            // إذا تكرر نفس العدد عدة مرات (توقفت الصفحة عن إعطاء سلع جديدة)
            if (productLinks.size === lastSize) {
                staleCount++;
            } else {
                staleCount = 0;
            }

            // 🛡️ القاعدة الذهبية: إذا وصلنا لـ 40+ وتوقفت الصفحة، نعتبر الدفعة ناجحة ونخرج بلا كراش
            if (productLinks.size >= MIN_ACCEPTABLE_COUNT && staleCount >= 4) {
                console.log(`\n  ✨ Page 1 completed with ${productLinks.size} items! Excellent batch size.`);
                break;
            }

            // التمرير التدريجي الذكي
            await page.evaluate(() => window.scrollBy(0, 800));
            await sleep(2000); // 🛡️ التأخير التكتيكي

            // محاولة الانتقال للصفحة التالية بأمان تام إذا كان العداد أقل من 40
            if (staleCount === 5 && productLinks.size < MIN_ACCEPTABLE_COUNT) {
                console.log('  ➡️ Attempting clean switch to Next Page (下一页)...');
                try {
                    const nextBtn = await page.$('a.fui-next, .next-btn, a[trace="next"]');
                    if (nextBtn) {
                        await Promise.all([
                            page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {}),
                            nextBtn.click()
                        ]);
                        await sleep(5000);
                        staleCount = 0;
                    } else {
                        console.log('  ℹ️ No next page button found. Finished single page.');
                        break;
                    }
                } catch (navErr) {
                    console.log('  ℹ️ Next page navigation bypassed. Securing harvested items.');
                    break;
                }
            }

            lastSize = productLinks.size;
            scrollAttempts++;
        }

        // حفظ ما تم جمعه بنجاح
        saveLinksSafely(productLinks);

        // ─── 🍪 حفظ الكوكيز للجلسة القادمة ───
        try {
            const currentCookies = await page.cookies();
            const outputCookieDir = path.dirname(cookiesFilePath);
            if (!fs.existsSync(outputCookieDir)) fs.mkdirSync(outputCookieDir, { recursive: true });
            fs.writeFileSync(cookiesFilePath, JSON.stringify(currentCookies, null, 2));
            console.log('  🍪 Session cookies refreshed.');
        } catch (cErr) {}

        console.log('\n═══════════════════════════════════════════════════════════════');
        console.log(`  ✅ SCOUT MISSION COMPLETE — ${productLinks.size} PRODUCTS READY FOR SNIPER`);
        console.log('═══════════════════════════════════════════════════════════════\n');

    } catch (error) {
        console.error('\n  ⚠️ Warning during scout:', error.message);
        // حتى لو صرا كراش، نحفظ الروابط الموجودة في الذاكرة
        saveLinksSafely(productLinks);
    } finally {
        if (browser) {
            console.log('  🔌 Closing browser cleanly...');
            await browser.close();
        }
    }
}

process.on('SIGINT', () => {
    console.log('\n⚠️ Aborted by commander. Exiting clean...');
    process.exit(0);
});

runScout();