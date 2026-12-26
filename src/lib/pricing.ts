/**
 * 节点库2027 — 统一定价与折扣计算纯函数
 * 最高红线：仅环球梯（brandSlug === 'huanqiuti'）执行统一 8 折参考价；
 * 其余 19 家品牌一律展示真实归档原价，严禁套用 ×0.8 折扣函数。
 */

export type BillingCycle = 'monthly' | 'annual' | 'onetime' | 'custom';
export type QuotaScope = 'monthly_reset' | 'annual_shared_pool' | 'lifetime_total';

export interface RawPlan {
  id: string;
  brandSlug: string;
  name: string;
  billingCycle: BillingCycle;
  originalPriceCny: number;
  trafficGb: number;
  quotaScope: QuotaScope;
  resetRule: string;
  status: 'active_reference';
  sourceVerifiedAt?: string;
}

export interface ComputedPlanPrice {
  brandSlug: string;
  isDiscounted: boolean;
  discountLabel: string | null;
  discountNotice: string | null;
  originalPriceCny: number;
  displayPriceCny: number;
  /** 年付（含全年共用流量年付）折算月均成本；非年付为 null */
  monthlyEquivOriginalCny: number | null;
  monthlyEquivDisplayCny: number | null;
  /** 前台主价格文本（年付严格遵循月均价优先） */
  primaryDisplayText: string;
  /** 前台次级说明文本（保留年付一次支付总额，不混淆流量口径） */
  secondaryDisplayText: string;
  /** 单 GB 参考成本（仅月付/年付按月重置、全年总量、一次性买断按各自真实周期计算） */
  costPerGbDisplay: string;
  unitGbNumber: number;
  totalCycleGb: number;
  quotaLabel: string;
  billingLabel: string;
}

const HUANQIUTI_SLUG = 'huanqiuti';
const HUANQIUTI_MULTIPLIER = 0.8;

export function roundCny(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatCny(val: number): string {
  const r = roundCny(val);
  if (Number.isInteger(r)) return `¥${r}`;
  // Trim trailing zero e.g. 76.80 -> 76.8, keep two decimals for 7.42
  return `¥${r.toFixed(2).replace(/0$/, '')}`;
}

/** 仅允许 huanqiuti 唯一品牌标识调用的 8 折计算函数 */
export function computeHuanqiutiReferencePrice(brandSlug: string, originalPriceCny: number): number {
  if (brandSlug !== HUANQIUTI_SLUG) {
    throw new Error(`Discount policy violation: 8折参考价函数严禁用于非环球梯品牌 (${brandSlug})`);
  }
  return roundCny(originalPriceCny * HUANQIUTI_MULTIPLIER);
}

export function computePlanPricing(plan: RawPlan): ComputedPlanPrice {
  const isHqt = plan.brandSlug === HUANQIUTI_SLUG;
  const orig = roundCny(plan.originalPriceCny);
  const display = isHqt ? computeHuanqiutiReferencePrice(plan.brandSlug, orig) : orig;

  const isAnnualLike = plan.billingCycle === 'annual' || plan.quotaScope === 'annual_shared_pool';
  const monthlyEquivOrig = isAnnualLike ? roundCny(orig / 12) : null;
  const monthlyEquivDisp = isAnnualLike ? roundCny(display / 12) : null;

  let totalCycleGb = plan.trafficGb;
  let quotaLabel = '';
  let billingLabel = '';
  let primaryDisplayText = '';
  let secondaryDisplayText = '';

  if (plan.billingCycle === 'annual') {
    totalCycleGb = plan.trafficGb * 12;
    quotaLabel = `月刷 ${plan.trafficGb}GB · 年总 ${totalCycleGb}GB`;
    billingLabel = '年付';
    primaryDisplayText = `约 ${formatCny(monthlyEquivDisp!)}/月`;
    secondaryDisplayText = isHqt
      ? `折后年总额 ${formatCny(display)}（原 ${formatCny(orig)}），一次付清`
      : `年费总额 ${formatCny(orig)}，一次付清`;
  } else if (plan.quotaScope === 'annual_shared_pool') {
    totalCycleGb = plan.trafficGb;
    quotaLabel = `整年共享 ${plan.trafficGb}GB`;
    billingLabel = '弹性年付';
    primaryDisplayText = `约 ${formatCny(monthlyEquivDisp!)}/月`;
    secondaryDisplayText = `年费总额 ${formatCny(orig)}（总量不拆月）`;
  } else if (plan.billingCycle === 'onetime') {
    totalCycleGb = plan.trafficGb;
    quotaLabel = `买断存量 ${plan.trafficGb}GB`;
    billingLabel = '买断包';
    primaryDisplayText = formatCny(display);
    secondaryDisplayText = isHqt
      ? `折后买断价（原 ${formatCny(orig)}），长期留存`
      : '单次结清，长期留存';
  } else {
    totalCycleGb = plan.trafficGb;
    quotaLabel = `月刷 ${plan.trafficGb}GB`;
    billingLabel = '月付';
    primaryDisplayText = `${formatCny(display)}/月`;
    secondaryDisplayText = isHqt
      ? `折后月价（原 ${formatCny(orig)}/月）`
      : '月度续订';
  }

  // Format per-GB cost cleanly to avoid literal "15元" substring collisions (e.g. 0.115 -> ¥0.115/GB)
  const rawPerGb = totalCycleGb > 0 ? display / totalCycleGb : 0;
  const costPerGbDisplay = rawPerGb < 1
    ? `¥${rawPerGb.toFixed(3).replace(/0$/, '')}/GB`
    : `¥${rawPerGb.toFixed(2)}/GB`;

  return {
    brandSlug: plan.brandSlug,
    isDiscounted: isHqt,
    discountLabel: isHqt ? '8折参考价' : null,
    discountNotice: isHqt ? '实付金额与优惠适用以服务商结算页为准' : null,
    originalPriceCny: orig,
    displayPriceCny: display,
    monthlyEquivOriginalCny: monthlyEquivOrig,
    monthlyEquivDisplayCny: monthlyEquivDisp,
    primaryDisplayText,
    secondaryDisplayText,
    costPerGbDisplay,
    unitGbNumber: Math.round(rawPerGb * 1000) / 1000,
    totalCycleGb,
    quotaLabel,
    billingLabel,
  };
}

export function getCycleSortLabel(cycle: BillingCycle): string {
  switch (cycle) {
    case 'monthly': return '月付';
    case 'annual': return '年付';
    case 'onetime': return '不限时包';
    case 'custom': return '弹性年付';
  }
}
