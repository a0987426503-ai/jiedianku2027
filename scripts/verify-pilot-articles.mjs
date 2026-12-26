import fs from 'node:fs';
import path from 'node:path';

const shard1 = JSON.parse(fs.readFileSync(path.resolve('src/data/articles/pilot-shard-1.json'), 'utf8'));
const shard2 = JSON.parse(fs.readFileSync(path.resolve('src/data/articles/pilot-shard-2.json'), 'utf8'));
const articles = [...shard1.articles, ...shard2.articles].sort((a, b) => a.id.localeCompare(b.id));

const siteFaqs = JSON.parse(fs.readFileSync(path.resolve('src/data/site-faqs.json'), 'utf8')).items;
const bFaqs1 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-1-10.json'), 'utf8')).items;
const bFaqs2 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-11-20.json'), 'utf8')).items;
const brands = JSON.parse(fs.readFileSync(path.resolve('src/data/brands.json'), 'utf8')).brands;
const brandSlugs = new Set(brands.map((b) => b.slug));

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

check(articles.length === 10, `Pilot article count === 10 (got ${articles.length})`);

const types = new Set(articles.map((a) => a.articleType));
const intents = new Set(articles.map((a) => a.searchIntent));
check(types.size >= 5, `Distinct article types >= 5 (got ${types.size}: ${[...types].join(', ')})`);
check(intents.size >= 4, `Distinct search intents >= 4 (got ${intents.size}: ${[...intents].join(', ')})`);

// Check unique IDs, slugs, titles, SEO titles
const ids = new Set();
const slugs = new Set();
const titles = new Set();
const seoTitles = new Set();
for (const a of articles) {
  if (ids.has(a.id)) errors.push(`Duplicate article id: ${a.id}`);
  ids.add(a.id);
  if (slugs.has(a.slug)) errors.push(`Duplicate slug: ${a.slug}`);
  slugs.add(a.slug);
  if (titles.has(a.title)) errors.push(`Duplicate title: ${a.title}`);
  titles.add(a.title);
  if (seoTitles.has(a.seoTitle)) errors.push(`Duplicate seoTitle: ${a.seoTitle}`);
  seoTitles.add(a.seoTitle);
  for (const bs of a.relatedBrands) {
    if (!brandSlugs.has(bs)) errors.push(`Unknown brand slug in ${a.id}: ${bs}`);
  }
}

// Banned words / red lines scan across all pilot article content
const BANNED = [
  '试生产', '首轮10篇', '首批试生产', '首批10篇', '批次编号', '第1批', '第2批', '第3批', '第4批',
  '分片编号', 'Shard', '内部QA', '待验收', '验收中', '草稿待发布',
  '待核实', '尚未核实', '资料缺失', '证据不足', '尚未确认', '信息不完整', '无法确认', '待验证', '内部审核中',
  '披露提示', '结算提示', '佣金回报', '八折参考额', '原价保留', '折扣计算', '仅环球梯主档显示',
  '网站地图', '站点地图', '@ace668811', 'haozevpn.jlyvipaff.com', 'PQhPFDhO',
];
const BANNED_RE = [/\b(PASS|FAIL|BLOCKED|RSS|Sitemap)\b/i, /15\s*元.*环球|环球.*15\s*元/];
const bannedHits = [];
for (const a of articles) {
  const txt = JSON.stringify(a);
  for (const w of BANNED) if (txt.includes(w)) bannedHits.push(`${a.id}:${w}`);
  for (const re of BANNED_RE) if (re.test(txt)) bannedHits.push(`${a.id}:${re.source}`);
}
check(bannedHits.length === 0, `Banned/internal/red-line hits === 0 (got ${bannedHits.length}: ${bannedHits.join(', ')})`);

// FAQ checks: 10 per article = 100 total, >= 50 Han chars each, zero duplicates across ALL 316 site+brand+article FAQs
const existingFaqKeys = new Map();
for (const f of [...siteFaqs, ...bFaqs1, ...bFaqs2]) {
  existingFaqKeys.set(normQ(f.question), f.id);
}
const pilotFaqList = [];
const pilotFaqKeys = new Map();
const shortAnswers = [];
const dupFaqs = [];
let minHan = Infinity;
let sumHan = 0;

for (const a of articles) {
  check(a.faqs.length === 10, `${a.id} has exactly 10 FAQs (got ${a.faqs.length})`);
  for (const f of a.faqs) {
    const hc = hanCount(f.answer);
    sumHan += hc;
    if (hc < minHan) minHan = hc;
    if (hc < 50) shortAnswers.push(`${f.id}:${hc}`);
    const k = normQ(f.question);
    if (existingFaqKeys.has(k)) dupFaqs.push(`${f.id} dupes existing ${existingFaqKeys.get(k)}`);
    if (pilotFaqKeys.has(k)) dupFaqs.push(`${f.id} dupes pilot ${pilotFaqKeys.get(k)}`);
    pilotFaqKeys.set(k, f.id);
    pilotFaqList.push({ articleId: a.id, articleSlug: a.slug, faqId: f.id, question: f.question, answerHanChars: hc });
  }
}
check(pilotFaqList.length === 100, `Total pilot FAQs === 100 (got ${pilotFaqList.length})`);
check(shortAnswers.length === 0, `All 100 FAQ answers >= 50 Han chars (short=${shortAnswers.length})`);
check(dupFaqs.length === 0, `Zero FAQ duplicates across all 316 site+brand+pilot FAQs (dups=${dupFaqs.length})`);

// Intra-pilot cross-article 8-gram overlap check
const articleTexts = articles.map((a) => ({
  id: a.id,
  slug: a.slug,
  grams: get8Grams([a.lead, ...a.takeaways, ...a.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets || [])]), ...a.faqs.map((f) => f.question + f.answer)].join(' ')),
  bodyHan: hanCount([a.lead, ...a.takeaways, ...a.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets || [])])].join('')),
}));
let maxPairPct = 0;
let maxPair = '';
const pairMatrix = [];
for (let i = 0; i < articleTexts.length; i++) {
  for (let j = i + 1; j < articleTexts.length; j++) {
    const A = articleTexts[i];
    const B = articleTexts[j];
    let hit = 0;
    for (const g of A.grams) if (B.grams.has(g)) hit++;
    const pct = Number(((hit / Math.max(1, Math.min(A.grams.size, B.grams.size))) * 100).toFixed(2));
    pairMatrix.push({ a: A.id, b: B.id, sharedGrams: hit, overlapPct: pct });
    if (pct > maxPairPct) {
      maxPairPct = pct;
      maxPair = `${A.id} vs ${B.id}`;
    }
  }
}
check(maxPairPct <= 10, `Max cross-article 8-gram overlap <= 10% (got ${maxPairPct}% on ${maxPair})`);

const avgHan = Math.round((sumHan / Math.max(1, pilotFaqList.length)) * 10) / 10;
const report = {
  status: errors.length === 0 ? 'PASS' : 'FAIL',
  generatedAt: new Date().toISOString(),
  stats: {
    articleCount: articles.length,
    distinctTypes: [...types],
    distinctIntents: [...intents],
    totalPilotFaqs: pilotFaqList.length,
    totalUniqueSiteWideFaqs: existingFaqKeys.size + pilotFaqList.length,
    minFaqAnswerHanChars: minHan,
    avgFaqAnswerHanChars: avgHan,
    maxCrossArticleOverlapPct: maxPairPct,
    maxCrossArticlePair: maxPair,
    shortAnswers,
    dupFaqs,
    bannedHits,
  },
  articles: articles.map((a, idx) => ({
    id: a.id,
    slug: a.slug,
    url: `https://jiedianku2027.top/articles/${a.slug}/`,
    title: a.title,
    articleType: a.articleType,
    typeLabel: a.typeLabel,
    searchIntent: a.searchIntent,
    bodyHanChars: articleTexts[idx].bodyHan,
    faqCount: a.faqs.length,
    minFaqHan: Math.min(...a.faqs.map((f) => hanCount(f.answer))),
    relatedBrands: a.relatedBrands,
  })),
  topCrossArticlePairs: pairMatrix.sort((a, b) => b.overlapPct - a.overlapPct).slice(0, 10),
  faqs: pilotFaqList,
  passed: ok.length,
  failed: errors.length,
  errors,
  checks: ok,
};

fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/pilot-articles-verify.json'), JSON.stringify(report, null, 2) + '\n');

const md = [
  '# Pilot 10 Articles & 100 FAQs Verification Report — 节点库2027',
  '',
  `- Status: **${report.status}**`,
  `- Generated: ${report.generatedAt}`,
  `- Articles: **${report.stats.articleCount}** | Types: **${report.stats.distinctTypes.length}** (${report.stats.distinctTypes.join(', ')}) | Intents: **${report.stats.distinctIntents.length}** (${report.stats.distinctIntents.join(', ')})`,
  `- Pilot FAQs: **${report.stats.totalPilotFaqs}** | Total Site-Wide Unique FAQs: **${report.stats.totalUniqueSiteWideFaqs}**`,
  `- FAQ Answer Han Chars: min = **${minHan}**, avg = **${avgHan}** (threshold ≥ 50)`,
  `- Max Cross-Article 8-gram Overlap: **${maxPairPct}%** (${maxPair})`,
  `- Banned / Red-Line Hits: **${bannedHits.length}** | Duplicate FAQs: **${dupFaqs.length}**`,
  '',
  '## 10 Pilot Articles',
  '| ID | Type | Intent | Body Han | FAQs (min Han) | URL |',
  '| :--- | :--- | :--- | :---: | :---: | :--- |',
  ...report.articles.map((a) => `| ${a.id} | ${a.articleType} | ${a.searchIntent} | ${a.bodyHanChars} | ${a.faqCount} (${a.minFaqHan}) | \`/articles/${a.slug}/\` |`),
].join('\n');
fs.writeFileSync(path.resolve('qa-output/pilot-articles-verify.md'), md + '\n');

console.log(`PILOT_VERIFY: status=${report.status} articles=${articles.length} types=${types.size} intents=${intents.size} faqs=${pilotFaqList.length} minHan=${minHan} avgHan=${avgHan} maxPair=${maxPairPct}% passed=${ok.length} failed=${errors.length}`);
if (errors.length > 0) {
  console.error('ERRORS:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
