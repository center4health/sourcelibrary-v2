import { libraryRightsUri, type LibraryRightsStatement } from '@/lib/types/image-source';
import { isFencedMasterUrl } from '@/lib/master-fence';

export const GEO_BOOK_FORMAT = 'geo-v1';
export const GEO_BOOK_LIMIT = 200;
export const GEOGRAPHIC_RELATIONSHIP_TYPES = ['publication', 'author_birth', 'author_death', 'origin'] as const;
const TYPES = GEOGRAPHIC_RELATIONSHIP_TYPES;
export type GeographicRelationshipType = typeof TYPES[number];
export interface RawMapLocation {
  city: string;
  country: string | null;
  lat: number;
  lng: number;
  type: string;
  books: Array<{ id: string; year: number | null }>;
}
export interface GeographicRelationship {
  type: GeographicRelationshipType;
  city: string;
  country: string | null;
  coordinates: [number, number]; // GeoJSON order: longitude, latitude
}
export interface GeographicBookQuery {
  place: string;
  from: number;
  to: number;
  types: Set<string> | null;
  limit: number;
  offset: number;
}

export function geographicInteger(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null) return fallback;
  if (!/^-?\d+$/.test(value)) throw new Error('Invalid integer parameter');
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error('Integer parameter out of range');
  return n;
}

/** Opt-in contract only. Do not tighten legacy map requests. */
export function parseGeographicBookQuery(params: URLSearchParams): GeographicBookQuery {
  const place = params.get('place') || '';
  if (!/^-?\d{1,3}\.\d,-?\d{1,3}\.\d$/.test(place)) throw new Error('Expected a map place grid key (lat,lng)');
  const [lat, lng] = place.split(',').map(Number);
  if (place.split(',').some(part => /^-?0\d/.test(part)) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('Place coordinates out of range');
  const filters = parseGeographicFilters(params);
  return { place, ...filters, ...parseGeographicPagination(params) };
}

export function parseGeographicFilters(params: URLSearchParams) {
  const from = geographicInteger(params.get('from'), -9999, -9999, 9999);
  const to = geographicInteger(params.get('to'), 9999, -9999, 9999);
  if (from > to) throw new Error('Invalid year range');
  const typesParam = params.get('types');
  const types = typesParam === null ? null : new Set(typesParam.split(','));
  if (types && [...types].some(t => !TYPES.includes(t as GeographicRelationshipType))) {
    throw new Error('Unknown geographic relationship');
  }
  return { from, to, types };
}

export function parseGeographicPagination(params: URLSearchParams) {
  return { limit: geographicInteger(params.get('limit'), 30, 1, GEO_BOOK_LIMIT),
    offset: geographicInteger(params.get('offset'), 0, 0, 100000) };
}

/** Keep the original relationship, coordinates and label; never infer origin from a mention. */
export function collectGeographicRelationships(locations: RawMapLocation[], query: Pick<GeographicBookQuery, 'types' | 'from' | 'to'>): Map<string, GeographicRelationship[]> {
  const entries = new Map<string, Map<string, GeographicRelationship>>();
  for (const loc of locations) {
    if (!loc || !TYPES.includes(loc.type as GeographicRelationshipType) || (query.types && !query.types.has(loc.type))) continue;
    if (!Number.isFinite(loc.lat) || !Number.isFinite(loc.lng) || Math.abs(loc.lat) > 90 || Math.abs(loc.lng) > 180) continue;
    if (typeof loc.city !== 'string' || !loc.city.trim()) continue;
    const relationship: GeographicRelationship = { type: loc.type as GeographicRelationshipType, city: loc.city,
      country: typeof loc.country === 'string' ? loc.country : null, coordinates: [loc.lng, loc.lat] };
    const key = JSON.stringify(relationship);
    for (const b of Array.isArray(loc.books) ? loc.books : []) {
      if (!b || typeof b.id !== 'string' || !b.id) continue;
      if (b.year != null && (!Number.isFinite(b.year) || b.year < query.from || b.year > query.to)) continue;
      let relationships = entries.get(b.id);
      if (!relationships) { relationships = new Map(); entries.set(b.id, relationships); }
      relationships.set(key, relationship);
    }
  }
  return new Map([...entries].map(([id, relationships]) => [id, [...relationships.values()]]));
}

export interface GeographicImageSource {
  provider_name?: string | null;
  contributing_library?: string | null;
  attribution?: string | null;
  rights_normalized?: LibraryRightsStatement | null;
}

/** A conservative *external reuse* policy, not the library's on-site reading/download policy.
 * Only library-stated PD or CC BY / BY-SA covers from our own CDN, never a fenced master,
 * importer assumptions, age-based guesses, noncommercial or third-party images.
 */
export function geographicImageMetadata(thumb: string | null, source?: GeographicImageSource | null) {
  const statement = source?.rights_normalized;
  const status = typeof statement?.status === 'string' && statement.status ? statement.status : 'unknown';
  const rightsClass = typeof statement?.class === 'string' && statement.class ? statement.class : 'unknown';
  const stated = status === 'stated' || status === 'stated-from-import';
  const resolvedUri = typeof statement?.statement_uri === 'string' || statement?.statement_uri == null ? libraryRightsUri(source) ?? null : null;
  // A nonstandard supplied statement must not be replaced with a public-domain
  // URI in the machine-readable response, even if no thumbnail is returned.
  const uri = statement?.statement_uri && statement.statement_uri !== resolvedUri ? null : resolvedUri;
  const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const credit = clean(statement?.attribution_required) || clean(source?.attribution) || null;
  const holdingLibrary = clean(source?.contributing_library) || clean(source?.provider_name) || null;
  let permitted = false;
  if (stated && uri) {
    try {
      const u = new URL(uri);
      if (u.hostname === 'creativecommons.org' && (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && !u.port && !u.search && !u.hash) {
        // Do not substitute a class-only public-domain default for a conflicting supplied statement.
        const supplied = statement?.statement_uri;
        const consistent = !supplied || supplied === uri;
        const pd = rightsClass === 'public-domain' && /^\/publicdomain\/(mark|zero)\/1\.0\/?$/.test(u.pathname);
        const cc = (rightsClass === 'cc-by' || rightsClass === 'cc-by-sa') && !!credit &&
          new RegExp('^/licenses/' + rightsClass.slice(3) + '/(1\\.0|2\\.0|2\\.5|3\\.0|4\\.0)/?$').test(u.pathname);
        permitted = consistent && (pd || cc);
      }
    } catch { /* Unknown rights: no externally reusable thumbnail. */ }
  }
  let safeThumb: string | null = null;
  if (permitted && thumb && !isFencedMasterUrl(thumb)) {
    try {
      const u = new URL(thumb);
      if (u.origin === 'https://images.sourcelibrary.org' && !u.username && !u.password && !u.search && !u.hash &&
          !/%2f|%5c|%2e/i.test(u.pathname) && /(?:^\/book-thumbnails\/[^/]+|-thumb)\.(?:jpe?g|png|webp|avif)$/i.test(u.pathname)) safeThumb = u.href;
    } catch { /* Non-public/relative cover: no external URL. */ }
  }
  return { thumb: safeThumb, image_rights: { class: rightsClass, status, statement_uri: uri,
    attribution: credit, holding_library: holdingLibrary, external_thumbnail_available: safeThumb !== null } };
}
