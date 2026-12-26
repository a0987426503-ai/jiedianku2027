import fs from 'node:fs';
import path from 'node:path';

const DIRECTIVE = 'C:\\Users\\Administrator\\Desktop\\最高指令_20261223_最终交付后ZIP备份与冗余清理永久规则更新完整版.txt';
const OUT_DIR = path.resolve('src/data');
fs.mkdirSync(OUT_DIR, { recursive: true });

const lines = fs.readFileSync(DIRECTIVE, 'utf8').split(/\r?\n/);

// Authoritative 2026-12-20 affiliate URL overrides (supersede Section 12.1 L2138 & L2140)
const URL_OVERRIDES = {
  jilianyun: 'https://vipmjj01.jlyvipaff.com/#/?code=jwCMOvQO',
  guangnianti: 'https://gnt001.gntvipaff.cc/#/?code=bB9oEFva',
};

const INVITE_OVERRIDES = {
  jilianyun: 'jwCMOvQO',
  guangnianti: 'bB9oEFva',
};

// Parse Section 12.1 (20 core brands)
const rawBrands = [];
for (let i = 2129; i <= 2152; i++) {
  const line = lines[i] || '';
  const m = line.match(/^\|\s*(\d+)\s*\|/);
  if (!m) continue;
  const cols = line.split('|').slice(1, -1).map((c) => c.trim());
  const sourceOrder = Number(cols[0]);
  const name = cols[1];
  const slug = cols[2].replace(/`/g, '');
  const rule = cols[3];
  const officialRaw = cols[4];
  const officialUrl = officialRaw.startsWith('http') ? officialRaw : null;
  let affiliateUrl = cols[5];
  let inviteCode = cols[6].replace(/`/g, '');
  const promoRaw = cols[7].replace(/`/g, '');
  const promoCode = promoRaw.startsWith('null') ? null : promoRaw;
  const lineType = cols[8];
  const protocols = cols[9];

  if (URL_OVERRIDES[slug]) affiliateUrl = URL_OVERRIDES[slug];
  if (INVITE_OVERRIDES[slug]) inviteCode = INVITE_OVERRIDES[slug];

  rawBrands.push({
    sourceOrder,
    name,
    slug,
    lockRule: rule,
    officialUrl,
    affiliateUrl,
    inviteCode,
    promoCode,
    lineType,
    protocols: protocols.split('+').map((s) => s.trim()),
    discountPolicy: slug === 'huanqiuti' ? 'huanqiuti_80pct_reference' : 'original_price_only',
    sourceVerifiedAt: '2026-12',
    dataSourceLabel: '归档参考口径（2026-12）',
  });
}

if (rawBrands.length !== 20) {
  throw new Error(`Expected 20 brands, got ${rawBrands.length}`);
}

// Deterministic persisted initial rank generation for jiedianku2027.top
// Rule: 1=huanqiuti, 2=dalaoyun, 3=yunjixiexian, 4-6={shenxingjiasu,liulianyun,shandianshu} shuffled once & persisted,
// 7=shanyue, 8=jilianyun, 9=guangsuyun, 10-20=remaining 11 shuffled once & persisted.
function seededShuffle(arr, seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const j = (h >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const bySlug = Object.fromEntries(rawBrands.map((b) => [b.slug, b]));
const group4to6 = seededShuffle(['shenxingjiasu', 'liulianyun', 'shandianshu'], 'jiedianku2027.top-g46-v1');
const fixedSlugs = new Set(['huanqiuti', 'dalaoyun', 'yunjixiexian', ...group4to6, 'shanyue', 'jilianyun', 'guangsuyun']);
const restSlugs = seededShuffle(
  rawBrands.map((b) => b.slug).filter((s) => !fixedSlugs.has(s)),
  'jiedianku2027.top-g1020-v1'
);
const finalOrder = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
  ...group4to6,
  'shanyue',
  'jilianyun',
  'guangsuyun',
  ...restSlugs,
];

const rankingEntries = finalOrder.map((slug, idx) => {
  const rank = idx + 1;
  const tier =
    rank === 1 ? 'fixed_rank_1' :
    rank === 2 ? 'fixed_rank_2' :
    rank === 3 ? 'fixed_rank_3' :
    rank <= 6 ? 'persisted_random_4_to_6' :
    rank === 7 ? 'fixed_rank_7' :
    rank === 8 ? 'fixed_rank_8' :
    rank === 9 ? 'fixed_rank_9' :
    'persisted_random_10_to_20';
  return {
    rank,
    slug,
    name: bySlug[slug].name,
    lockRule: tier,
  };
});

// Parse Section 12.2 (Huanqiuti 10 plans)
const hqtPlans = [];
for (let i = 2158; i <= 2173; i++) {
  const line = lines[i] || '';
  if (!line.startsWith('|') || line.startsWith('|:---') || line.includes('档位名称')) continue;
  const cols = line.split('|').slice(1, -1).map((c) => c.trim());
  const planName = cols[0];
  const billingCycle = cols[1];
  const priceCny = Number(cols[2].replace(/[¥,\s]/g, ''));
  const trafficGb = Number(cols[3].replace(/GB|\s/gi, ''));
  const resetRule = cols[4];
  const sourceNote = cols[5];
  if (priceCny === 15) {
    throw new Error('Forbidden cancelled 15 CNY plan detected in Huanqiuti SSOT!');
  }
  const quotaScope = billingCycle === 'onetime' ? 'lifetime_total' : 'monthly_reset';
  hqtPlans.push({
    id: `huanqiuti-${hqtPlans.length + 1}`,
    brandSlug: 'huanqiuti',
    name: planName,
    billingCycle,
    originalPriceCny: priceCny,
    trafficGb,
    quotaScope,
    resetRule,
    status: 'active_reference',
    sourceNote,
  });
}

if (hqtPlans.length !== 10) {
  throw new Error(`Expected 10 Huanqiuti plans, got ${hqtPlans.length}`);
}

// Parse Section 12.3 (all 78 plans across 20 brands)
const nameToSlug = Object.fromEntries(rawBrands.map((b) => [b.name, b.slug]));
const allPlans = [];
const perBrandCount = {};
for (let i = 2175; i <= 2258; i++) {
  const line = lines[i] || '';
  if (!line.startsWith('|') || line.startsWith('|:---') || line.includes('套餐名称')) continue;
  const cols = line.split('|').slice(1, -1).map((c) => c.trim());
  const brandLabel = cols[0].replace(/\s*\(#\d+\)\s*$/, '').trim();
  const slug = nameToSlug[brandLabel];
  if (!slug) throw new Error(`Unknown brand label in plan table: ${brandLabel}`);
  const planName = cols[1];
  const billingCycle = cols[2];
  const priceCny = Number(cols[3].replace(/[¥,\s]/g, ''));
  const trafficGb = Number(cols[4].replace(/GB|\s/gi, ''));
  const resetRule = cols[5];
  if (slug === 'huanqiuti' && priceCny === 15) {
    throw new Error('Forbidden cancelled 15 CNY plan detected in allPlans!');
  }
  const isAnnualTotalPool = billingCycle === 'custom' && /全年共用/.test(resetRule);
  const quotaScope =
    billingCycle === 'onetime' ? 'lifetime_total' :
    isAnnualTotalPool ? 'annual_shared_pool' :
    'monthly_reset';
  perBrandCount[slug] = (perBrandCount[slug] || 0) + 1;
  allPlans.push({
    id: `${slug}-${perBrandCount[slug]}`,
    brandSlug: slug,
    name: planName,
    billingCycle,
    originalPriceCny: priceCny,
    trafficGb,
    quotaScope,
    resetRule,
    status: 'active_reference',
    sourceVerifiedAt: '2026-12',
  });
}

if (allPlans.length !== 78) {
  throw new Error(`Expected 78 total plans, got ${allPlans.length}`);
}

const rankMap = Object.fromEntries(rankingEntries.map((r) => [r.slug, r.rank]));
const brandsFinal = rawBrands
  .map((b) => ({
    ...b,
    rank: rankMap[b.slug],
    planCount: perBrandCount[b.slug] || 0,
  }))
  .sort((a, b) => a.rank - b.rank);

fs.writeFileSync(
  path.join(OUT_DIR, 'rankings.lock.json'),
  JSON.stringify({
    version: '1.0.0',
    project: '节点库2027',
    domain: 'jiedianku2027.top',
    generatedAt: '2026-12-26T19:22:00+08:00',
    note: '本站固定业务推荐顺序（第1-3、7-9名固定；第4-6与第10-20名首次生成后持久化锁定，不代表客观实测排名）',
    seedInfo: {
      group4to6: 'jiedianku2027.top-g46-v1',
      group10to20: 'jiedianku2027.top-g1020-v1',
    },
    entries: rankingEntries,
  }, null, 2) + '\n'
);

fs.writeFileSync(
  path.join(OUT_DIR, 'huanqiuti-ssot.json'),
  JSON.stringify({
    version: '2026-12-26',
    brandSlug: 'huanqiuti',
    brandName: '环球梯',
    rank: 1,
    officialUrl: null,
    affiliateUrl: 'https://123pps01.huanqiutiaff.com/#/?code=j5VBUvw0',
    inviteCode: 'j5VBUvw0',
    promoCode: 'HQ66',
    discountPolicy: 'unified_80pct_reference',
    discountMultiplier: 0.8,
    discountNotice: '8折参考价，实际成交金额及优惠适用条件以服务商结算页为准',
    cancelledPlansPolicy: '15元旧套餐已永久退出现售集合，禁止恢复或参与任何现售统计',
    sourceVerifiedAt: '2026-12',
    plans: hqtPlans,
  }, null, 2) + '\n'
);

fs.writeFileSync(
  path.join(OUT_DIR, 'brands.json'),
  JSON.stringify({
    version: '1.0.0',
    sourceVerifiedAt: '2026-12',
    urlOverridesApplied: Object.keys(URL_OVERRIDES),
    totalBrands: brandsFinal.length,
    brands: brandsFinal,
  }, null, 2) + '\n'
);

fs.writeFileSync(
  path.join(OUT_DIR, 'plans.json'),
  JSON.stringify({
    version: '1.0.0',
    sourceVerifiedAt: '2026-12',
    totalPlans: allPlans.length,
    plans: allPlans,
  }, null, 2) + '\n'
);

console.log('SSOT_EXTRACTION_OK', {
  brands: brandsFinal.length,
  hqtPlans: hqtPlans.length,
  allPlans: allPlans.length,
  group4to6: rankingEntries.slice(3, 6).map((r) => `${r.rank}:${r.name}`).join(','),
  jilianyunUrl: bySlug.jilianyun.affiliateUrl,
  guangniantiUrl: bySlug.guangnianti.affiliateUrl,
});
