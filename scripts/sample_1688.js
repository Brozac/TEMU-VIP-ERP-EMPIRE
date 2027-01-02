/** يحفظ رد 1688 الخام لمنتج واحد: node scripts/sample_1688.js <رابط المنتج> */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const id = String(process.argv[2] || '').match(/(?:offer\/|itemId=|offerId=)(\d{6,30})/)?.[1];
  if (!id) throw new Error('Usage: node scripts/sample_1688.js "https://detail.1688.com/offer/XXXX.html"');
  let res;
  for (let attempt = 1; attempt <= 4; attempt++) {
    res = await fetch(`https://alibaba-1688-api.p.rapidapi.com/api/1688/get-item-detail/v1?itemId=${id}`, {
      headers: { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': 'alibaba-1688-api.p.rapidapi.com' },
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok || (res.status !== 429 && res.status < 500) || attempt === 4) break;
    console.log(`RapidAPI ${res.status}, retrying in ${attempt * 5}s...`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
  }
  if (!res.ok) throw new Error(`RapidAPI status ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const file = path.resolve(__dirname, `../data/1688_sample_${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(await res.json(), null, 2));
  console.log(`Saved: ${file}`);
}

main().catch((error) => {
  console.error(error.message);
  // exitCode بدل process.exit: الخروج الفوري يسبب Assertion failed على ويندوز
  process.exitCode = 1;
});
