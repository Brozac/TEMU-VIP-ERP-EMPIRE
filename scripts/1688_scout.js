/**
 * 👑 TEMU VIP EMPIRE — 1688 SCOUT (Autonomous & Windows Workstation Edition)
 * 
 * Target: 50 products (Accepts 40+ if page 1 completes)
 * Supports: --headless for Zero-Touch Autonomous Engine & Telegram Captcha Alerts
 */

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const { sendTelegramAlert } = require('./utils/telegramAlert');

puppeteer.use(StealthPlugin());

const rawArgs = process.argv.slice(2);
const isHeadless = rawArgs.includes('--headless');
const targetUrl = rawArgs.find(arg => arg.startsWith('http'));

const TARGET_COUNT = 50; 
const MIN_ACCEPTABLE_COUNT = 40;
const linksFilePath = path.join(__dirname, '../data/links.txt');
const cookiesFilePath = path.join(__dirname, '../data/cookies.json');

if (!targetUrl || !targetUrl.startsWith('http')) {
    console.error('❌ [ERROR] Please provide a valid 1688 URL starting with http/https.');
    process.exit(1);
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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
    console.log(`  🖥️ Mode: ${isHeadless ? 'HEADLESS AUTONOMOUS (Background)' : 'VISIBLE BROWSER (Windows Workstation)'}`);
    console.log("═══════════════════════════════════════════════════════════════\n");

    let browser;
    const productLinks = new Set();

    try {
        console.log('  🌐 Launching stealth browser...');
        browser = await puppeteer.launch({
            headless: isHeadless ? 'new' : false,
            defaultViewport: isHeadless ? { width: 1440, height: 900 } : null,
            args: [
                isHeadless ? '--window-size=1440,900' : '--start-maximized',
                '--disable-blink-features=AutomationControlled',
                '--no-sandbox',
                '--disable-dev-shm-usage'
            ]
        });

        const pages = await browser.pages();
        const page = pages.length > 0 ? pages[0] : await browser.newPage();
        page.setDefaultNavigationTimeout(60000);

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

        const isBlocked = async () => {
            const url = page.url();
            const title = await page.title().catch(() => '');
            return url.includes('login.1688.com') || url.includes('login.taobao.com') ||
                url.includes('punish') || title.includes('验证码') || title.includes('登录');
        };

        let blocked = await isBlocked();
        if (blocked && !isHeadless) {
            // متصفح ظاهر: ننتظر حتى يحل المستخدم الكابتشا أو يسجل الدخول، ثم تُحفظ الكوكيز
            console.log('  🔐 Solve the captcha / log in in the browser window (waiting up to 5 minutes)...');
            for (let i = 0; i < 60 && blocked; i++) {
                await sleep(5000);
                blocked = await isBlocked();
            }
            if (!blocked) {
                await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
                await sleep(8000);
                blocked = await isBlocked();
            }
        }

        if (blocked) {
            console.error('  🚨 [CAPTCHA / LOGIN BLOCK] 1688 session expired or captcha triggered!');
            await sendTelegramAlert(
                '🚨 *تنبيه عاجل: كابتشا أو انتهاء جلسة 1688!*\n\n👉 شغّل `SCOUT_MISSION.bat` وحل الكابتشا في المتصفح لتجديد الكوكيز.'
            );
            process.exitCode = 2;
            return;
        }

        let scrollAttempts = 0;
        let staleCount = 0;
        let lastSize = 0;

        console.log(`  📜 Harvesting product links...`);

        while (productLinks.size < TARGET_COUNT && scrollAttempts < 30) {
            try {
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

            if (productLinks.size === lastSize) {
                staleCount++;
            } else {
                staleCount = 0;
            }

            if (productLinks.size >= MIN_ACCEPTABLE_COUNT && staleCount >= 4) {
                console.log(`\n  ✨ Page 1 completed with ${productLinks.size} items! Excellent batch size.`);
                break;
            }

            await page.evaluate(() => window.scrollBy(0, 800));
            await sleep(2000);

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

        const saved = saveLinksSafely(productLinks);
        if (!saved && isHeadless) {
            await sendTelegramAlert('⚠️ *تنبيه الكشاف:* تم فتح صفحة 1688 ولكن تم سحب 0 رابط. يرجى فحص صلاحية الكوكيز.');
            process.exitCode = 1;
        }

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
        saveLinksSafely(productLinks);
        if (isHeadless) {
            await sendTelegramAlert(`💥 *خطأ في كشاف 1688:*\n\`${error.message}\``);
        }
        process.exitCode = 1;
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
