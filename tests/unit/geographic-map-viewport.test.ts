import { describe, expect, it } from 'vitest';
import { parseViewportQuery, insideViewport, discoverGeographicPlaces } from '@/lib/geographic-map-viewport';
import type { RawMapLocation } from '@/lib/geographic-map-books';
const query = (bbox: string, extra = '') => parseViewportQuery(new URLSearchParams('bbox='+bbox+extra));
const loc = (city: string, lat: number, lng: number, ids: string[], type = 'publication'): RawMapLocation => ({
  city, country: null, lat, lng, type, books: ids.map(id=>({ id, year: 1600 })),
});

describe('geographic viewport discovery', () => {
  it('validates bounds, including degenerate and malformed boxes', () => {
    for (const bbox of ['', '0,0,0,1','0,0,1,0','0,-91,1,10','180,0,-180,1','0,0,1e2,1','0,0,181,1']) {
      expect(()=>query(bbox)).toThrow();
    }
    expect(query('-180,-90,180,90').bounds).toEqual({west:-180,south:-90,east:180,north:90});
  });
  it('handles wrapped bounds and the antimeridian', () => {
    const bounds = query('170,-20,-170,20').bounds;
    expect(insideViewport(0,179,bounds)).toBe(true);
    expect(insideViewport(0,-179,bounds)).toBe(true);
    expect(insideViewport(0,0,bounds)).toBe(false);
    expect(insideViewport(25,179,bounds)).toBe(false);
    expect(insideViewport(0,-180,query('170,-20,180,20').bounds)).toBe(true);
  });
  it('returns only visible candidate cells with unique book counts and typed relationships', () => {
    const rome=loc('Rome',41.9,12.5,['a','b','a']);
    const map=new Map([
      ['41.9,12.5',[rome,{...rome,type:'origin'}]],
      ['48.9,2.3',[loc('Paris',48.9,2.3,['c'])]],
    ]);
    const result=discoverGeographicPlaces(map,query('12,41,13,42'));
    expect(result.total).toBe(1);
    expect(result.places[0]).toMatchObject({ id:'41.9,12.5',indexed_candidate_count:2,relationship_types:['origin','publication'] });
    expect(discoverGeographicPlaces(map,query('12,41,13,42','&to=1500')).total).toBe(0);
    expect(discoverGeographicPlaces(map,query('12,41,13,42','&types=author_birth')).total).toBe(0);
  });
  it('paginates with deterministic ordering and no raw book ids', () => {
    const map=new Map([
      ['48.9,2.3',[loc('Paris',48.9,2.3,['a'])]],
      ['41.9,12.5',[loc('Rome',41.9,12.5,['b'])]],
    ]);
    const first=discoverGeographicPlaces(map,query('-180,-90,180,90','&limit=1'));
    const last=discoverGeographicPlaces(map,query('-180,-90,180,90','&limit=1&offset=1'));
    expect(first.places[0].id).toBe('41.9,12.5');
    expect(first.next_offset).toBe(1);
    expect(last.places[0].id).toBe('48.9,2.3');
    expect(last.next_offset).toBeNull();
    expect(first.places[0]).not.toHaveProperty('books');
  });
});
