import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const ORIGIN = 'https://jiedianku2027.top';
const errors = [];
const warnings = [];
const ok = [];

function check(cond, msg) {
  if (cond) ok.push(msg);
  else errors.push(msg);
}

function walkHtml(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkHtml(fp));
    else if (ent.name.endsWith('.html')) out.push(fp);
  }
  return out;
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function fileToRoute(fp) {
  const rel = path.relative(DIST, fp).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel;
}

const htmlFiles = walkHtml(DIST).sort();
check(htmlFiles.length >= 30, `Built static HTML count >= 30 (got ${htmlFiles.length})`);

const allRoutes = new Set(htmlFiles.map(fileToRoute));
const indexableUrls = new Set();
const titles = new Map();
const h1Audit = [];
const urlMapping = [];
const internalLinkTargets = new Map();
const brokenLinks = [];
const rssSitemapHits = [];
const internalProdHits = [];
const bannedWordHits = [];
const oldTgHits = [];
const tgOkPages = [];
const brandTopicNavHits = [];
const loudBoxHits = [];
const sensitiveHits = [];
const faqPageChecks = [];
const oldLinkHits = [];

const INTERNAL_PROD_TERMS = [
  '试生产', '首轮10篇', '首批试生产', '首批10篇', '批次编号', '第1批', '第2批', '第3批', '第4批',
  '分片编号', 'Shard', '内部QA', '待验收', '验收中', '草稿待发布',
];
const NEGATIVE_AUDIT_WORDS = [
  '待核实', '尚未核实', '资料缺失', '证据不足', '尚未确认', '信息不完整', '无法确认', '待验证', '内部审核中',
];
const LOUD_COMMERCIAL_WORDS = [
  '披露提示', '结算提示', '佣金回报', '八折参考额', '原价保留', '折扣计算', '仅环球梯主档显示',
];
const SENSITIVE_PATTERNS = [
  /d:\\公司赞助/i,
  /C:\\Users\\Administrator/i,
  /http:\/\/localhost/i,
  /127\.0\.0\.1/,
  /OPENAI_API_KEY|ANTHROPIC_API_KEY|CLOUDFLARE_API_TOKEN|BEGIN PRIVATE KEY/i,
  /jichangcc2027\.click|tizijiasu2027\.top|jichangjiasu2027\.homes|2027tizibang\.top|kexuetizi2027\.click/i,
];

const brandsJson = JSON.parse(fs.readFileSync(path.resolve('src/data/brands.json'), 'utf8'));
const exactAffiliateUrls = Object.fromEntries(brandsJson.brands.map((b) => [b.slug, b.affiliateUrl]));
let affiliateHrefCount = 0;
let affiliateAttrErrors = 0;

for (const fp of htmlFiles) {
  const route = fileToRoute(fp);
  const fullUrl = `${ORIGIN}${route}`;
  const html = fs.readFileSync(fp, 'utf8');
  const rel = path.relative(DIST, fp).replace(/\\/g, '/');

  // Robots & Canonical & Title
  const robotsM = html.match(/<meta\s+name="robots"\s+content="([^"]+)"/i);
  const robots = robotsM ? robotsM[1] : '';
  const isNoindex = robots.includes('noindex') || route === '/404/';
  const canonM = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
  const canonical = canonM ? canonM[1] : '';
  const titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleM ? titleM[1].trim() : '';

  if (!isNoindex) {
    indexableUrls.add(fullUrl);
    if (canonical !== fullUrl) errors.push(`Canonical mismatch on ${route}: got "${canonical}", want "${fullUrl}"`);
    if (titles.has(title)) errors.push(`Duplicate <title> on ${route} & ${titles.get(title)}: "${title}"`);
    else titles.set(title, route);
  }
  if (!title) errors.push(`Empty <title> on ${route}`);

  // H1 check
  const h1Matches = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  const h1Text = h1Matches[0] ? stripTags(h1Matches[0][1]) : '';
  h1Audit.push({ route, title, h1Count: h1Matches.length, h1Text, canonical, robots, indexable: !isNoindex });
  if (h1Matches.length !== 1 || !h1Text) {
    errors.push(`H1 violation on ${route}: count=${h1Matches.length}, text="${h1Text}"`);
  }

  urlMapping.push({ route, url: fullUrl, canonical, robots, indexable: !isNoindex, title, h1: h1Text });

  // RSS / Sitemap visible check (strip <head> first so robots/canonical don't count)
  const bodyM = html.match(/<body[\s\S]*<\/body>/i);
  const bodyHtml = bodyM ? bodyM[0] : html;
  const bodyText = stripTags(bodyHtml);
  if (/\bRSS\b|RSS\s*订阅|RSS\s*Feed|\bSitemap\b|网站地图|站点地图/i.test(bodyText)) {
    rssSitemapHits.push(rel);
  }
  if (/href="[^"]*(rss\.xml|sitemap)/i.test(bodyHtml)) {
    rssSitemapHits.push(`${rel}#href`);
  }

  // Telegram check
  if (bodyText.includes('@ace668811') || bodyHtml.includes('ace668811')) oldTgHits.push(rel);
  if (bodyHtml.includes('https://t.me/swbl1100') && bodyText.includes('@swbl1100')) tgOkPages.push(rel);

  // Header & Footer nav brand-topic ban
  const headerM = bodyHtml.match(/<header[\s\S]*?<\/header>/i);
  const footerM = bodyHtml.match(/<footer[\s\S]*?<\/footer>/i);
  const navText = stripTags((headerM?.[0] || '') + ' ' + (footerM?.[0] || ''));
  if (/环球梯专题|环球梯专栏|环球梯专区|环球梯推荐中心/.test(navText)) brandTopicNavHits.push(rel);

  // Internal production exposure scan
  for (const term of INTERNAL_PROD_TERMS) {
    if (bodyText.includes(term)) internalProdHits.push(`${rel}:${term}`);
  }
  if (/\b(PASS|FAIL|BLOCKED)\b/.test(bodyText)) {
    internalProdHits.push(`${rel}:STATUS_TOKEN`);
  }

  // Negative audit words
  for (const w of NEGATIVE_AUDIT_WORDS) {
    if (bodyText.includes(w)) bannedWordHits.push(`${rel}:${w}`);
  }

  // Loud commercial prompt boxes
  for (const w of LOUD_COMMERCIAL_WORDS) {
    if (bodyText.includes(w)) loudBoxHits.push(`${rel}:${w}`);
  }

  // Sensitive leaks & historical domain leaks
  for (const re of SENSITIVE_PATTERNS) {
    if (re.test(html)) sensitiveHits.push(`${rel}:${re.source}`);
  }

  // Old Jilianyun / Guangnianti links
  if (html.includes('haozevpn.jlyvipaff.com') || html.includes('PQhPFDhO')) oldLinkHits.push(rel);

  // Affiliate link attribute & exact URL check
  for (const m of bodyHtml.matchAll(/<a\b([^>]*href="(https?:\/\/[^"]+)"[^>]*)>/gi)) {
    const attrs = m[1];
    const href = m[2];
    if (Object.values(exactAffiliateUrls).includes(href)) {
      affiliateHrefCount++;
      const hasBlank = /target="_blank"/i.test(attrs);
      const relM = attrs.match(/rel="([^"]*)"/i);
      const relTokens = relM ? relM[1].toLowerCase().split(/\s+/) : [];
      if (!hasBlank || !relTokens.includes('nofollow') || !relTokens.includes('sponsored') || !relTokens.includes('noopener') || !relTokens.includes('noreferrer')) {
        affiliateAttrErrors++;
      }
    }
  }

  // Internal link graph check
  for (const m of bodyHtml.matchAll(/href="(\/[^"#?]*)(?:[#?][^"]*)?"/gi)) {
    const target = m[1];
    if (target.startsWith('/_jdk_assets/') || target.startsWith('/pagefind/') || target === '/favicon.svg' || target === '/og-cover.svg') continue;
    const normTarget = target.endsWith('/') ? target : `${target}/`;
    internalLinkTargets.set(normTarget, (internalLinkTargets.get(normTarget) || 0) + 1);
    if (!allRoutes.has(normTarget)) {
      brokenLinks.push(`${route} -> ${target}`);
    }
  }

  // FAQ DOM vs JSON-LD 1:1 check
  const domFaqQs = [...bodyHtml.matchAll(/data-faq-item[\s\S]*?<summary[^>]*>([\s\S]*?)<\/summary>/gi)].map((m) =>
    stripTags(m[1]).replace(/\+\s*$/, '').trim()
  );
  const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  let schemaFaqQs = [];
  for (const blk of ldBlocks) {
    try {
      const obj = JSON.parse(blk);
      if (obj['@type'] === 'FAQPage' && Array.isArray(obj.mainEntity)) {
        schemaFaqQs = obj.mainEntity.map((q) => String(q.name || '').trim());
      }
    } catch (e) {
      errors.push(`Invalid JSON-LD on ${route}: ${e.message}`);
    }
  }
  if (domFaqQs.length > 0 || schemaFaqQs.length > 0) {
    const matched = domFaqQs.length === schemaFaqQs.length && schemaFaqQs.every((sq, i) => domFaqQs[i].endsWith(sq) || domFaqQs[i].includes(sq));
    faqPageChecks.push({ route, domCount: domFaqQs.length, schemaCount: schemaFaqQs.length, matched });
    if (!matched) {
      errors.push(`FAQ DOM/JSON-LD mismatch on ${route}: dom=${domFaqQs.length}, schema=${schemaFaqQs.length}`);
    }
  }
}

// Orphan page check (exclude /404/ and /search/ and /)
const orphans = [];
for (const r of allRoutes) {
  if (r === '/' || r === '/404/' || r === '/search/') continue;
  if (!internalLinkTargets.has(r)) orphans.push(r);
}

// Sitemap bidirectional set reconciliation
const sitemapIdxPath = path.join(DIST, 'sitemap-index.xml');
check(fs.existsSync(sitemapIdxPath), 'sitemap-index.xml exists in dist');
const sitemapUrls = [];
const childSitemaps = [];
if (fs.existsSync(sitemapIdxPath)) {
  const idxXml = fs.readFileSync(sitemapIdxPath, 'utf8');
  for (const m of idxXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    childSitemaps.push(m[1].trim());
  }
  for (const cs of childSitemaps) {
    const fname = cs.replace(`${ORIGIN}/`, '');
    const cp = path.join(DIST, fname);
    check(fs.existsSync(cp), `Child sitemap exists: ${fname}`);
    if (fs.existsSync(cp)) {
      const cXml = fs.readFileSync(cp, 'utf8');
      for (const m of cXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        sitemapUrls.push(m[1].trim());
      }
    }
  }
}
const sitemapSet = new Set(sitemapUrls);
const missingInSitemap = [...indexableUrls].filter((u) => !sitemapSet.has(u));
const extraInSitemap = [...sitemapSet].filter((u) => !indexableUrls.has(u));
const sitemapDupes = sitemapUrls.length - sitemapSet.size;
const invalidDomainInSitemap = sitemapUrls.filter((u) => !u.startsWith(`${ORIGIN}/`));

check(missingInSitemap.length === 0, `Sitemap missing=0 (got ${missingInSitemap.length})`);
check(extraInSitemap.length === 0, `Sitemap extra=0 (got ${extraInSitemap.length})`);
check(sitemapDupes === 0, `Sitemap duplicates=0 (got ${sitemapDupes})`);
check(invalidDomainInSitemap.length === 0, `Sitemap invalidDomain=0 (got ${invalidDomainInSitemap.length})`);
check(brokenLinks.length === 0, `Broken internal links=0 (got ${brokenLinks.length})`);
check(orphans.length === 0, `Orphan pages=0 (got ${orphans.length})`);
check(rssSitemapHits.length === 0, `Foreground RSS/Sitemap hits=0 (got ${rssSitemapHits.length})`);
check(oldTgHits.length === 0, `Old Telegram @ace668811 hits=0 (got ${oldTgHits.length})`);
check(tgOkPages.length === htmlFiles.length, `All ${htmlFiles.length} pages display @swbl1100 footer/contact link (got ${tgOkPages.length})`);
check(brandTopicNavHits.length === 0, `Brand-topic nav hits=0 (got ${brandTopicNavHits.length})`);
check(internalProdHits.length === 0, `Internal production exposure hits=0 (got ${internalProdHits.length})`);
check(bannedWordHits.length === 0, `Negative audit word hits=0 (got ${bannedWordHits.length})`);
check(loudBoxHits.length === 0, `Loud commercial prompt box hits=0 (got ${loudBoxHits.length})`);
check(sensitiveHits.length === 0, `Sensitive/historical leak hits=0 (got ${sensitiveHits.length})`);
check(oldLinkHits.length === 0, `Old Jilianyun/Guangnianti URL hits=0 (got ${oldLinkHits.length})`);
check(affiliateAttrErrors === 0 && affiliateHrefCount >= 20, `Affiliate links >=20 with full rel attrs (count=${affiliateHrefCount}, attrErr=${affiliateAttrErrors})`);
check(fs.existsSync(path.join(DIST, 'pagefind', 'pagefind.js')), 'Pagefind index generated');
check(fs.existsSync(path.join(DIST, 'robots.txt')), 'robots.txt present in dist');
check(fs.existsSync(path.join(DIST, '_headers')), '_headers present in dist');
check(fs.existsSync(path.join(DIST, 'llms.txt')), 'llms.txt present in dist');

// Check footer has >= 7 sections on homepage
const homeHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const homeFooter = (homeHtml.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0];
const footerSectionCount = (homeFooter.match(/<section\b/gi) || []).length;
check(footerSectionCount >= 7, `Footer content sections >= 7 (got ${footerSectionCount})`);

// Save outputs
fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
const report = {
  status: errors.length === 0 ? 'PASS' : 'FAIL',
  generatedAt: new Date().toISOString(),
  stats: {
    htmlFiles: htmlFiles.length,
    indexableUrls: indexableUrls.size,
    sitemapUrls: sitemapUrls.length,
    childSitemaps,
    missingInSitemap,
    extraInSitemap,
    sitemapDupes,
    invalidDomainInSitemap,
    brokenLinks,
    orphans,
    footerSectionCount,
    affiliateHrefCount,
    affiliateAttrErrors,
    faqPagesChecked: faqPageChecks.length,
    faqPageChecks,
    rssSitemapHits,
    oldTgHits,
    tgOkPagesCount: tgOkPages.length,
    brandTopicNavHits,
    internalProdHits,
    bannedWordHits,
    loudBoxHits,
    sensitiveHits,
    oldLinkHits,
  },
  passed: ok.length,
  failed: errors.length,
  errors,
  warnings,
  checks: ok,
};
fs.writeFileSync(path.resolve('qa-output/qa-verify.json'), JSON.stringify(report, null, 2));

// CSV URL-H1 mapping
const csvLines = [
  'route,url,canonical,robots,indexable,in_sitemap,title,h1',
  ...urlMapping.map((r) => [
    r.route, r.url, r.canonical, r.robots, r.indexable, sitemapSet.has(r.url),
    `"${r.title.replace(/"/g, '""')}"`, `"${r.h1.replace(/"/g, '""')}"`,
  ].join(',')),
];
fs.writeFileSync(path.resolve('qa-output/url-h1-mapping.csv'), csvLines.join('\n') + '\n');

const sitemapMd = [
  '# Sitemap Bidirectional Reconciliation Report — 节点库2027',
  '',
  `- Origin: \`${ORIGIN}\``,
  `- Generated: ${report.generatedAt}`,
  `- Child Sitemaps: ${childSitemaps.join(', ')}`,
  `- Indexable URLs: **${indexableUrls.size}**`,
  `- Sitemap URLs: **${sitemapUrls.length}**`,
  `- Missing: **${missingInSitemap.length}**`,
  `- Extra: **${extraInSitemap.length}**`,
  `- Duplicates: **${sitemapDupes}**`,
  `- Invalid Domain: **${invalidDomainInSitemap.length}**`,
  `- Local Coverage: **${indexableUrls.size > 0 && missingInSitemap.length === 0 ? '100%' : 'INCOMPLETE'}**`,
  `- Public Bing Status: **NOT_DEPLOYED / PENDING_PUBLIC_SUBMISSION**`,
].join('\n');
fs.writeFileSync(path.resolve('qa-output/sitemap-audit.md'), sitemapMd + '\n');

console.log(`QA_VERIFY: status=${report.status} passed=${ok.length} failed=${errors.length} html=${htmlFiles.length} indexable=${indexableUrls.size} sitemap=${sitemapUrls.length} faqPages=${faqPageChecks.length}`);
if (errors.length > 0) {
  console.error('FAILURES:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
