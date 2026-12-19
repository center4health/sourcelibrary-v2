import { describe, expect, it } from 'vitest';
import { parseMentionQuery, canonicalMentionIds, canonicalMentionCoordinates } from '@/lib/geographic-map-mentions';

describe('QID mention discovery', () => {
  it('requires an exact QID and bounded pagination', () => {
    expect(parseMentionQuery(new URLSearchParams('qid=Q220&limit=20&offset=40'))).toEqual({qid:'Q220',limit:20,offset:40});
    for (const qid of ['', 'Rome','Q0','q220','Q220/','Q0002','Q1234567890123456']) {
      expect(()=>parseMentionQuery(new URLSearchParams({qid}))).toThrow();
    }
    expect(()=>parseMentionQuery(new URLSearchParams('qid=Q220&limit=201'))).toThrow();
  });
  it('deduplicates source-ranked candidates, caps at 500 and rejects absent index', () => {
    expect(canonicalMentionIds(['b','a','b',null,''])).toEqual(['b','a']);
    expect(canonicalMentionIds(Array.from({length:501},(_,i)=>String(i)))).toHaveLength(500);
    expect(()=>canonicalMentionIds(null)).toThrow();
  });
  it('preserves longitude/latitude and refuses malformed coordinates', () => {
    expect(canonicalMentionCoordinates({lat:41.9,lng:12.5})).toEqual([12.5,41.9]);
    for (const value of [null,{lat:'41',lng:12},{lat:91,lng:0},{lat:0,lng:Infinity}]) {
      expect(canonicalMentionCoordinates(value)).toBeNull();
    }
  });
});
