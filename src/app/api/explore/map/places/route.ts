import { NextRequest, NextResponse } from 'next/server';
import { getGeographicMapSnapshot } from '@/lib/geographic-map-snapshot';
import { parseViewportQuery, discoverGeographicPlaces } from '@/lib/geographic-map-viewport';

export const dynamic = 'force-dynamic';

/** Bibliographic map discovery, deliberately separate from entity mentions. */
export async function GET(req: NextRequest) {
  let query;
  try { query = parseViewportQuery(req.nextUrl.searchParams); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid viewport' },
    { status: 400, headers: { 'Cache-Control': 'no-store' } }); }
  try {
    const snapshot = await getGeographicMapSnapshot();
    return NextResponse.json({
      schema: 'source-library-geographic-places/v1', coverage: 'bibliographic-map-snapshot',
      snapshot_retrieved_at: snapshot.retrievedAt, bbox: query.bounds,
      ...discoverGeographicPlaces(snapshot.index, query),
    }, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' } });
  } catch {
    return NextResponse.json({ error: 'Map catalogue temporarily unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
