import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const fixture = vi.hoisted(() => ({
  snapshot: null as unknown,
  failure: false,
  rows: [] as Array<Record<string, unknown>>,
  find: vi.fn(),
}));
vi.mock('@/lib/mongodb', () => ({
  getReadDb: async () => ({
    collection: (name: string) => name === 'system_config'
      ? { findOne: async () => { if (fixture.failure) throw Error('unavailable'); return fixture.snapshot; } }
      : { find: fixture.find },
  }),
}));
vi.mock('@/lib/utils', () => ({
  getBookThumbnailUrl: (book: { image_thumb?: string }) => book.image_thumb || null,
}));
const cover = 'https://images.sourcelibrary.org/book-thumbnails/rome-thumb.jpg';
const location = { city: 'Rome', country: 'Italy', lat: 41.91, lng: 12.49, type: 'publication',
  books: [{ id: 'b', year: 1500 }, { id: 'a', year: 1500 }, { id: 'hidden', year: 1500 }] };
const row = (id: string, visible = true) => ({ id, visible, slug: id, title: id, author: 'Author',
  year: 1500, language: 'Latin', image_thumb: cover, pages_count: 10, pages_translated: 8,
  image_source: { rights_normalized: { class: 'public-domain', status: 'stated' } } });
const request = (query: string) => new NextRequest('https://sourcelibrary.org/api/explore/map/city?' + query);
async function get(query: string) {
  const { GET } = await import('@/app/api/explore/map/city/route');
  return GET(request(query));
}
beforeEach(() => {
  vi.resetModules();
  fixture.failure = false;
  fixture.snapshot = { data: { locations: [location] } };
  fixture.rows = [row('b'), row('a'), row('hidden', false)];
  fixture.find.mockReset();
  fixture.find.mockImplementation((filter: { id: { $in: string[] }, visible: boolean }) => ({
    toArray: async () => fixture.rows.filter(r => filter.id.$in.includes(String(r.id)) && r.visible === filter.visible),
  }));
});

describe('map city geo-v1 HTTP contract', () => {
  it('preserves the legacy response and only lists visible books', async () => {
    const response = await get('place=41.9,12.5');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(['books', 'total']);
    expect(body.total).toBe(2);
    expect(body.books[0]).toMatchObject({ id: 'b', thumb: cover, translated: 0.8 });
    expect(body.books[0]).not.toHaveProperty('relationships');
    expect(fixture.find.mock.calls[0][0]).toMatchObject({ visible: true });
  });
  it('provides typed relationship, rights metadata and deterministic pages', async () => {
    const prefix = 'place=41.9,12.5&format=geo-v1&limit=1';
    const first = await (await get(prefix)).json();
    expect(first).toMatchObject({ schema: 'source-library-geographic-books/v1', total: 2, next_offset: 1 });
    expect(first.books[0]).toMatchObject({ id: 'a', book_url: 'https://sourcelibrary.org/book/a',
      thumb: cover, language: 'Latin', relationships: [{ type: 'publication', coordinates: [12.49, 41.91] }],
      image_rights: { status: 'stated', external_thumbnail_available: true } });
    const last = await (await get(prefix + '&offset=1')).json();
    expect(last.books[0].id).toBe('b');
    expect(last.next_offset).toBeNull();
  });
  it('distinguishes empty, invalid and unavailable requests', async () => {
    const invalid = await get('place=41.9,12.5&format=geo-v1&limit=999');
    expect(invalid.status).toBe(400);
    expect(fixture.find).not.toHaveBeenCalled();
    const empty = await get('place=0.0,0.0&format=geo-v1');
    expect(await empty.json()).toMatchObject({ schema: 'source-library-geographic-books/v1', books: [], total: 0, next_offset: null });
    fixture.find.mockImplementation(() => { throw Error('database offline'); });
    const failed = await get('place=41.9,12.5&format=geo-v1');
    expect(failed.status).toBe(503);
    expect(failed.headers.get('Cache-Control')).toBe('no-store');
  });
  it('does not confuse a missing snapshot with an empty versioned place', async () => {
    fixture.snapshot = null;
    expect((await get('place=41.9,12.5&format=geo-v1')).status).toBe(503);
    expect(await (await get('place=41.9,12.5')).json()).toEqual({ books: [], total: 0 });
    fixture.snapshot = { data: { locations: [location] } };
    vi.resetModules(); // new warm process; the failed process backs off for 30 seconds
    expect((await get('place=41.9,12.5&format=geo-v1')).status).toBe(200);
  });
});
