import fs from 'node:fs';
import path from 'node:path';

const errors = [];
const ok = [];
function check(cond, msg) {
  if (cond) ok.push(msg);
  else errors.push(msg);
}

const hqtJson = JSON.parse(fs.readFileSync(path.resolve('src/data/huanqiuti-ssot.json'), 'utf8'));

// Verify exact 80% math on Huanqiuti 10 plans
const expectedHqt = [
  ['环球学生套餐', 96, 76.8, 8, 6.4],
  ['环球轻享', 19, 15.2, null, null],
  ['环球畅游', 39, 31.2, null, null],
  ['环球进阶', 52, 41.6, null, null],
  ['环球尊享', 69, 55.2, null, null],
  ['环球极客', 128, 102.4, null, null],
  ['环球备用包', 39, 31.2, null, null],
  ['环球随行包', 99, 79.2, null, null],
  ['环球灵活包', 299, 239.2, null, null],
  ['环球海量包', 688, 550.4, null, null],
];
for (const [name, orig, d80, mOrig, m80] of expectedHqt) {
  const p = hqtJson.plans.find((x) => x.name === name);
  check(!!p && p.originalPriceCny === orig, `HQT orig match: ${name} = ¥${orig}`);
  const calc = Math.round(orig * 0.8 * 100) / 100;
  check(calc === d80, `HQT 80% math: ${name} = ¥${d80}`);
  if (m80 !== null) {
    check(Math.round((orig / 12) * 100) / 100 === mOrig, `HQT annual orig monthly equiv: ¥${mOrig}`);
    check(Math.round((d80 / 12) * 100) / 100 === m80, `HQT annual 80% monthly equiv: ¥${m80}`);
  }
}

// Verify built HTML pricing integrity
const distDir = path.resolve('dist');
if (fs.existsSync(distDir)) {
  const nonHqtDiscountHits = [];
  const hqt15Hits = [];
  const annualPoolBugHits = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, ent.name);
      if (ent.isDirectory()) walk(fp);
      else if (ent.name.endsWith('.html')) {
        const html = fs.readFileSync(fp, 'utf8');
        const rel = path.relative(distDir, fp).replace(/\\/g, '/');
        // Ensure non-Huanqiuti provider pages NEVER render "8折参考价"
        if (rel.startsWith('providers/') && rel !== 'providers/index.html' && !rel.startsWith('providers/huanqiuti/')) {
          if (html.includes('8折参考价')) nonHqtDiscountHits.push(rel);
        }
        // Check no accidental "¥15/月" or "15元套餐" for Huanqiuti
        if (/15元套餐|15\s*元\s*(?:旧|入门)?\s*套餐|环球.{0,6}¥15(?!\.\d)/.test(html)) {
          hqt15Hits.push(rel);
        }
        // Annual shared pool traffic must NOT be converted to monthly traffic like "5.83GB"
        if (/5\.83\s*GB|85\.33\s*GB/i.test(html)) {
          annualPoolBugHits.push(rel);
        }
      }
    }
  };
  walk(distDir);
  check(nonHqtDiscountHits.length === 0, `Other 19 brand archive pages have ZERO 8折参考价 labels (hits=${nonHqtDiscountHits.join(',')})`);
  check(hqt15Hits.length === 0, `Zero cancelled 15 CNY Huanqiuti plan hits in dist (hits=${hqt15Hits.join(',')})`);
  check(annualPoolBugHits.length === 0, `Zero annual-pool traffic wrongly divided by 12 in dist (hits=${annualPoolBugHits.join(',')})`);
  // Confirm Huanqiuti page DOES display ¥76.8 and ¥6.4/月
  const hqtHtmlPath = path.join(distDir, 'providers/huanqiuti/index.html');
  if (fs.existsSync(hqtHtmlPath)) {
    const hh = fs.readFileSync(hqtHtmlPath, 'utf8');
    check(hh.includes('¥76.8') && hh.includes('¥6.4'), 'Huanqiuti page displays ¥76.8 annual 80% and ¥6.4/mo');
    check(hh.includes('¥96') && hh.includes('¥19'), 'Huanqiuti page preserves original ¥96 & ¥19 prices');
    check(hh.includes('¥15.2'), 'Huanqiuti page displays ¥15.2 80% reference for 环球轻享');
  }
}

console.log(`PRICING_VERIFY: passed=${ok.length}, failed=${errors.length}`);
if (errors.length > 0) {
  console.error('FAILURES:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/pricing-verify.json'), JSON.stringify({ status: 'PASS', passed: ok.length, failed: 0, checks: ok, generatedAt: new Date().toISOString() }, null, 2));
