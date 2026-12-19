import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fixture=vi.hoisted(()=>({load:vi.fn()}));
vi.mock('@/lib/mongodb',()=>({getReadDb:async()=>({collection:()=>({findOne:fixture.load})})}));
const snapshot={data:{locations:[{city:'Rome',lat:41.9,lng:12.5,type:'publication',books:[]}]}};
beforeEach(()=>{
  vi.resetModules();vi.useFakeTimers();vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  fixture.load.mockReset();fixture.load.mockResolvedValue(snapshot);
});
afterEach(()=>vi.useRealTimers());
describe('shared geographic snapshot cache',()=>{
  it('shares pending reads and refreshes after TTL',async()=>{
    const {getGeographicMapSnapshot:get}=await import('@/lib/geographic-map-snapshot');
    const [a,b]=await Promise.all([get(),get()]);
    expect(a).toBe(b);expect(fixture.load).toHaveBeenCalledTimes(1);
    expect(a.index.has('41.9,12.5')).toBe(true);
    vi.setSystemTime(new Date('2026-01-01T00:05:01Z'));
    const next=await get();expect(next.retrievedAt).not.toBe(a.retrievedAt);
    expect(fixture.load).toHaveBeenCalledTimes(2);
  });
  it('backs off failed refreshes and never returns a stale snapshot as fresh',async()=>{
    const {getGeographicMapSnapshot:get}=await import('@/lib/geographic-map-snapshot');
    await get();vi.setSystemTime(new Date('2026-01-01T00:05:01Z'));
    fixture.load.mockRejectedValueOnce(Error('database unavailable'));
    await expect(get()).rejects.toThrow('database unavailable');
    await expect(get()).rejects.toThrow('database unavailable');
    expect(fixture.load).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-01-01T00:05:32Z'));
    expect((await get()).retrievedAt).toBe('2026-01-01T00:05:32.000Z');
    expect(fixture.load).toHaveBeenCalledTimes(3);
  });
});
