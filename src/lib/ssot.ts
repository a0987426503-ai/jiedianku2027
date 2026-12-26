import { z } from 'zod';
import brandsData from '../data/brands.json';
import plansData from '../data/plans.json';
import rankingsData from '../data/rankings.lock.json';
import huanqiutiData from '../data/huanqiuti-ssot.json';
import { computePlanPricing, type ComputedPlanPrice, type RawPlan } from './pricing';

export const BrandSchema = z.object({
  rank: z.number().int().min(1).max(20),
  sourceOrder: z.number().int().min(1).max(20),
  name: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  lockRule: z.string().min(1),
  officialUrl: z.string().url().nullable(),
  affiliateUrl: z.string().url(),
  inviteCode: z.string().min(1),
  promoCode: z.string().min(1).nullable(),
  lineType: z.string().min(1),
  protocols: z.array(z.string().min(1)).min(1),
  discountPolicy: z.enum(['huanqiuti_80pct_reference', 'original_price_only']),
  sourceVerifiedAt: z.string().min(4),
  dataSourceLabel: z.string().min(1),
  planCount: z.number().int().min(1),
});

export const PlanSchema = z.object({
  id: z.string().min(1),
  brandSlug: z.string().min(1),
  name: z.string().min(1),
  billingCycle: z.enum(['monthly', 'annual', 'onetime', 'custom']),
  originalPriceCny: z.number().positive(),
  trafficGb: z.number().positive(),
  quotaScope: z.enum(['monthly_reset', 'annual_shared_pool', 'lifetime_total']),
  resetRule: z.string().min(1),
  status: z.literal('active_reference'),
  sourceVerifiedAt: z.string().min(4).optional(),
});

export type Brand = z.infer<typeof BrandSchema>;
export type Plan = z.infer<typeof PlanSchema>;

export interface EnrichedPlan extends Plan {
  pricing: ComputedPlanPrice;
}

export interface BrandWithPlans extends Brand {
  plans: EnrichedPlan[];
  lowestMonthlyEquiv: EnrichedPlan;
  lowestMonthlyPlan: EnrichedPlan | null;
  hasOnetime: boolean;
  hasAnnual: boolean;
  hasMonthly: boolean;
}

export const SITE_META = {
  name: '节点库2027',
  enSubtitle: 'JIEDIANKU ARCHIVAL INDEX',
  domain: 'jiedianku2027.top',
  origin: 'https://jiedianku2027.top',
  telegramHandle: '@swbl1100',
  telegramUrl: 'https://t.me/swbl1100',
  dataBaseline: '2026-12',
  updatedDate: '2026-12-26',
  updatedIso: '2026-12-26T00:00:00+08:00',
} as const;

export const LOCKED_RANKINGS = rankingsData.entries;
export const HUANQIUTI_SSOT = huanqiutiData;

const parsedBrands: Brand[] = brandsData.brands.map((b) => BrandSchema.parse(b));
const parsedPlans: Plan[] = plansData.plans.map((p) => PlanSchema.parse(p));

// Validate Huanqiuti rank #1 lock
if (parsedBrands[0]?.slug !== 'huanqiuti' || parsedBrands[0]?.rank !== 1) {
  throw new Error('SSOT fatal error: 环球梯 must be locked at rank #1');
}

// Validate banned 15 CNY Huanqiuti plan never enters active set
if (parsedPlans.some((p) => p.brandSlug === 'huanqiuti' && p.originalPriceCny === 15)) {
  throw new Error('SSOT fatal error: cancelled 15 CNY Huanqiuti plan detected');
}

export const ALL_BRANDS: Brand[] = [...parsedBrands].sort((a, b) => a.rank - b.rank);
export const ALL_PLANS: EnrichedPlan[] = parsedPlans.map((p) => ({
  ...p,
  pricing: computePlanPricing(p as RawPlan),
}));

export function getBrandBySlug(slug: string): BrandWithPlans | undefined {
  const brand = ALL_BRANDS.find((b) => b.slug === slug);
  if (!brand) return undefined;
  return enrichBrand(brand);
}

export function getAllBrandsWithPlans(): BrandWithPlans[] {
  return ALL_BRANDS.map(enrichBrand);
}

function enrichBrand(brand: Brand): BrandWithPlans {
  const plans = ALL_PLANS.filter((p) => p.brandSlug === brand.slug);
  const monthlyPlans = plans.filter((p) => p.billingCycle === 'monthly');
  const sortedByEquiv = [...plans].sort((a, b) => {
    const av = a.pricing.monthlyEquivDisplayCny ?? a.pricing.displayPriceCny;
    const bv = b.pricing.monthlyEquivDisplayCny ?? b.pricing.displayPriceCny;
    return av - bv;
  });
  const sortedMonthly = [...monthlyPlans].sort((a, b) => a.pricing.displayPriceCny - b.pricing.displayPriceCny);
  return {
    ...brand,
    plans,
    lowestMonthlyEquiv: sortedByEquiv[0],
    lowestMonthlyPlan: sortedMonthly[0] ?? null,
    hasOnetime: plans.some((p) => p.billingCycle === 'onetime'),
    hasAnnual: plans.some((p) => p.billingCycle === 'annual' || p.quotaScope === 'annual_shared_pool'),
    hasMonthly: monthlyPlans.length > 0,
  };
}

export function getSiteStats() {
  const brands = ALL_BRANDS;
  const plans = ALL_PLANS;
  return {
    brandCount: brands.length,
    planCount: plans.length,
    hqtPlanCount: plans.filter((p) => p.brandSlug === 'huanqiuti').length,
    monthlyPlanCount: plans.filter((p) => p.billingCycle === 'monthly').length,
    annualPlanCount: plans.filter((p) => p.billingCycle === 'annual' || p.quotaScope === 'annual_shared_pool').length,
    onetimePlanCount: plans.filter((p) => p.billingCycle === 'onetime').length,
    promoCodeCount: brands.filter((b) => b.promoCode !== null).length,
    protocolVlessCount: brands.filter((b) => b.protocols.includes('VLESS')).length,
    protocolTrojanCount: brands.filter((b) => b.protocols.includes('Trojan')).length,
  };
}

export const NAV_ITEMS = [
  { label: '推荐总榜', href: '/rankings/' },
  { label: '节点品牌', href: '/providers/' },
  { label: '资费对比', href: '/pricing/' },
  { label: '文章目录', href: '/articles/' },
  { label: '常见问答', href: '/faq/' },
  { label: '实用工具', href: '/tools/' },
] as const;

export function buildCanonical(pathname: string): string {
  const norm = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const withSlash = norm.endsWith('/') ? norm : `${norm}/`;
  return `${SITE_META.origin}${withSlash}`;
}
