import { z } from 'zod';
import { objectId } from '../users/users.validation.js';
import { seoZodSchema } from '../../core/schemas/seo.schema.js';

export const idParamSchema = z.object({ id: objectId });
const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Full editable fields shared by create + update. Previously create accepted
// only title/slug and update had no `status`, so validation silently stripped
// the admin's content and publish intent: posts became empty drafts, publish
// failed ("Add a title and article content"), PATCH status never published.
const postFields = {
  title: z.string().min(1).max(200),
  slug: z.string().max(160).regex(slugRegex, 'Slug must be lowercase, hyphenated').optional().or(z.literal('')),
  excerpt: z.string().max(400).optional(),
  contentHtml: z.string().optional(),
  featuredImage: z.object({ assetId: z.any().nullable().optional(), url: z.string().optional(), alt: z.string().optional() }).nullable().optional(),
  categories: z.array(objectId).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  isFeatured: z.boolean().optional(),
  status: z.enum(['draft', 'scheduled', 'published']).optional(),
  scheduledAt: z.string().datetime().or(z.string().min(1)).nullable().optional(),
  seo: seoZodSchema.optional(),
};
export const createPostSchema = z.object(postFields);
export const updatePostSchema = z.object(postFields).partial();
export const scheduleSchema = z.object({ scheduledAt: z.string().datetime().or(z.string().min(1)) });
