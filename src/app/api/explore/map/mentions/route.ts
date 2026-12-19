import { NextRequest, NextResponse } from 'next/server';
import { getReadDb } from '@/lib/mongodb';
import { CANONICAL_ENTITIES_COLLECTION, canonicalEntitiesReadpathEnabled } from '@/lib/canonical-entities';
import { GEO_BOOK_PROJECTION, geographicBookCard } from '@/lib/geographic-book-card';
import { CANONICAL_MENTION_CAP, parseMentionQuery, canonicalMentionIds, canonicalMentionCoordinates } from '@/lib/geographic-map-mentions';

export const dynamic = 'force-dynamic';
const unavailable = () => NextResponse.json({ error:'Canonical mention index temporarily unavailable' },
  { status:503, headers:{ 'Cache-Control':'no-store' } });

/** Book-level mention evidence, separate from bibliographic place relationships. */
export async function GET(req: NextRequest) {
  let query: ReturnType<typeof parseMentionQuery>;
  try { query = parseMentionQuery(req.nextUrl.searchParams); }
  catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : 'Invalid query' },
      { status:400, headers:{ 'Cache-Control':'no-store' } });
  }
  // Do not silently run an unbounded legacy entity scan if the indexed read model is disabled.
  if (!canonicalEntitiesReadpathEnabled()) return unavailable();
  try {
    const db = await getReadDb();
    const entity = await db.collection(CANONICAL_ENTITIES_COLLECTION).findOne(
      { _id:query.qid as never, type:'place' },
      { projection:{ _id:1, name:1, display_name:1, wikidata_coordinates:1, book_ids:1, book_count:1, built_at:1 }, maxTimeMS:5000 },
    );
    if (!entity) return NextResponse.json({ error:'Indexed place not found' },
      { status:404, headers:{ 'Cache-Control':'no-store' } });
    const ids = canonicalMentionIds(entity.book_ids);
    const rows = ids.length ? await db.collection('books').find(
      { id:{ $in:ids }, visible:true }, { projection:GEO_BOOK_PROJECTION, maxTimeMS:8000 },
    ).toArray() : [];
    const byId = new Map(rows.map(b=>[b.id as string,b]));
    const visibleIds = ids.filter(id=>byId.has(id));
    const truncated = !Number.isInteger(entity.book_count) || entity.book_count > ids.length;
    const name = typeof entity.display_name==='string' && entity.display_name ? entity.display_name : entity.name;
    const coordinates = canonicalMentionCoordinates(entity.wikidata_coordinates);
    const builtAt = entity.built_at instanceof Date && Number.isFinite(entity.built_at.getTime()) ? entity.built_at.toISOString() : null;
    return NextResponse.json({
      schema:'source-library-place-mentions/v1', coverage:'canonical-entity-book-index',
      place:{ qid:query.qid, name, coordinates },
      source_built_at:builtAt, candidate_cap:CANONICAL_MENTION_CAP, candidate_index_truncated:truncated,
      // Only counts and cards of currently visible titles are returned.
      total:visibleIds.length, offset:query.offset, limit:query.limit,
      next_offset:query.offset+query.limit<visibleIds.length ? query.offset+query.limit : null,
      books:visibleIds.slice(query.offset,query.offset+query.limit).map(id=>({
        ...geographicBookCard(byId.get(id)!),
        relationship:{ type:'mentioned_in', qid:query.qid, evidence_precision:'book' },
      })),
    }, { headers:{ 'Cache-Control':'public, max-age=300, s-maxage=300' } });
  } catch {
    return unavailable();
  }
}
