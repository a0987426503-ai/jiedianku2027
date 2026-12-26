import fs from 'node:fs';
import path from 'node:path';

const files = [
  'src/data/articles/pilot-shard-1.json',
  'src/data/articles/pilot-shard-2.json',
  'src/data/articles/batch1-shard-a.json',
  'src/data/articles/batch1-shard-b.json',
  'src/data/articles/batch1-shard-c.json',
  'src/data/articles/batch1-shard-d.json',
  'src/data/articles/batch2-shard-a.json',
  'src/data/articles/batch2-shard-b.json',
  'src/data/articles/batch2-shard-c.json',
  'src/data/articles/batch2-shard-d.json',
  'src/data/articles/batch2-shard-e.json',
  'src/data/articles/batch3-shard-a.json',
  'src/data/articles/batch3-shard-b.json',
  'src/data/articles/batch3-shard-c.json',
  'src/data/articles/batch3-shard-d.json',
  'src/data/articles/batch3-shard-e.json',
  'src/data/articles/batch4-shard-a.json',
  'src/data/articles/batch4-shard-b.json',
  'src/data/articles/batch4-shard-c.json',
  'src/data/articles/batch4-shard-d.json',
  'src/data/articles/batch4-shard-e.json',
];
const articles = files
  .flatMap((f) => JSON.parse(fs.readFileSync(path.resolve(f), 'utf8')).articles)
  .sort((a, b) => a.id.localeCompare(b.id));

const plan = JSON.parse(fs.readFileSync(path.resolve('docs/articles-plan.json'), 'utf8')).articles;
const siteFaqs = JSON.parse(fs.readFileSync(path.resolve('src/data/site-faqs.json'), 'utf8')).items;
const bFaqs1 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-1-10.json'), 'utf8')).items;
const bFaqs2 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-11-20.json'), 'utf8')).items;
const brands = JSON.parse(fs.readFileSync(path.resolve('src/data/brands.json'), 'utf8')).brands;
const brandSlugs = new Set(brands.map((b) => b.slug));

const EXPECTED_COUNT = 200;
const errors = [];
const ok = [];
const check = (cond, msg) => (cond ? ok.push(msg) : errors.push(msg));

const hanCount = (s) => (String(s || '').match(/\p{Script=Han}/gu) || []).length;
const normQ = (s) => String(s || '').toLowerCase().replace(/[\s？?！!。，、；：（）()【】\[\]]+/g, '');
const get8Grams = (s) => {
  const n = String(s || '').toLowerCase().replace(/[^\p{Script=Han}a-z0-9]/gu, '');
  const set = new Set();
  for (let i = 0; i <= n.length - 8; i++) set.add(n.slice(i, i + 8));
  return set;
};

check(articles.length === EXPECTED_COUNT, `Total published articles === ${EXPECTED_COUNT} (got ${articles.length})`);

const expectedIds = Array.from({ length: EXPECTED_COUNT }, (_, i) => `JDK-${String(i + 1).padStart(3, '0')}`);
const gotIds = articles.map((a) => a.id);
check(JSON.stringify(gotIds) === JSON.stringify(expectedIds), `Exact ID sequence JDK-001..JDK-200 (got ${gotIds[0]}..${gotIds[gotIds.length - 1]}, count=${gotIds.length})`);

const VALID_TOOLS = new Set(['/pricing/', '/rankings/', '/providers/', '/tools/cost-calculator/', '/tools/compare/', '/tools/budget-finder/', '/tools/client-matrix/', '/topics/clients/', '/topics/protocols/', '/topics/billing/', '/topics/risks/', '/faq/']);
const BANNED = [
  '试生产', '首轮10篇', '首批试生产', '首批10篇', '批次编号', '第1批', '第2批', '第3批', '第4批',
  '分片编号', 'Shard', '内部QA', '待验收', '验收中', '草稿待发布',
  '待核实', '尚未核实', '资料缺失', '证据不足', '尚未确认', '信息不完整', '无法确认', '待验证', '内部审核中',
  '披露提示', '结算提示', '佣金回报', '八折参考额', '原价保留', '折扣计算', '仅环球梯主档显示',
  '网站地图', '站点地图', '@ace668811', 'haozevpn.jlyvipaff.com', 'PQhPFDhO', '`',
];
const BANNED_RE = [/\b(PASS|FAIL|BLOCKED|RSS|Sitemap)\b/i, /15\s*元.*环球|环球.*15\s*元/];

const slugs = new Set();
const titles = new Set();
const seoTitles = new Set();
const bannedHits = [];
const badLinks = [];
const metaMismatches = [];

for (const a of articles) {
  const pItem = plan.find((x) => x.id === a.id);
  if (!pItem) metaMismatches.push(`Missing in plan: ${a.id}`);
  else if (pItem.slug !== a.slug) metaMismatches.push(`Slug mismatch ${a.id}: ${a.slug} vs ${pItem.slug}`);

  if (slugs.has(a.slug)) errors.push(`Duplicate slug: ${a.slug}`);
  slugs.add(a.slug);
  if (titles.has(a.title)) errors.push(`Duplicate title: ${a.title}`);
  titles.add(a.title);
  if (seoTitles.has(a.seoTitle)) errors.push(`Duplicate seoTitle: ${a.seoTitle}`);
  seoTitles.add(a.seoTitle);

  for (const bs of a.relatedBrands) {
    if (!brandSlugs.has(bs)) errors.push(`Unknown brand slug in ${a.id}: ${bs}`);
  }
  for (const rt of a.relatedTools) {
    if (!VALID_TOOLS.has(rt.href)) badLinks.push(`${a.id}:${rt.href}`);
  }

  const txt = JSON.stringify(a);
  for (const w of BANNED) if (txt.includes(w)) bannedHits.push(`${a.id}:${w === '`' ? 'BACKTICK' : w}`);
  for (const re of BANNED_RE) if (re.test(txt)) bannedHits.push(`${a.id}:${re.source}`);
}
check(metaMismatches.length === 0, `All 200 articles match master plan IDs & slugs (mismatches=${metaMismatches.length})`);
check(badLinks.length === 0, `All relatedTools hrefs valid (bad=${badLinks.length})`);
check(bannedHits.length === 0, `Zero banned/backtick/red-line hits (hits=${bannedHits.length}: ${bannedHits.slice(0, 10).join(', ')})`);

// FAQ uniqueness across ALL 216 (16 site + 200 brand) + 2000 article = 2216 FAQs
const existingFaqKeys = new Map();
for (const f of [...siteFaqs, ...bFaqs1, ...bFaqs2]) existingFaqKeys.set(normQ(f.question), f.id);
const artFaqKeys = new Map();
const shortAnswers = [];
const dupFaqs = [];
let minHan = Infinity;
let sumHan = 0;
let totalArtFaqs = 0;
let b4MinHan = Infinity;
let b4SumHan = 0;
let b4Faqs = 0;

for (const a of articles) {
  const num = Number(a.id.slice(4));
  const isB4 = num >= 151 && num <= 200;
  if (a.faqs.length !== 10) errors.push(`${a.id} has ${a.faqs.length} FAQs (want 10)`);
  for (const f of a.faqs) {
    totalArtFaqs++;
    const hc = hanCount(f.answer);
    sumHan += hc;
    if (hc < minHan) minHan = hc;
    if (isB4) { b4Faqs++; b4SumHan += hc; if (hc < b4MinHan) b4MinHan = hc; }
    if (hc < 50) shortAnswers.push(`${f.id}:${hc}`);
    const k = normQ(f.question);
    if (existingFaqKeys.has(k)) dupFaqs.push(`${f.id} dupes ${existingFaqKeys.get(k)}`);
    if (artFaqKeys.has(k)) dupFaqs.push(`${f.id} dupes ${artFaqKeys.get(k)}`);
    artFaqKeys.set(k, f.id);
  }
}
check(totalArtFaqs === 2000, `Total article FAQs === 2000 (got ${totalArtFaqs})`);
check(b4Faqs === 500, `Batch 4 new FAQs === 500 (got ${b4Faqs})`);
check(shortAnswers.length === 0, `All 2000 article FAQ answers >= 50 Han chars (short=${shortAnswers.length}: ${shortAnswers.slice(0, 5).join(', ')})`);
check(dupFaqs.length === 0, `Zero duplicate FAQs across all 2216 site+brand+article FAQs (dups=${dupFaqs.length}: ${dupFaqs.slice(0, 5).join(', ')})`);

// Cross-article 8-gram overlap across all 200 articles (19,900 pairs!)
const artGrams = articles.map((a) => ({
  id: a.id,
  bodyHan: hanCount([a.lead, ...a.takeaways, ...a.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets || [])])].join('')),
  grams: get8Grams([a.lead, ...a.takeaways, ...a.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets || [])]), ...a.faqs.map((f) => f.question + f.answer)].join(' ')),
}));
let maxPairPct = 0;
let maxPair = '';
const highPairs = [];
for (let i = 0; i < artGrams.length; i++) {
  for (let j = i + 1; j < artGrams.length; j++) {
    const A = artGrams[i];
    const B = artGrams[j];
    let hit = 0;
    for (const g of A.grams) if (B.grams.has(g)) hit++;
    const pct = Number(((hit / Math.max(1, Math.min(A.grams.size, B.grams.size))) * 100).toFixed(2));
    if (pct > maxPairPct) { maxPairPct = pct; maxPair = `${A.id} vs ${B.id}`; }
    if (pct > 10) highPairs.push({ a: A.id, b: B.id, pct });
  }
}
check(highPairs.length === 0, `Max cross-article 8-gram overlap <= 10% across all 19900 pairs (max=${maxPairPct}% on ${maxPair}, over10=${highPairs.length})`);

const types = [...new Set(articles.map((a) => a.articleType))];
const intents = [...new Set(articles.map((a) => a.searchIntent))];
const typeCounts = Object.fromEntries(types.map((t) => [t, articles.filter((a) => a.articleType === t).length]));
const avgHan = Math.round((sumHan / Math.max(1, totalArtFaqs)) * 10) / 10;
const b4AvgHan = Math.round((b4SumHan / Math.max(1, b4Faqs)) * 10) / 10;

const report = {
  status: errors.length === 0 ? 'PASS' : 'FAIL',
  generatedAt: new Date().toISOString(),
  stats: {
    articleCount: articles.length,
    batch1Count: 50,
    batch2Count: 50,
    batch3Count: 50,
    batch4Count: 50,
    remainingPlanned: 0,
    distinctTypes: types,
    typeCounts,
    distinctIntents: intents,
    totalArticleFaqs: totalArtFaqs,
    brandFaqs: bFaqs1.length + bFaqs2.length,
    siteFaqs: siteFaqs.length,
    brandPlusArticleFaqs: bFaqs1.length + bFaqs2.length + totalArtFaqs,
    batch4Faqs: b4Faqs,
    batch4MinFaqHan: b4MinHan,
    batch4AvgFaqHan: b4AvgHan,
    totalUniqueSiteWideFaqs: existingFaqKeys.size + totalArtFaqs,
    minFaqAnswerHanChars: minHan,
    avgFaqAnswerHanChars: avgHan,
    maxCrossArticleOverlapPct: maxPairPct,
    maxCrossArticlePair: maxPair,
    highPairs,
    shortAnswers,
    dupFaqs,
    bannedHits,
    metaMismatches,
    badLinks,
  },
  batch4Articles: articles.filter((a) => Number(a.id.slice(4)) >= 151).map((a) => {
    const idx = articles.indexOf(a);
    return {
      id: a.id,
      slug: a.slug,
      url: `https://jiedianku2027.top/articles/${a.slug}/`,
      title: a.title,
      articleType: a.articleType,
      typeLabel: a.typeLabel,
      searchIntent: a.searchIntent,
      bodyHanChars: artGrams[idx].bodyHan,
      faqCount: a.faqs.length,
      minFaqHan: Math.min(...a.faqs.map((f) => hanCount(f.answer))),
      relatedBrands: a.relatedBrands,
    };
  }),
  passed: ok.length,
  failed: errors.length,
  errors,
  checks: ok,
};
fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/final-200-articles-verify.json'), JSON.stringify(report, null, 2) + '\n');

const md = [
  '# Final 200 Articles & 2,216 Unique FAQs Verification — 节点库2027 (TASK 05)',
  '',
  `- Status: **${report.status}**`,
  `- Generated: ${report.generatedAt}`,
  `- Articles: **200 / 200** (Batch 1: 50, Batch 2: 50, Batch 3: 50, Batch 4: 50, Remaining: 0)`,
  `- Distinct Types: **${types.length}** (${Object.entries(typeCounts).map(([k, v]) => `${k}=${v}`).join(', ')})`,
  `- Distinct Intents: **${intents.length}** (${intents.join(', ')})`,
  `- Batch 4 New FAQs: **${b4Faqs}** (min = **${b4MinHan}**, avg = **${b4AvgHan}** Han chars)`,
  `- Brand + Article FAQs: **${report.stats.brandPlusArticleFaqs}** (200 brand + 2,000 article)`,
  `- Total Site-Wide Unique FAQs: **${report.stats.totalUniqueSiteWideFaqs}** (16 site + 200 brand + 2,000 article)`,
  `- Max Cross-Article 8-gram Overlap (19,900 pairs): **${maxPairPct}%** (${maxPair})`,
  `- Banned/Backtick Hits: **${bannedHits.length}** | Duplicate FAQs: **${dupFaqs.length}**`,
  '',
  '## 50 Batch 4 Articles (`JDK-151`–`JDK-200`)',
  '| ID | Type | Intent | Body Han | FAQs (min Han) | URL |',
  '| :--- | :--- | :--- | :---: | :---: | :--- |',
  ...report.batch4Articles.map((a) => `| ${a.id} | ${a.articleType} | ${a.searchIntent} | ${a.bodyHanChars} | ${a.faqCount} (${a.minFaqHan}) | \`/articles/${a.slug}/\` |`),
].join('\n');
fs.writeFileSync(path.resolve('qa-output/final-200-articles-verify.md'), md + '\n');

console.log(`FINAL200_VERIFY: status=${report.status} total=${articles.length} b4Faqs=${b4Faqs} brandPlusArt=${report.stats.brandPlusArticleFaqs} totalFaqs=${report.stats.totalUniqueSiteWideFaqs} b4MinHan=${b4MinHan} minHan=${minHan} avgHan=${avgHan} maxPair=${maxPairPct}% passed=${ok.length} failed=${errors.length}`);
if (errors.length > 0) {
  console.error('ERRORS:\n' + errors.slice(0, 20).map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
