import { z } from 'zod';
import pilot1 from '../data/articles/pilot-shard-1.json';
import pilot2 from '../data/articles/pilot-shard-2.json';
import batch1A from '../data/articles/batch1-shard-a.json';
import batch1B from '../data/articles/batch1-shard-b.json';
import batch1C from '../data/articles/batch1-shard-c.json';
import batch1D from '../data/articles/batch1-shard-d.json';
import batch2A from '../data/articles/batch2-shard-a.json';
import batch2B from '../data/articles/batch2-shard-b.json';
import batch2C from '../data/articles/batch2-shard-c.json';
import batch2D from '../data/articles/batch2-shard-d.json';
import batch2E from '../data/articles/batch2-shard-e.json';
import batch3A from '../data/articles/batch3-shard-a.json';
import batch3B from '../data/articles/batch3-shard-b.json';
import batch3C from '../data/articles/batch3-shard-c.json';
import batch3D from '../data/articles/batch3-shard-d.json';
import batch3E from '../data/articles/batch3-shard-e.json';
import batch4A from '../data/articles/batch4-shard-a.json';
import batch4B from '../data/articles/batch4-shard-b.json';
import batch4C from '../data/articles/batch4-shard-c.json';
import batch4D from '../data/articles/batch4-shard-d.json';
import batch4E from '../data/articles/batch4-shard-e.json';

export const ArticleSectionSchema = z.object({
  id: z.string().min(1),
  heading: z.string().min(2),
  paragraphs: z.array(z.string().min(20)).min(1),
  bullets: z.array(z.string().min(4)).optional(),
  table: z
    .object({
      headers: z.array(z.string().min(1)).min(2),
      rows: z.array(z.array(z.string())).min(1),
    })
    .optional(),
  callout: z
    .object({
      title: z.string().min(1),
      body: z.string().min(10),
    })
    .optional(),
});

export const ArticleFaqSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(8),
  answer: z.string().min(50),
});

export const ArticleEntrySchema = z.object({
  id: z.string().regex(/^JDK-\d{3}$/),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(6),
  seoTitle: z.string().min(8),
  description: z.string().min(40).max(220),
  primaryKeyword: z.string().min(2),
  searchIntent: z.enum(['commercial', 'comparison', 'informational', 'tutorial', 'troubleshooting']),
  articleType: z.string().min(2),
  typeLabel: z.string().min(2),
  topicSlug: z.string().min(2),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  readingMinutes: z.number().int().min(2).max(30),
  lead: z.string().min(40),
  takeaways: z.array(z.string().min(6)).min(2),
  relatedBrands: z.array(z.string().min(1)).min(1),
  relatedTools: z
    .array(
      z.object({
        label: z.string().min(2),
        href: z.string().startsWith('/'),
      })
    )
    .min(1),
  sections: z.array(ArticleSectionSchema).min(3),
  faqs: z.array(ArticleFaqSchema).length(10),
});

export type ArticleEntry = z.infer<typeof ArticleEntrySchema>;

const rawArticles = [
  ...((pilot1 as { articles: unknown[] }).articles || []),
  ...((pilot2 as { articles: unknown[] }).articles || []),
  ...((batch1A as { articles: unknown[] }).articles || []),
  ...((batch1B as { articles: unknown[] }).articles || []),
  ...((batch1C as { articles: unknown[] }).articles || []),
  ...((batch1D as { articles: unknown[] }).articles || []),
  ...((batch2A as { articles: unknown[] }).articles || []),
  ...((batch2B as { articles: unknown[] }).articles || []),
  ...((batch2C as { articles: unknown[] }).articles || []),
  ...((batch2D as { articles: unknown[] }).articles || []),
  ...((batch2E as { articles: unknown[] }).articles || []),
  ...((batch3A as { articles: unknown[] }).articles || []),
  ...((batch3B as { articles: unknown[] }).articles || []),
  ...((batch3C as { articles: unknown[] }).articles || []),
  ...((batch3D as { articles: unknown[] }).articles || []),
  ...((batch3E as { articles: unknown[] }).articles || []),
  ...((batch4A as { articles: unknown[] }).articles || []),
  ...((batch4B as { articles: unknown[] }).articles || []),
  ...((batch4C as { articles: unknown[] }).articles || []),
  ...((batch4D as { articles: unknown[] }).articles || []),
  ...((batch4E as { articles: unknown[] }).articles || []),
];

export const ALL_ARTICLES: ArticleEntry[] = rawArticles
  .map((a) => ArticleEntrySchema.parse(a))
  .sort((a, b) => a.id.localeCompare(b.id));

export function getArticleBySlug(slug: string): ArticleEntry | undefined {
  return ALL_ARTICLES.find((a) => a.slug === slug);
}

export function getArticleStats() {
  const faqTotal = ALL_ARTICLES.reduce((sum, a) => sum + a.faqs.length, 0);
  const typeCount = new Set(ALL_ARTICLES.map((a) => a.articleType)).size;
  const intentCount = new Set(ALL_ARTICLES.map((a) => a.searchIntent)).size;
  return { articleCount: ALL_ARTICLES.length, faqTotal, typeCount, intentCount };
}
