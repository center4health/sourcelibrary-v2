import { parseGeographicPagination } from '@/lib/geographic-map-books';

export const CANONICAL_MENTION_CAP = 500;
export function parseMentionQuery(params: URLSearchParams) {
  const qid = params.get('qid') || '';
  if (!/^Q[1-9][0-9]{0,14}$/.test(qid)) throw Error('Expected a Wikidata QID');
  return { qid, ...parseGeographicPagination(params) };
}

/** Canonical book_ids are ranked by mention count upstream, not an exhaustive
 * list. Preserve that ranking and never invent page-level citation evidence.
 */
export function canonicalMentionIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw Error('Canonical mention index unavailable');
  return [...new Set(value.slice(0,CANONICAL_MENTION_CAP)
    .filter((id): id is string => typeof id==='string' && id.length>0 && id.length<=200))];
}

export function canonicalMentionCoordinates(value: unknown): [number, number] | null {
  if (!value || typeof value !== 'object') return null;
  const { lat, lng } = value as { lat?: unknown; lng?: unknown };
  return typeof lat==='number' && typeof lng==='number' && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat)<=90 && Math.abs(lng)<=180 ? [lng,lat] : null;
}
