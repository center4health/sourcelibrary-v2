import { getBookThumbnailUrl } from '@/lib/utils';
import { geographicImageMetadata, type GeographicImageSource } from '@/lib/geographic-map-books';

/** Shared visible-book projection. The route is responsible for querying visible:true. */
export const MAP_BOOK_PROJECTION = {
  _id: 0, id: 1, title: 1, display_title: 1, author: 1, year: 1, slug: 1,
  pages_count: 1, pages_translated: 1,
  image_thumb: 1, image_display: 1, thumbnail: 1, thumbnail_blob: 1,
} as const;
export const GEO_BOOK_PROJECTION = {
  ...MAP_BOOK_PROJECTION, language: 1, 'image_source.provider_name': 1,
  'image_source.contributing_library': 1, 'image_source.attribution': 1,
  'image_source.rights_normalized': 1,
} as const;

export function mapBookCard(b: Record<string, unknown>) {
  const pages = Number(b.pages_count) || 0;
  const tr = Number(b.pages_translated) || 0;
  return {
    id: b.id as string,
    title: (b.title as string) || 'Untitled',
    display_title: (b.display_title as string) || undefined,
    author: (b.author as string) || 'Unknown',
    year: typeof b.year === 'number' ? b.year : null,
    slug: (b.slug as string) || '',
    thumb: getBookThumbnailUrl(b as Parameters<typeof getBookThumbnailUrl>[0], 'thumb'),
    translated: pages > 0 ? Math.min(1, tr / pages) : 0,
  };
}

/** The public external-card policy is deliberately stricter than the on-site card. */
export function geographicBookCard(b: Record<string, unknown>) {
  const card = mapBookCard(b);
  return {
    ...card,
    book_url: 'https://sourcelibrary.org/book/' + encodeURIComponent(card.slug || card.id),
    language: typeof b.language === 'string' ? b.language : null,
    ...geographicImageMetadata(card.thumb, b.image_source as GeographicImageSource | undefined),
  };
}
