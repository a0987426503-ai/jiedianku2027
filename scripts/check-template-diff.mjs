import fs from 'node:fs';
import path from 'node:path';

const HIST_ROOT = 'd:\\公司赞助';
const DIST = path.resolve('dist');

function extractVisualFeatures(dir, isLocalPreview = false) {
  const idxPath = isLocalPreview ? path.join(dir, 'index.html') : path.join(dir, 'index.html');
  if (!fs.existsSync(idxPath)) return null;
  const html = fs.readFileSync(idxPath, 'utf8');

  let css = '';
  for (const sub of ['_jdk_assets', '_astro', 'assets']) {
    const ad = path.join(dir, sub);
    if (!fs.existsSync(ad)) continue;
    for (const f of fs.readdirSync(ad)) {
      if (f.endsWith('.css')) css += fs.readFileSync(path.join(ad, f), 'utf8') + '\n';
    }
  }
  const inlineStyles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const allCss = (css + '\n' + inlineStyles).toLowerCase();

  // 1. Hex palette tokens (exclude pure white/black)
  const hexes = new Set(
    (allCss.match(/#[0-9a-f]{6}\b/g) || []).filter((h) => h !== '#ffffff' && h !== '#000000')
  );
  // 2. CSS custom property names (--prefix-name)
  const cssVars = new Set(allCss.match(/--[a-z][a-z0-9-]{2,32}/g) || []);
  // 3. CSS class tokens (skip tailwind generic utilities like flex/grid/p-4 if checking structural classes)
  const classTokens = new Set();
  for (const m of html.matchAll(/class="([^"]+)"/gi)) {
    for (const c of m[1].split(/\s+/)) {
      if (c && c.length >= 3 && !/^data-/.test(c)) classTokens.add(c);
    }
  }
  // 4. Nav link labels
  const navM = html.match(/<nav[\s\S]*?<\/nav>/i);
  const navLabels = new Set(
    navM ? [...navM[0].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean) : []
  );
  // 5. Landmark + section DOM skeleton sequence
  const bodyM = html.match(/<body[\s\S]*<\/body>/i);
  const body = bodyM ? bodyM[0] : html;
  const domBigram = new Set();
  const tags = [...body.matchAll(/<(header|nav|main|section|article|aside|footer|table|form|details)\b/gi)].map((m) => m[1].toLowerCase());
  for (let i = 0; i < tags.length - 1; i++) domBigram.add(`${tags[i]}>${tags[i + 1]}`);
  // 6. Top-level class prefixes (e.g. jdk-, tb-, jco-)
  const prefixes = new Set([...cssVars].map((v) => v.split('-').slice(0, 3).join('-')));

  return {
    hexes,
    cssVars,
    classTokens,
    navLabels,
    domBigram,
    prefixes,
    tagCount: tags.length,
    cssBytes: allCss.length,
    htmlBytes: html.length,
  };
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

const cur = extractVisualFeatures(DIST, false);
if (!cur) throw new Error('Current dist/index.html missing');

const histDirs = fs.readdirSync(HIST_ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'jiedianku2027.top' && d.name !== '新建文件夹')
  .map((d) => d.name)
  .sort();

// Weights per visual/template fingerprint dimensions (sum = 1.00)
const WEIGHTS = {
  palette: 0.25,
  cssVars: 0.25,
  classes: 0.25,
  navLabels: 0.15,
  domSkeleton: 0.10,
};

const comparisons = [];
for (const name of histDirs) {
  const distDir = path.join(HIST_ROOT, name, 'dist');
  const lpDir = path.join(HIST_ROOT, name, 'local-preview');
  const targetDir = fs.existsSync(distDir) ? distDir : fs.existsSync(lpDir) ? lpDir : null;
  if (!targetDir) continue;
  const hf = extractVisualFeatures(targetDir, !fs.existsSync(distDir));
  if (!hf) continue;

  const palette = jaccard(cur.hexes, hf.hexes);
  const cssVars = jaccard(cur.cssVars, hf.cssVars);
  const classes = jaccard(cur.classTokens, hf.classTokens);
  const navLabels = jaccard(cur.navLabels, hf.navLabels);
  const domSkeleton = jaccard(cur.domBigram, hf.domBigram);
  const score =
    palette * WEIGHTS.palette +
    cssVars * WEIGHTS.cssVars +
    classes * WEIGHTS.classes +
    navLabels * WEIGHTS.navLabels +
    domSkeleton * WEIGHTS.domSkeleton;

  comparisons.push({
    site: name,
    source: fs.existsSync(distDir) ? 'dist' : 'local-preview',
    totalPct: Number((score * 100).toFixed(2)),
    palettePct: Number((palette * 100).toFixed(2)),
    cssVarsPct: Number((cssVars * 100).toFixed(2)),
    classesPct: Number((classes * 100).toFixed(2)),
    navLabelsPct: Number((navLabels * 100).toFixed(2)),
    domSkeletonPct: Number((domSkeleton * 100).toFixed(2)),
  });
}

comparisons.sort((a, b) => b.totalPct - a.totalPct);
const maxScore = comparisons[0]?.totalPct ?? 0;
const avgScore = comparisons.reduce((a, b) => a + b.totalPct, 0) / Math.max(1, comparisons.length);
const over10 = comparisons.filter((c) => c.totalPct > 10);

const report = {
  status: over10.length === 0 ? 'PASS' : 'FAIL',
  generatedAt: new Date().toISOString(),
  thresholdPct: 10,
  formula: 'Weighted Jaccard: palette(25%) + cssVars(25%) + classTokens(25%) + navLabels(15%) + domLandmarkBigrams(10%)',
  note: 'Algorithmic DOM/CSS/token fingerprint similarity is distinct from human perceived screenshot similarity; visual side-by-side PNG inspection is performed separately.',
  historicalSitesCompared: comparisons.length,
  currentStats: {
    hexCount: cur.hexes.size,
    cssVarCount: cur.cssVars.size,
    classTokenCount: cur.classTokens.size,
    navLabels: [...cur.navLabels],
    cssBytes: cur.cssBytes,
  },
  maxSimilarityPct: maxScore,
  avgSimilarityPct: Number(avgScore.toFixed(2)),
  overThresholdCount: over10.length,
  top10: comparisons.slice(0, 10),
  allComparisons: comparisons,
};

fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/visual-diff.json'), JSON.stringify(report, null, 2));

const md = [
  '# Template & Visual Fingerprint Diff Report — 节点库2027',
  '',
  `- Status: **${report.status}**`,
  `- Generated: ${report.generatedAt}`,
  `- Threshold: **≤10%**`,
  `- Historical Sites Compared: **${comparisons.length}**`,
  `- Max Similarity: **${maxScore}%** | Avg Similarity: **${report.avgSimilarityPct}%** | Over 10%: **${over10.length}**`,
  `- Formula: ${report.formula}`,
  '',
  '> ' + report.note,
  '',
  '## Top 10 Most Similar Historical Sites',
  '| Rank | Site | Source | Total % | Palette % | CSS Vars % | Classes % | Nav % | DOM % |',
  '| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  ...report.top10.map((c, i) => `| ${i + 1} | ${c.site} | ${c.source} | **${c.totalPct}%** | ${c.palettePct}% | ${c.cssVarsPct}% | ${c.classesPct}% | ${c.navLabelsPct}% | ${c.domSkeletonPct}% |`),
].join('\n');
fs.writeFileSync(path.resolve('qa-output/visual-diff.md'), md + '\n');

console.log(`VISUAL_DIFF: status=${report.status} compared=${comparisons.length} max=${maxScore}% avg=${report.avgSimilarityPct}% over10=${over10.length}`);
if (over10.length > 0) {
  console.error('OVER 10%:', over10.map((x) => `${x.site}:${x.totalPct}%`).join(', '));
  process.exit(1);
}
