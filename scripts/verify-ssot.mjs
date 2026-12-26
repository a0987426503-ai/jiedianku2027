import fs from 'node:fs';
import path from 'node:path';

const errors = [];
const ok = [];

function check(cond, msg) {
  if (cond) ok.push(msg);
  else errors.push(msg);
}

const brandsJson = JSON.parse(fs.readFileSync(path.resolve('src/data/brands.json'), 'utf8'));
const plansJson = JSON.parse(fs.readFileSync(path.resolve('src/data/plans.json'), 'utf8'));
const rankingsJson = JSON.parse(fs.readFileSync(path.resolve('src/data/rankings.lock.json'), 'utf8'));
const hqtJson = JSON.parse(fs.readFileSync(path.resolve('src/data/huanqiuti-ssot.json'), 'utf8'));

const brands = brandsJson.brands;
const plans = plansJson.plans;
const entries = rankingsJson.entries;

// 1. Counts
check(brands.length === 20, `20 core brands present (got ${brands.length})`);
check(entries.length === 20, `20 ranking lock entries present (got ${entries.length})`);
check(plans.length === 78, `78 total reference plans present (got ${plans.length})`);
check(hqtJson.plans.length === 10, `10 Huanqiuti SSOT plans present (got ${hqtJson.plans.length})`);

// 2. Fixed ranking lock rules
const byRank = Object.fromEntries(entries.map((e) => [e.rank, e.slug]));
check(byRank[1] === 'huanqiuti', 'Rank #1 locked to huanqiuti');
check(byRank[2] === 'dalaoyun', 'Rank #2 locked to dalaoyun');
check(byRank[3] === 'yunjixiexian', 'Rank #3 locked to yunjixiexian');
const g46 = new Set([byRank[4], byRank[5], byRank[6]]);
check(g46.size === 3 && g46.has('shenxingjiasu') && g46.has('liulianyun') && g46.has('shandianshu'), `Rank #4-6 contains exact triad (${[...g46].join(',')})`);
check(byRank[7] === 'shanyue', 'Rank #7 locked to shanyue');
check(byRank[8] === 'jilianyun', 'Rank #8 locked to jilianyun');
check(byRank[9] === 'guangsuyun', 'Rank #9 locked to guangsuyun');

// 3. No historical 23-brand leakage
const bannedHistorical = ['ermaoyun', 'shunyun', 'yuntu', 'kunpeng', 'xingdaomeng', '二猫云', '瞬云', '云图', '鲲鹏加速', '星岛梦'];
const rawStr = JSON.stringify({ brands, plans, entries });
for (const term of bannedHistorical) {
  check(!rawStr.includes(term), `Zero historical-23 leakage: ${term}`);
}

// 4. Authoritative affiliate URLs exact byte checks (including 2026-12-20 overrides!)
const brandMap = Object.fromEntries(brands.map((b) => [b.slug, b]));
const exactUrls = {
  huanqiuti: 'https://123pps01.huanqiutiaff.com/#/?code=j5VBUvw0',
  dalaoyun: 'https://ppsvip01.dalaoyunaff.com/#/?code=Iz1GlCVa',
  yunjixiexian: 'https://pps12.yunjiexianaff.com/#/?code=6Y9vSMcc',
  liulianyun: 'https://pps123.liulianyunaff.com/#/?code=MsZP3u7G',
  shandianshu: 'https://ppsvip01.shandianshuaff.com/#/?code=iDcKeUkn',
  shenxingjiasu: 'https://pps123.shenxingaff.com/#/?code=6tQ7zHUc',
  shanyue: 'https://pps123.flashleapaff.com/#/?code=bXTk7wDp',
  jilianyun: 'https://vipmjj01.jlyvipaff.com/#/?code=jwCMOvQO',
  guangsuyun: 'https://qscvd.guangzssytt.buzz/#/?code=E0h6nk90',
  guangnianti: 'https://gnt001.gntvipaff.cc/#/?code=bB9oEFva',
  tiziyun: 'https://hbgfko.ladderttt.sbs/#/?code=Sp0UiVhB',
  kexinyun: 'https://everett7623.kosingaff.com/#/?code=sFKkfEYs',
  langwang: 'https://nasitj.wavenetttt.sbs/#/?code=eX0eW9FH',
  muguangjiasu: 'https://wfsdaz.twilightttt.sbs/#/?code=JSEqkYiV',
  kuaili: 'https://fanxiaobin.kuailiaff.com/#/?code=e0cAmK7F',
  bianyuanjiedian: 'https://wep.edgenovaaff.com/#/?code=mLLL6h6F',
  feiv: 'https://5qf0zkp6ut.flyvttt.sbs/#/?code=gpjPGyNB',
  sujie: 'https://pygllc.speedworldaff.cc/#/?code=kcoensXG',
  yinxingren: 'https://rfadteb.invisibleattt.sbs/#/?code=eoNgb3g7',
  lingdongyun: 'https://eascaa.lingdongyunttt.homes/#/?code=RpGCuoDH',
};
for (const [slug, url] of Object.entries(exactUrls)) {
  check(brandMap[slug]?.affiliateUrl === url, `Exact affiliateUrl match: ${slug}`);
}
check(!rawStr.includes('haozevpn.jlyvipaff.com'), 'Zero old jilianyun URL residue');
check(!rawStr.includes('PQhPFDhO'), 'Zero old guangnianti invite code residue');
check(brandMap.huanqiuti?.promoCode === 'HQ66', 'Huanqiuti promo code is HQ66');
check(brandMap.guangsuyun?.officialUrl === 'https://gscloud.icu/', 'Guangsuyun officialUrl intact');
const nullOfficialCount = brands.filter((b) => b.officialUrl === null).length;
check(nullOfficialCount === 19, `19 brands keep officialUrl=null (got ${nullOfficialCount})`);

// 5. Banned 15 CNY Huanqiuti plan check
const hqt15 = plans.filter((p) => p.brandSlug === 'huanqiuti' && p.originalPriceCny === 15);
const hqt15Ssot = hqtJson.plans.filter((p) => p.originalPriceCny === 15);
check(hqt15.length === 0 && hqt15Ssot.length === 0, 'Zero cancelled 15 CNY Huanqiuti plans in SSOT');

// 6. Discount policy isolation
const discBrands = brands.filter((b) => b.discountPolicy === 'huanqiuti_80pct_reference');
check(discBrands.length === 1 && discBrands[0].slug === 'huanqiuti', 'ONLY huanqiuti has 80% reference discount policy');

// 7. Sum consistency
const sumByBrand = brands.reduce((acc, b) => acc + b.planCount, 0);
check(sumByBrand === plans.length && sumByBrand === 78, `Per-brand planCount sum equals ${sumByBrand}`);

// 8. Check brands-json matches rankings.lock.json exactly
for (const e of entries) {
  check(brandMap[e.slug]?.rank === e.rank, `Rank sync: ${e.slug} => #${e.rank}`);
}

// 9. Merged FAQ & 200-article planning ledger check
const faq1 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-1-10.json'), 'utf8')).items || [];
const faq2 = JSON.parse(fs.readFileSync(path.resolve('src/data/brand-faqs-11-20.json'), 'utf8')).items || [];
const sFaq = JSON.parse(fs.readFileSync(path.resolve('src/data/site-faqs.json'), 'utf8')).items || [];
const bFaqs = [...faq1, ...faq2];
check(bFaqs.length === 200, `brand-faqs total === 200 (got ${bFaqs.length})`);
check(sFaq.length >= 12, `site-faqs count >= 12 (got ${sFaq.length})`);
const allFaqs = [...bFaqs, ...sFaq];
const qSet = new Set(allFaqs.map((x) => x.question.trim()));
check(qSet.size === allFaqs.length, `all 216 FAQs unique (${qSet.size}/${allFaqs.length})`);
let shortCount = 0;
for (const x of allFaqs) {
  const han = (x.answer.match(/[\u4e00-\u9fff]/g) || []).length;
  if (han < 50) shortCount++;
}
check(shortCount === 0, `all 216 FAQ answers >= 50 Han chars (short=${shortCount})`);

const planJson = JSON.parse(fs.readFileSync(path.resolve('docs/articles-plan.json'), 'utf8'));
const planned = planJson.articles || planJson.items || [];
check(planned.length === 200, `articles-plan count === 200 (got ${planned.length})`);
check(planned.filter((a) => a.pilotCandidate).length === 10, 'articles-plan has 10 pilotCandidate entries');

console.log(`SSOT_VERIFY: passed=${ok.length}, failed=${errors.length}`);
if (errors.length > 0) {
  console.error('FAILURES:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
fs.mkdirSync(path.resolve('qa-output'), { recursive: true });
fs.writeFileSync(path.resolve('qa-output/ssot-verify.json'), JSON.stringify({ status: 'PASS', passed: ok.length, failed: 0, checks: ok, generatedAt: new Date().toISOString() }, null, 2));
