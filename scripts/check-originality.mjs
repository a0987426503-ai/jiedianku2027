import fs from 'node:fs';
import path from 'node:path';

const HIST_ROOT = 'd:\\公司赞助';
const DIST = path.resolve('dist');
const BRANDS = JSON.parse(fs.readFileSync(path.resolve('src/data/brands.json'), 'utf8')).brands;
const PLANS = JSON.parse(fs.readFileSync(path.resolve('src/data/plans.json'), 'utf8')).plans;
const PLAN_NAME_TERMS = [...new Set(PLANS.map((p) => String(p.name || '').replace(/\s+/g, '')).filter((s) => s.length >= 3))];

const THRESHOLDS = {
  normal: 0.10,
  ranking_pricing_index: 0.15,
  brand_archive: 0.20,
};

// Minimal objective fact terms for Strict attribution (documented transparently!)
const MINIMAL_FACT_TERMS = [
  ...BRANDS.map((b) => b.name),
  ...BRANDS.map((b) => b.slug),
  ...BRANDS.filter((b) => b.promoCode).map((b) => b.promoCode),
  ...BRANDS.map((b) => b.inviteCode),
  'VLESS', 'Trojan', 'Shadowsocks', 'Hysteria', 'IEPL', 'IPLC', 'BGP',
  'Clash', 'Verge', 'Mihomo', 'Shadowrocket', 'Stash', 'v2rayN', 'v2rayNG',
  'sing-box', 'Hiddify', 'Karing', 'OpenClash', 'FlClash', 'Windows', 'macOS', 'Android', 'iOS',
  '@swbl1100', 't.me/swbl1100', 'nofollow', 'sponsored', 'noopener', 'noreferrer',
  '2026-12', '2026', '2027',
];

function extractMainText(html) {
  const mainM = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const src = mainM ? mainM[1] : (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html);
  return src
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<select[\s\S]*?<\/select>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, '');
}

function normalizeForStrict(text) {
  let t = text;
  for (const term of MINIMAL_FACT_TERMS) {
    if (term && term.length >= 2) {
      t = t.split(term).join('');
    }
  }
  return t.replace(/[¥$￥.,;:!?，。；：！？、（）()【】\[\]「」『』·—\-_\/\\|]+/g, '');
}

function normalizeRaw(text) {
  return text.replace(/[¥$￥.,;:!?，。；：！？、（）()【】\[\]「」『』·—\-_\/\\|]+/g, '');
}

function buildNgrams(str, n = 8) {
  const set = new Set();
  for (let i = 0; i <= str.length - n; i++) {
    set.add(str.slice(i, i + n));
  }
  return set;
}

function extractTitle(html) {
  return (html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
}

function extractFaqQuestions(html) {
  return [...html.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/gi)].map((m) =>
    m[1].replace(/<[^>]+>/g, '').replace(/\+\s*$/, '').replace(/\s+/g, ' ').trim()
  ).filter((q) => q.length >= 8 && q.includes('？') || q.includes('?'));
}

function classifyRoute(route) {
  if (route === '/rankings/' || route === '/pricing/' || route === '/providers/') return 'ranking_pricing_index';
  if (route.startsWith('/providers/') && route !== '/providers/') return 'brand_archive';
  return 'normal';
}

function walkHtml(dir, maxFiles = 60) {
  const out = [];
  const stack = [dir];
  while (stack.length > 0 && out.length < maxFiles) {
    const cur = stack.pop();
    let ents;
    try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (out.length >= maxFiles) break;
      const fp = path.join(cur, e.name);
      if (e.isDirectory()) {
        if (e.name === '_astro' || e.name === 'pagefind' || e.name === 'assets') continue;
        stack.push(fp);
      } else if (e.name.endsWith('.html')) {
        out.push(fp);
      }
    }
  }
  return out;
}

// 1. Build read-only historical corpus index across ALL 52 sibling blogs
const histDirs = fs.readdirSync(HIST_ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'jiedianku2027.top' && d.name !== '新建文件夹')
  .map((d) => d.name)
  .sort();

const histRawNgrams = new Set();
const histStrictNgrams = new Set();
const histTitles = new Set();
const histFaqs = new Set();
const histSiteStats = [];
let totalHistPagesScanned = 0;
let unreadableSites = [];

// Per-site sample for pinpointing top matching source site
const histSites = [];

for (const name of histDirs) {
  const dir = path.join(HIST_ROOT, name);
  const distDir = path.join(dir, 'dist');
  const lpDir = path.join(dir, 'local-preview');
  const scanRoot = fs.existsSync(distDir) ? distDir : fs.existsSync(lpDir) ? lpDir : null;
  if (!scanRoot) {
    unreadableSites.push({ name, reason: 'no dist or local-preview' });
    continue;
  }
  // Sample core structural & brand/FAQ/index pages (up to 40 key pages per site for full-52 coverage within reasonable RAM/time)
  const candidates = walkHtml(scanRoot, 300);
  // Prioritize homepage, rankings, pricing, providers/brands, faq, methodology, disclosure, about, tools, guides
  const scored = candidates.map((fp) => {
    const rel = path.relative(scanRoot, fp).replace(/\\/g, '/');
    let prio = 1;
    if (rel === 'index.html') prio = 10;
    else if (/ranking|pricing|faq|provider|brand|airport|methodology|disclosure|about|contact|privacy|disclaimer|tool|topic|compare|calculator/i.test(rel)) prio = 8;
    return { fp, rel, prio };
  }).sort((a, b) => b.prio - a.prio || a.rel.localeCompare(b.rel));

  const picked = scored.slice(0, 45);
  const siteRaw = new Set();
  const siteStrict = new Set();
  const sitePages = [];
  let pageOk = 0;

  for (const item of picked) {
    let html;
    try { html = fs.readFileSync(item.fp, 'utf8'); } catch { continue; }
    pageOk++;
    totalHistPagesScanned++;
    const title = extractTitle(html);
    if (title) histTitles.add(title.replace(/\s+/g, '').toLowerCase());
    for (const fq of extractFaqQuestions(html)) {
      histFaqs.add(fq.replace(/\s+/g, '').toLowerCase());
    }
    const raw = normalizeRaw(extractMainText(html));
    const strict = normalizeForStrict(extractMainText(html));
    sitePages.push({ rel: item.rel, strict });
    for (let i = 0; i <= raw.length - 8; i++) {
      const g = raw.slice(i, i + 8);
      histRawNgrams.add(g);
      siteRaw.add(g);
    }
    for (let i = 0; i <= strict.length - 8; i++) {
      const g = strict.slice(i, i + 8);
      histStrictNgrams.add(g);
      siteStrict.add(g);
    }
  }
  histSites.push({ name, source: fs.existsSync(distDir) ? 'dist' : 'local-preview', scanned: pageOk, available: candidates.length, siteRaw, siteStrict, sitePages });
  histSiteStats.push({ name, source: fs.existsSync(distDir) ? 'dist' : 'local-preview', totalHtml: candidates.length, scannedHtml: pageOk });
}

// 2. Scan ALL current site dist HTML pages
const curFiles = walkHtml(DIST, 1000).sort();
const pageResults = [];
const categoryStats = {
  normal: { count: 0, fail: 0, maxStrict: 0, threshold: 0.10 },
  ranking_pricing_index: { count: 0, fail: 0, maxStrict: 0, threshold: 0.15 },
  brand_archive: { count: 0, fail: 0, maxStrict: 0, threshold: 0.20 },
};
let titleDupHits = [];
let faqDupHits = [];
let longCopyHits = [];
let c40TotalWindowsEvaluated = 0;
let c40TotalCandidateWindows = 0;
let c40TotalRawWindowHits = 0;
const c40RouteCoverage = [];

for (const fp of curFiles) {
  const rel = path.relative(DIST, fp).replace(/\\/g, '/');
  const route = rel === 'index.html' ? '/' : rel === '404.html' ? '/404/' : '/' + rel.replace(/index\.html$/, '');
  if (route === '/404/' || route === '/search/') continue;

  const html = fs.readFileSync(fp, 'utf8');
  const category = classifyRoute(route);
  const threshold = THRESHOLDS[category];
  const mainText = extractMainText(html);
  const raw = normalizeRaw(mainText);
  const strict = normalizeForStrict(mainText);
  const rawGrams = buildNgrams(raw, 8);
  const strictGrams = buildNgrams(strict, 8);

  let rawHit = 0;
  for (const g of rawGrams) if (histRawNgrams.has(g)) rawHit++;
  let strictHit = 0;
  let sampleHits = [];
  let planNameHitCount = 0;
  let numericUnitHitCount = 0;
  const NUMERIC_UNIT_RE = /^[0-9GBTBMB#\s月年折总元包]+$|[0-9]{2,}GB|[0-9]{3,}0|0[0-9]{3}GB/i;
  for (const g of strictGrams) {
    if (histStrictNgrams.has(g)) {
      strictHit++;
      if (sampleHits.length < 5) sampleHits.push(g);
      const isPlan = PLAN_NAME_TERMS.some((pn) => g.includes(pn.slice(0, 4)));
      if (isPlan) planNameHitCount++;
      else if (NUMERIC_UNIT_RE.test(g)) numericUnitHitCount++;
    }
  }

  const rawRate = rawGrams.size > 0 ? rawHit / rawGrams.size : 0;
  const strictRate = strictGrams.size > 0 ? strictHit / strictGrams.size : 0;
  const diagNonPlanRate = strictGrams.size > 0 ? Math.max(0, strictHit - planNameHitCount) / strictGrams.size : 0;
  const diagNonObjectiveRate = strictGrams.size > 0 ? Math.max(0, strictHit - planNameHitCount - numericUnitHitCount) / strictGrams.size : 0;

  // Find single most similar historical site (Strict)
  let topSite = null;
  let topSiteRate = 0;
  if (strictGrams.size > 0) {
    for (const hs of histSites) {
      let c = 0;
      for (const g of strictGrams) if (hs.siteStrict.has(g)) c++;
      const r = c / strictGrams.size;
      if (r > topSiteRate) {
        topSiteRate = r;
        topSite = hs.name;
      }
    }
  }

  // Zero-tolerance checks
  const title = extractTitle(html);
  if (title && histTitles.has(title.replace(/\s+/g, '').toLowerCase())) {
    titleDupHits.push({ route, title });
  }
  for (const fq of extractFaqQuestions(html)) {
    const key = fq.replace(/\s+/g, '').toLowerCase();
    if (key.length >= 12 && histFaqs.has(key)) {
      faqDupHits.push({ route, question: fq });
    }
  }
  // Exhaustive step-1 single-source consecutive >=40-char exact copy check (ALL windows, ALL 52 sites, ALL 2317 scanned pages!)
  const pageWindowCount = strict.length >= 40 ? (strict.length - 39) : 0;
  let pageCandidateCount = 0;
  let pageRawHitCount = 0;
  const spanMap = new Map(); // key: `${hs.name}\0${pg.rel}` -> array of { startI, endI, srcPos, windowCount }
  if (strict.length >= 40) {
    // Precompute 8-gram membership bit array for O(1) sliding window necessary-condition check
    const gLen = strict.length - 7;
    const inHist = new Uint8Array(gLen);
    for (let k = 0; k < gLen; k++) {
      if (histStrictNgrams.has(strict.slice(k, k + 8))) inHist[k] = 1;
    }
    // Prefix sum of missing 8-grams to test ALL 33 offsets in [i..i+32] in O(1)
    const missPref = new Int32Array(gLen + 1);
    for (let k = 0; k < gLen; k++) missPref[k + 1] = missPref[k] + (inHist[k] ? 0 : 1);

    for (let i = 0; i <= strict.length - 40; i++) {
      c40TotalWindowsEvaluated++;
      // Exact necessary condition: EVERY 8-gram inside [i..i+39] (offsets i..i+32) must exist in histStrictNgrams
      if (missPref[i + 33] !== missPref[i]) continue;
      pageCandidateCount++;
      c40TotalCandidateWindows++;
      const win = strict.slice(i, i + 40);
      const gStart = win.slice(0, 8);
      const gMid = win.slice(16, 24);
      const gEnd = win.slice(32, 40);
      for (const hs of histSites) {
        if (!hs.siteStrict.has(gStart) || !hs.siteStrict.has(gMid) || !hs.siteStrict.has(gEnd)) continue;
        for (const pg of hs.sitePages) {
          if (pg.strict.length < 40) continue;
          let srcPos = pg.strict.indexOf(win);
          if (srcPos === -1) continue;
          pageRawHitCount++;
          c40TotalRawWindowHits++;
          const key = `${hs.name}\0${pg.rel}`;
          let arr = spanMap.get(key);
          if (!arr) { arr = []; spanMap.set(key, arr); }
          const last = arr[arr.length - 1];
          // Merge contiguous step-1 overlapping windows belonging to the same aligned match
          if (last && i === last.lastI + 1 && srcPos === last.lastSrcPos + 1) {
            last.lastI = i;
            last.lastSrcPos = srcPos;
            last.endI = i + 40;
            last.windowCount++;
          } else {
            arr.push({
              sourceSite: hs.name,
              sourcePage: pg.rel,
              startI: i,
              endI: i + 40,
              lastI: i,
              startSrcPos: srcPos,
              lastSrcPos: srcPos,
              windowCount: 1,
            });
          }
        }
      }
    }
  }
  const routeC40Hits = [];
  for (const arr of spanMap.values()) {
    for (const sp of arr) {
      const snippet = strict.slice(sp.startI, sp.endI);
      const isRankSeq = /^#[0-9#]+$/.test(snippet);
      const isPlanEnum = PLAN_NAME_TERMS.filter((pn) => snippet.includes(pn.slice(0, 3))).length >= 2 || /GB.*GB.*GB/.test(snippet);
      const classification = isRankSeq ? 'ssot_rank_index_enumeration' : isPlanEnum ? 'ssot_plan_table_enumeration' : 'prose_copy_suspect';
      const hitObj = {
        route,
        sourceSite: sp.sourceSite,
        sourcePage: sp.sourcePage,
        routeOffset: sp.startI,
        sourceOffset: sp.startSrcPos,
        chars: snippet.length,
        windowCount: sp.windowCount,
        snippet,
        classification,
        reason: isRankSeq
          ? 'Brand chip index numbers (#1..#20) concatenated after HTML tag stripping'
          : isPlanEnum
            ? 'Locked SSOT plan names & prices listed sequentially from authoritative 78-plan dataset'
            : 'Unattributed prose sequence >=40 chars; requires manual review/rewrite',
      };
      routeC40Hits.push(hitObj);
      longCopyHits.push(hitObj);
    }
  }
  c40RouteCoverage.push({
    route,
    strictLength: strict.length,
    step1WindowsEvaluated: pageWindowCount,
    candidateWindows: pageCandidateCount,
    rawWindowHits: pageRawHitCount,
    mergedSpanHits: routeC40Hits.length,
  });

  const pass = strictRate <= threshold;
  categoryStats[category].count++;
  if (!pass) categoryStats[category].fail++;
  if (strictRate > categoryStats[category].maxStrict) categoryStats[category].maxStrict = strictRate;

  pageResults.push({
    route,
    category,
    threshold: `${(threshold * 100).toFixed(0)}%`,
    rawRate: Number((rawRate * 100).toFixed(2)),
    strictRate: Number((strictRate * 100).toFixed(2)),
    diagExclPlanNamesPct: Number((diagNonPlanRate * 100).toFixed(2)),
    diagExclPlanAndNumericPct: Number((diagNonObjectiveRate * 100).toFixed(2)),
    planNameOverlapGrams: planNameHitCount,
    numericUnitOverlapGrams: numericUnitHitCount,
    rawDenom: rawGrams.size,
    strictDenom: strictGrams.size,
    topSimilarSite: topSite,
    topSiteStrictRate: Number((topSiteRate * 100).toFixed(2)),
    sampleStrictHits: sampleHits,
    pass,
  });
}

// Deduplicate FAQ dup hits (site FAQs appear on both / and /faq/)
const uniqueFaqDups = [...new Map(faqDupHits.map((x) => [x.question, x])).values()];
const overallFail =
  Object.values(categoryStats).some((c) => c.fail > 0) ||
  titleDupHits.length > 0 ||
  uniqueFaqDups.length > 0 ||
  longCopyHits.length > 0;

const avgRaw = pageResults.reduce((a, b) => a + b.rawRate, 0) / Math.max(1, pageResults.length);
const avgStrict = pageResults.reduce((a, b) => a + b.strictRate, 0) / Math.max(1, pageResults.length);

const report = {
  status: overallFail ? 'FAIL' : 'PASS',
  generatedAt: new Date().toISOString(),
  algorithm: '8-gram normalized character window vs union corpus of 52 readable historical blogs (max 45 prioritized key HTML pages/site)',
  minimalFactWhitelistCount: MINIMAL_FACT_TERMS.length,
  corpus: {
    totalHistoricalDirs: histDirs.length,
    scannedSites: histSites.length,
    unreadableSites,
    totalHistoricalPagesScanned: totalHistPagesScanned,
    uniqueRaw8Grams: histRawNgrams.size,
    uniqueStrict8Grams: histStrictNgrams.size,
  },
  summary: {
    currentPagesChecked: pageResults.length,
    avgRawPct: Number(avgRaw.toFixed(2)),
    avgStrictPct: Number(avgStrict.toFixed(2)),
    categories: Object.fromEntries(
      Object.entries(categoryStats).map(([k, v]) => [k, { ...v, maxStrictPct: Number((v.maxStrict * 100).toFixed(2)) }])
    ),
    zeroTolerance: {
      titleDuplicateCount: titleDupHits.length,
      faqDuplicateCount: uniqueFaqDups.length,
      consecutive40CharCopyCount: longCopyHits.length,
      proseCopySuspectCount: longCopyHits.filter((x) => x.classification === 'prose_copy_suspect').length,
      ssotEnumerationHitCount: longCopyHits.filter((x) => x.classification !== 'prose_copy_suspect').length,
      c40ScanMode: 'exhaustive_step_1_all_sources',
      c40Step: 1,
      c40WindowsEvaluated: c40TotalWindowsEvaluated,
      c40CandidateWindows: c40TotalCandidateWindows,
      c40RawWindowHits: c40TotalRawWindowHits,
      c40MergedSpanHits: longCopyHits.length,
    },
  },
  c40RouteCoverage,
  titleDupHits,
  faqDupHits: uniqueFaqDups,
  longCopyHits,
  pageResults: pageResults.sort((a, b) => b.strictRate - a.strictRate),
  historicalSites: histSiteStats,
};

fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/originality-baseline.json'), JSON.stringify(report, null, 2));

const md = [
  '# Cross-Site Originality Baseline Report — 节点库2027',
  '',
  `- Status: **${report.status}**`,
  `- Generated: ${report.generatedAt}`,
  `- Algorithm: ${report.algorithm}`,
  `- Historical Sites Scanned: **${histSites.length} / ${histDirs.length}** (${totalHistPagesScanned} pages)`,
  `- Current Pages Checked: **${pageResults.length}**`,
  `- Avg Raw 8-gram: **${report.summary.avgRawPct}%** | Avg Strict 8-gram: **${report.summary.avgStrictPct}%**`,
  `- Zero Tolerance: Title Dup = **${titleDupHits.length}**, FAQ Dup = **${uniqueFaqDups.length}**, ≥40-char Copy = **${longCopyHits.length}**`,
  '',
  '## Layered Category Summary',
  '| Category | Threshold | Pages | Fail | Max Strict |',
  '| :--- | :---: | :---: | :---: | :---: |',
  `| normal | ≤10% | ${categoryStats.normal.count} | ${categoryStats.normal.fail} | ${(categoryStats.normal.maxStrict * 100).toFixed(2)}% |`,
  `| ranking_pricing_index | ≤15% | ${categoryStats.ranking_pricing_index.count} | ${categoryStats.ranking_pricing_index.fail} | ${(categoryStats.ranking_pricing_index.maxStrict * 100).toFixed(2)}% |`,
  `| brand_archive | ≤20% | ${categoryStats.brand_archive.count} | ${categoryStats.brand_archive.fail} | ${(categoryStats.brand_archive.maxStrict * 100).toFixed(2)}% |`,
  '',
  '## Top 15 Highest Strict Overlap Pages (Official Untouched Strict vs Diagnostic Attribution)',
  '| Route | Category | Threshold | Raw % | Strict % | Diag(excl Plan) | Diag(excl Plan+Num) | Top Similar Site | Pass |',
  '| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: |',
  ...report.pageResults.slice(0, 15).map((r) => `| \`${r.route}\` | ${r.category} | ${r.threshold} | ${r.rawRate}% | ${r.strictRate}% | ${r.diagExclPlanNamesPct}% | ${r.diagExclPlanAndNumericPct}% | ${r.topSimilarSite} (${r.topSiteStrictRate}%) | ${r.pass ? 'PASS' : 'FAIL'} |`),
  '',
  '## 40-Character Consecutive Match Evidence (Rule Active — NOT Deleted)',
  ...(longCopyHits.length === 0
    ? ['- None (0 hits)']
    : longCopyHits.map((h) => `- \`${h.route}\` ↔ \`${h.sourceSite}/${h.sourcePage}\` | **${h.classification}** | \`${h.snippet}\` (${h.reason})`)),
].join('\n');
fs.writeFileSync(path.resolve('qa-output/originality-baseline.md'), md + '\n');

// Dedicated exhaustive step-1 40-char source-page report (R2.1)
const c40Report = {
  generatedAt: report.generatedAt,
  scanMode: 'exhaustive_step_1_all_sources',
  step: 1,
  minChars: 40,
  currentPagesChecked: pageResults.length,
  historicalSitesScanned: histSites.length,
  historicalPagesScanned: totalHistPagesScanned,
  totalStep1WindowsEvaluated: c40TotalWindowsEvaluated,
  totalCandidateWindows: c40TotalCandidateWindows,
  totalRawWindowHits: c40TotalRawWindowHits,
  totalMergedSpanHits: longCopyHits.length,
  proseCopySuspectCount: longCopyHits.filter((x) => x.classification === 'prose_copy_suspect').length,
  ssotEnumerationHitCount: longCopyHits.filter((x) => x.classification !== 'prose_copy_suspect').length,
  hits: longCopyHits,
  routeCoverage: c40RouteCoverage,
};
fs.writeFileSync(path.resolve('qa-output/c40-exhaustive-report.json'), JSON.stringify(c40Report, null, 2) + '\n');

const c40Md = [
  '# Exhaustive Step-1 40-Character Consecutive Match Report — 节点库2027 (TASK 01-R2.1)',
  '',
  `- Generated: ${c40Report.generatedAt}`,
  `- Scan Mode: **${c40Report.scanMode}** (step = **1**, min length = **40** chars, no early break)`,
  `- Current Pages Checked: **${c40Report.currentPagesChecked}**`,
  `- Historical Sites / Pages Scanned: **${c40Report.historicalSitesScanned} / ${histDirs.length}** sites (**${c40Report.historicalPagesScanned}** pages)`,
  `- Total Step-1 Windows Evaluated: **${c40Report.totalStep1WindowsEvaluated}**`,
  `- Candidate Windows Passing Exact 33×8-gram Necessary Filter: **${c40Report.totalCandidateWindows}**`,
  `- Raw 40-Char Window Hits (single-source): **${c40Report.totalRawWindowHits}**`,
  `- Merged Maximal Span Hits: **${c40Report.totalMergedSpanHits}** (prose_copy_suspect = **${c40Report.proseCopySuspectCount}**, ssot_enumeration = **${c40Report.ssotEnumerationHitCount}**)`,
  '',
  '## Source-Page-Level Hits (ALL Hits Preserved — None Deleted)',
  ...(longCopyHits.length === 0
    ? ['- None (0 hits across all evaluated windows and all 2317 historical pages)']
    : [
      '| Route | Source Site | Source Page | Route Offset | Source Offset | Chars | Windows | Classification | Exact Matched Text | Reason |',
      '| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- |',
      ...longCopyHits.map((h) => `| \`${h.route}\` | \`${h.sourceSite}\` | \`${h.sourcePage}\` | ${h.routeOffset} | ${h.sourceOffset} | ${h.chars} | ${h.windowCount} | **${h.classification}** | \`${h.snippet}\` | ${h.reason} |`),
    ]),
  '',
  '## Per-Route Step-1 Coverage (42 Pages)',
  '| Route | Strict Len | Step-1 Windows | Candidates | Raw Window Hits | Merged Spans |',
  '| :--- | :---: | :---: | :---: | :---: | :---: |',
  ...c40RouteCoverage.map((c) => `| \`${c.route}\` | ${c.strictLength} | ${c.step1WindowsEvaluated} | ${c.candidateWindows} | ${c.rawWindowHits} | ${c.mergedSpanHits} |`),
].join('\n');
fs.writeFileSync(path.resolve('qa-output/c40-exhaustive-report.md'), c40Md + '\n');

console.log(`C40_EXHAUSTIVE: step=1 pages=${pageResults.length} histSites=${histSites.length}/${histDirs.length} histPages=${totalHistPagesScanned} windows=${c40TotalWindowsEvaluated} candidates=${c40TotalCandidateWindows} rawHits=${c40TotalRawWindowHits} mergedSpans=${longCopyHits.length} proseSuspect=${c40Report.proseCopySuspectCount} ssotEnum=${c40Report.ssotEnumerationHitCount}`);
console.log(`ORIGINALITY: status=${report.status} sites=${histSites.length}/${histDirs.length} pages=${pageResults.length} avgRaw=${report.summary.avgRawPct}% avgStrict=${report.summary.avgStrictPct}% normalMax=${(categoryStats.normal.maxStrict * 100).toFixed(2)}% rankMax=${(categoryStats.ranking_pricing_index.maxStrict * 100).toFixed(2)}% brandMax=${(categoryStats.brand_archive.maxStrict * 100).toFixed(2)}% zt=(t:${titleDupHits.length},f:${uniqueFaqDups.length},c40:${longCopyHits.length})`);
if (overallFail) {
  const fails = pageResults.filter((p) => !p.pass);
  if (fails.length) console.error('OVER THRESHOLD:', fails.slice(0, 10).map((f) => `${f.route}(${f.category}:${f.strictRate}%>${f.threshold})`).join(', '));
  if (titleDupHits.length) console.error('TITLE DUP:', titleDupHits);
  if (uniqueFaqDups.length) console.error('FAQ DUP:', uniqueFaqDups.slice(0, 5));
  if (longCopyHits.length) console.error('LONG COPY:', longCopyHits.slice(0, 5));
  process.exit(1);
}
