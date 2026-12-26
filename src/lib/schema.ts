import { SITE_META, buildCanonical } from './ssot';

export interface BreadcrumbItem {
  name: string;
  href: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export function buildWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_META.name,
    url: `${SITE_META.origin}/`,
    inLanguage: 'zh-CN',
    description: '档案式跨境节点与资费检索图鉴：提供 20 家核心服务商档案、78 档参考套餐对比、计费工具与客户端知识索引。',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_META.origin}/search/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_META.name,
    url: `${SITE_META.origin}/`,
    logo: `${SITE_META.origin}/favicon.svg`,
    sameAs: [SITE_META.telegramUrl],
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonical(item.href),
    })),
  };
}

export function buildFaqPageSchema(items: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildItemListSchema(name: string, items: { name: string; url: string; position: number }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it) => ({
      '@type': 'ListItem',
      position: it.position,
      name: it.name,
      url: buildCanonical(it.url),
    })),
  };
}

export interface ArticleSchemaInput {
  headline: string;
  description: string;
  href: string;
  datePublished: string;
  dateModified: string;
  articleSection: string;
  keywords: string[];
}

export function buildArticleSchema(input: ArticleSchemaInput) {
  const url = buildCanonical(input.href);
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.headline,
    description: input.description,
    url,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    inLanguage: 'zh-CN',
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    articleSection: input.articleSection,
    keywords: input.keywords.join(', '),
    author: {
      '@type': 'Organization',
      name: SITE_META.name,
      url: `${SITE_META.origin}/`,
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_META.name,
      url: `${SITE_META.origin}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_META.origin}/favicon.svg`,
      },
    },
  };
}
