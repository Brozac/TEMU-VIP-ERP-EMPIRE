/** يحفظ رد 1688 الخام لمنتج واحد: node scripts/sample_1688.js <رابط المنتج> */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const id = String(process.argv[2] || '').match(/(?:offer\/|itemId=|offerId=)(\d{6,30})/)?.[1];
  if (!id) throw new Error('Usage: node scripts/sample_1688.js "https://detail.1688.com/offer/XXXX.html"');
  const res = await fetch(`https://alibaba-1688-api.p.rapidapi.com/api/1688/get-item-detail/v1?itemId=${id}`, {
    headers: { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': 'alibaba-1688-api.p.rapidapi.com' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`RapidAPI status ${res.status}`);
  const file = path.resolve(__dirname, `../data/1688_sample_${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(await res.json(), null, 2));
  console.log(`Saved: ${file}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
