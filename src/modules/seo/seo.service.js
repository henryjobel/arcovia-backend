import { Page } from '../pages/page.model.js';
import { Post } from '../blog/post.model.js';
import { Entry } from '../content/entry.model.js';
import { NotFoundError } from '../../core/errors/AppError.js';

const PAGE_ROUTES = {
  home: '/',
  services: '/services',
  portfolio: '/portfolio',
  about: '/about',
  process: '/process',
  testimonials: '/testimonials',
  team: '/team',
  contact: '/contact',
  blog: '/blog',
};

const entryPath = (entry) => {
  if (entry.typeKey === 'service') return `/services/${entry.slug}`;
  if (entry.typeKey === 'project') return `/portfolio/${entry.slug}`;
  return `/${entry.typeKey}/${entry.slug}`;
};

const matches = (item, search) => {
  if (!search) return true;
  const needle = search.toLowerCase();
  return `${item.title} ${item.slug || ''} ${item.path}`.toLowerCase().includes(needle);
};

export const listSeoTargets = async ({ kind, search } = {}) => {
  const [pages, posts, entries] = await Promise.all([
    !kind || kind === 'page'
      ? Page.find({ deletedAt: null }).select('title slug systemKey status seo updatedAt').sort('title').lean()
      : [],
    !kind || kind === 'post'
      ? Post.find({ deletedAt: null }).select('title slug status seo updatedAt').sort('-publishedAt -createdAt').lean()
      : [],
    !kind || kind === 'entry'
      ? Entry.find({ deletedAt: null, slug: { $type: 'string' } }).select('title slug typeKey status seo updatedAt').sort('typeKey title').lean()
      : [],
  ]);

  return [
    ...pages.map((page) => ({
      ...page,
      kind: 'page',
      kindLabel: 'Page',
      path: PAGE_ROUTES[page.systemKey] || `/${page.slug}`,
    })),
    ...posts.map((post) => ({
      ...post,
      kind: 'post',
      kindLabel: 'Blog post',
      path: `/blog/${post.slug}`,
    })),
    ...entries.map((entry) => ({
      ...entry,
      kind: 'entry',
      kindLabel: entry.typeKey === 'service' ? 'Service' : entry.typeKey === 'project' ? 'Project' : 'Content',
      path: entryPath(entry),
    })),
  ].filter((item) => matches(item, search));
};

const modelFor = (kind) => ({ page: Page, post: Post, entry: Entry }[kind]);

export const updateSeoTarget = async (kind, id, seo, actorId) => {
  const Model = modelFor(kind);
  const item = await Model.findOne({ _id: id, deletedAt: null });
  if (!item) throw new NotFoundError('SEO target');
  item.seo = seo;
  item.updatedBy = actorId;
  await item.save();
  return item;
};

/* ── Public sitemap / robots / local-business schema (Narayanganj local SEO) ── */

export const SITE_URL = (process.env.SITE_URL || 'https://arcoviastudio.com').replace(/\/$/, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const iso = (d) => (d ? new Date(d).toISOString() : new Date().toISOString());

export const buildSitemapXml = async (siteUrl = SITE_URL) => {
  const now = new Date();
  const [pages, posts, entries] = await Promise.all([
    Page.find({ deletedAt: null, status: 'published' }).select('slug systemKey seo updatedAt').lean(),
    Post.find({ deletedAt: null, $or: [{ status: 'published' }, { status: 'scheduled', scheduledAt: { $lte: now } }] })
      .select('slug seo updatedAt publishedAt').sort('-publishedAt').lean(),
    Entry.find({ deletedAt: null, status: 'published', slug: { $type: 'string' } }).select('slug typeKey seo updatedAt').lean(),
  ]);
  const urls = [];
  const add = (path, item, priority, changefreq) => {
    if (item?.seo?.sitemap?.include === false || item?.seo?.robots?.index === false) return;
    urls.push({ loc: `${siteUrl}${path}`, lastmod: iso(item?.updatedAt || item?.publishedAt),
      priority: item?.seo?.sitemap?.priority ?? priority, changefreq: item?.seo?.sitemap?.changefreq || changefreq });
  };
  // Core routes always present even before pages are seeded/published.
  for (const [path, pr] of [['/', 1], ['/services', .9], ['/portfolio', .9], ['/about', .8], ['/blog', .8], ['/contact', .8], ['/process', .7], ['/testimonials', .6]])
    if (!urls.some((u) => u.loc === siteUrl + path)) urls.push({ loc: siteUrl + path, lastmod: iso(), priority: pr, changefreq: 'weekly' });
  pages.forEach((p) => add(PAGE_ROUTES[p.systemKey] || `/${p.slug}`, p, p.systemKey === 'home' ? 1 : .8, 'weekly'));
  posts.forEach((p) => add(`/blog/${p.slug}`, p, .7, 'monthly'));
  entries.forEach((e) => add(entryPath(e), e, .8, 'monthly'));
  const seen = new Set();
  const body = urls.filter((u) => !seen.has(u.loc) && seen.add(u.loc))
    .map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
};

export const buildRobotsTxt = (siteUrl = SITE_URL) =>
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

// JSON-LD for the frontend <head>: interior-design LocalBusiness in Narayanganj.
export const localBusinessJsonLd = (siteUrl = SITE_URL) => ({
  '@context': 'https://schema.org',
  '@type': 'InteriorDesign',
  name: 'Arcovia Studio',
  description: 'Interior design studio in Narayanganj, Bangladesh — residential and commercial interiors, turnkey execution from Chasara.',
  url: siteUrl,
  email: 'hello@arcoviastudio.com',
  address: { '@type': 'PostalAddress', addressLocality: 'Chasara, Narayanganj', addressRegion: 'Dhaka Division', addressCountry: 'BD' },
  areaServed: ['Narayanganj', 'Chasara', 'Fatullah', 'Siddhirganj', 'Dhaka'],
  openingHours: 'Sa-Th 10:00-18:00',
  priceRange: '৳৳',
});
