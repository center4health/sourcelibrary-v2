import { NextRequest, NextResponse } from 'next/server';
import { getReadDb } from '@/lib/mongodb';
import { getGeographicMapSnapshot, MissingMapSnapshot } from '@/lib/geographic-map-snapshot';
import { MAP_BOOK_PROJECTION, GEO_BOOK_PROJECTION, mapBookCard, geographicBookCard } from '@/lib/geographic-book-card';
import { GEO_BOOK_FORMAT, parseGeographicBookQuery, collectGeographicRelationships, type RawMapLocation, type GeographicBookQuery } from '@/lib/geographic-map-books';

// Lazy book list for a single map place. The map page ships only lightweight
// per-place pin data; the clicked place's book list is fetched here on demand.
//
// The precomputed system_config.map_data snapshot says WHICH books belong to a
// place (ids + years, indexed once per warm instance). Titles, covers and
// translation state come from `books` for that place only — the snapshot stopped
// carrying titles when they pushed it to 14.5 MB of Mongo's 16 MB limit.

export const dynamic = 'force-dynamic';

/** What the map's side panel renders for one book. */
export interface MapPlaceBook {
  id: string;
  title: string;
  display_title?: string;
  author: string;
  year: number | null;
  slug: string;
  thumb: string | null;
  /** Share of pages with an English translation, 0–1. */
  translated: number;
}

const LIST_LIMIT = 200;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const extended = sp.get('format') === GEO_BOOK_FORMAT;
  let query: GeographicBookQuery | null = null;
  if (extended) {
    try { query = parseGeographicBookQuery(sp); }
    catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid query' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  const place = sp.get('place');
  if (!place) return NextResponse.json({ books: [] });
  const respond = (books: MapPlaceBook[]) => {
    const offset = query?.offset ?? 0;
    const limit = query?.limit ?? LIST_LIMIT;
    const page = books.slice(offset, offset + limit);
    return NextResponse.json(query
      ? { schema: 'source-library-geographic-books/v1', coverage: 'bibliographic-map-snapshot',
          place, books: page, total: books.length, offset, limit, next_offset: offset + limit < books.length ? offset + limit : null }
      : { books: page, total: books.length },
      { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' } });
  };
  const unavailable = () => NextResponse.json({ error: 'Map catalogue temporarily unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });

  const from = Number(sp.get('from')) || 0;
  const to = Number(sp.get('to')) || 9999;
  const typesParam = sp.get('types');
  const types = typesParam ? new Set(typesParam.split(',').filter(Boolean)) : null;

  let idx: Map<string, RawMapLocation[]>;
  try {
    idx = (await getGeographicMapSnapshot()).index;
  } catch (error) {
    if (extended) return unavailable();
    if (error instanceof MissingMapSnapshot) return NextResponse.json({ books: [], total: 0 });
    return NextResponse.json({ books: [] }, { status: 200 });
  }

  // Which books, by the same rules as the pin count: undated books always show,
  // dated ones are gated by the active year range.
  try {
    const relationships = query ? collectGeographicRelationships(idx.get(place) || [], query) : null;
    const ids = new Set<string>(relationships?.keys());
    if (!query) for (const g of idx.get(place) || []) {
      if (types && !types.has(g.type)) continue;
      for (const b of g.books || []) {
        if (!b.id) continue;
        if (b.year != null && (b.year < from || b.year > to)) continue;
        ids.add(b.id);
      }
    }
    if (ids.size === 0) return query ? respond([]) : NextResponse.json({ books: [], total: 0 });

    const db = await getReadDb();
    const rows = await db.collection('books').find(
      { id: { $in: [...ids] }, visible: true },
      {
        projection: query ? GEO_BOOK_PROJECTION : MAP_BOOK_PROJECTION,
        maxTimeMS: 8000,
      },
    ).toArray();

    const books: MapPlaceBook[] = rows.map(b => query ? {
      ...geographicBookCard(b),
      relationships: relationships?.get(b.id as string) || [],
    } : mapBookCard(b));

    // Readable first: a reader who opens a city wants something they can read.
    // Within each group, oldest first; undated last.
    const readable = (b: MapPlaceBook) => (b.translated >= 0.5 ? 0 : 1);
    books.sort((a, b) =>
      readable(a) - readable(b) || (a.year ?? 99999) - (b.year ?? 99999) || (query ? a.id.localeCompare(b.id) : 0),
    );

    return respond(books);
  } catch (error) {
    if (extended) return unavailable();
    throw error;
  }
}
