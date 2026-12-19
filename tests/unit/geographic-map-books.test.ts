import { describe, it, expect } from 'vitest';
import { parseGeographicBookQuery, collectGeographicRelationships, geographicImageMetadata } from '@/lib/geographic-map-books';

const query = (s = '') => parseGeographicBookQuery(new URLSearchParams('place=41.9,12.5' + s));
const thumb = 'https://images.sourcelibrary.org/book-thumbnails/book-thumb.jpg';
const source = (rightsClass: string, status = 'stated', uri: string | null = null, credit: string | null = null) => ({
  contributing_library: 'Holding library',
  rights_normalized: { class: rightsClass, status, statement_uri: uri, attribution_required: credit },
});

describe('geo-v1 request contract', () => {
  it('validates bounded pages and permits BCE years', () => {
    expect(query('&limit=12&offset=24&from=-500&to=1500')).toMatchObject({ limit: 12, offset: 24, from: -500, to: 1500 });
    for (const suffix of ['&limit=0', '&limit=201', '&offset=-1', '&offset=1e3', '&from=2000&to=1900', '&types=mentioned_in']) {
      expect(() => query(suffix)).toThrow();
    }
    expect(() => parseGeographicBookQuery(new URLSearchParams('place=91.0,0.0'))).toThrow();
  });
  it('retains only documented relationships, deduplicates repeated associations and preserves coordinate order', () => {
    const books = [{ id: 'a', year: 1500 }, { id: 'b', year: null }, { id: 'c', year: 1800 }];
    const loc = { city: 'Rome', country: 'Italy', lat: 41.91, lng: 12.49, type: 'publication', books };
    const out = collectGeographicRelationships([loc, loc, { ...loc, type: 'author_birth' }, { ...loc, type: 'mentioned_in' }],
      query('&to=1600'));
    expect([...out.keys()]).toEqual(['a','b']);
    expect(out.get('a')).toEqual([
      { type: 'publication', city: 'Rome', country: 'Italy', coordinates: [12.49, 41.91] },
      { type: 'author_birth', city: 'Rome', country: 'Italy', coordinates: [12.49, 41.91] },
    ]);
    expect(collectGeographicRelationships([loc], query('&types=origin')).size).toBe(0);
  });
});

describe('external thumbnail rights', () => {
  it('allows a library-stated public-domain CDN thumbnail', () => {
    expect(geographicImageMetadata(thumb, source('public-domain'))).toMatchObject({ thumb, image_rights: {
      class: 'public-domain', holding_library: 'Holding library', external_thumbnail_available: true,
    }});
  });
  it('requires an explicit compatible license and credit for CC BY / BY-SA', () => {
    expect(geographicImageMetadata(thumb, source('cc-by', 'stated', 'https://creativecommons.org/licenses/by/4.0/', 'Library')).thumb).toBe(thumb);
    expect(geographicImageMetadata(thumb, source('cc-by-sa', 'stated', 'https://creativecommons.org/licenses/by-sa/4.0/', 'Library')).thumb).toBe(thumb);
    expect(geographicImageMetadata(thumb, source('cc-by', 'stated', 'https://creativecommons.org/licenses/by/4.0/')).thumb).toBeNull();
    expect(geographicImageMetadata(thumb, source('cc-by', 'stated', 'https://creativecommons.org/licenses/by-nc/4.0/', 'Library')).thumb).toBeNull();
  });
  it('fails closed on unknown, assumed, incompatible rights and URLs', () => {
    const pd = source('public-domain');
    for (const rights of [undefined, source('public-domain', 'assumed-by-importer'), source('cc-by-nc'), source('in-copyright'), source('public-domain','stated','https://example.org/terms')]) {
      expect(geographicImageMetadata(thumb, rights).thumb).toBeNull();
    }
    expect(geographicImageMetadata(thumb, source('public-domain','stated','https://example.org/terms')).image_rights.statement_uri).toBeNull();
    expect(geographicImageMetadata(thumb, source('cc-by','stated','https://creativecommons.org/licenses/by/4.5/','Library')).thumb).toBeNull();
    for (const url of ['https://images.sourcelibrary.org.evil.test/cover.jpg','https://other.example/cover.jpg','http://images.sourcelibrary.org/a.jpg','https://images.sourcelibrary.org/archived/full.jpg','https://images.sourcelibrary.org/pages/full.jpg','https://images.sourcelibrary.org/archived/full-thumb.jpg','https://images.sourcelibrary.org/book-thumbnails/%2fwrong.jpg','https://images.sourcelibrary.org/a.jpg?secret=1','/api/image?url=foo']) {
      expect(geographicImageMetadata(url, pd).thumb).toBeNull();
    }
  });
});
