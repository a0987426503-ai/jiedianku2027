import profilesA from '../data/brand-profiles-1-10.json';
import profilesB from '../data/brand-profiles-11-20.json';
import faqsA from '../data/brand-faqs-1-10.json';
import faqsB from '../data/brand-faqs-11-20.json';
import siteFaqsJson from '../data/site-faqs.json';
import topicsJson from '../data/topics.json';

export interface BrandProfile {
  slug: string;
  name: string;
  rank: number;
  tagline: string;
  editorialLead: string;
  planStructureNote: string;
  strengths: string[];
  considerations: string[];
  bestFor: string[];
  scenarioTags: string[];
  archiveUpdatedAt: string;
}

export interface BrandFaqEntry {
  id: string;
  brandSlug: string;
  brandName: string;
  category: string;
  question: string;
  answer: string;
}

export interface SiteFaqEntry {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface TopicHub {
  slug: string;
  title: string;
  navLabel: string;
  shortDesc: string;
  introLead: string;
  keyEntities: string[];
  highlights: { title: string; desc: string }[];
  checklist: string[];
  relatedTools: { label: string; href: string }[];
}

export interface CatalogCategory {
  slug: string;
  name: string;
  description: string;
  targetHref: string;
}

export const ALL_BRAND_PROFILES: BrandProfile[] = [
  ...(profilesA.profiles as BrandProfile[]),
  ...(profilesB.profiles as BrandProfile[]),
].sort((a, b) => a.rank - b.rank);

export const ALL_BRAND_FAQS: BrandFaqEntry[] = [
  ...(faqsA.items as BrandFaqEntry[]),
  ...(faqsB.items as BrandFaqEntry[]),
];

export const ALL_SITE_FAQS: SiteFaqEntry[] = siteFaqsJson.items as SiteFaqEntry[];

export const ALL_TOPICS: TopicHub[] = topicsJson.hubs as TopicHub[];

const CAT_HREF_MAP: Record<string, string> = {
  brands: '/providers/',
  comparisons: '/tools/compare/',
  billing: '/pricing/',
  clients: '/topics/clients/',
  protocols: '/topics/protocols/',
  risks: '/topics/risks/',
};

export const CATALOG_CATEGORIES: CatalogCategory[] = (
  topicsJson.catalogCategories as { slug: string; label: string; desc: string }[]
).map((c) => ({
  slug: c.slug,
  name: c.label,
  description: c.desc,
  targetHref: CAT_HREF_MAP[c.slug] || '/topics/',
}));

export function getBrandProfile(slug: string): BrandProfile | undefined {
  return ALL_BRAND_PROFILES.find((p) => p.slug === slug);
}

export function getBrandFaqs(slug: string): BrandFaqEntry[] {
  return ALL_BRAND_FAQS.filter((f) => f.brandSlug === slug);
}

export function getTopicBySlug(slug: string): TopicHub | undefined {
  return ALL_TOPICS.find((t) => t.slug === slug);
}

export function getFaqStats() {
  return {
    brandFaqCount: ALL_BRAND_FAQS.length,
    siteFaqCount: ALL_SITE_FAQS.length,
    totalUniqueFaqCount: ALL_BRAND_FAQS.length + ALL_SITE_FAQS.length,
  };
}
