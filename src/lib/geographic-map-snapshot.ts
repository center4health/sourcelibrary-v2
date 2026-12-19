import { getReadDb } from '@/lib/mongodb';
import { mapPlaceKey } from '@/lib/map-place';
import type { RawMapLocation } from '@/lib/geographic-map-books';

export interface GeographicMapSnapshot {
  index: Map<string, RawMapLocation[]>;
  /** When this process read the snapshot, not its source generation time. */
  retrievedAt: string;
}

export class MissingMapSnapshot extends Error {}
const TTL_MS = 5 * 60 * 1000;
const RETRY_MS = 30 * 1000;
let cached: { snapshot: GeographicMapSnapshot; expires: number } | null = null;
let pending: Promise<GeographicMapSnapshot> | null = null;
let retryAt = 0;
let lastError: unknown;

async function loadSnapshot(): Promise<GeographicMapSnapshot> {
  const db = await getReadDb();
  const doc = await db.collection('system_config').findOne({ _id: 'map_data' as never }, { maxTimeMS: 15000 });
  if (!Array.isArray(doc?.data?.locations)) throw new MissingMapSnapshot('Map snapshot unavailable');
  const index = new Map<string, RawMapLocation[]>();
  for (const loc of doc.data.locations as RawMapLocation[]) {
    if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng) ||
        Math.abs(loc.lat) > 90 || Math.abs(loc.lng) > 180) continue;
    const key = mapPlaceKey(loc.lat, loc.lng);
    const group = index.get(key);
    if (group) group.push(loc);
    else index.set(key, [loc]);
  }
  return { index, retrievedAt: new Date().toISOString() };
}

/** Shared warm index for city and viewport reads. Bounded freshness and retry;
 * never disguise a failed refresh as a newly retrieved snapshot.
 */
export async function getGeographicMapSnapshot(): Promise<GeographicMapSnapshot> {
  const now = Date.now();
  if (cached && now < cached.expires) return cached.snapshot;
  if (pending) return pending;
  if (now < retryAt) throw lastError;
  pending = loadSnapshot().then(snapshot => {
    cached = { snapshot, expires: Date.now() + TTL_MS };
    retryAt = 0;
    return snapshot;
  }).catch(error => {
    cached = null;
    lastError = error;
    retryAt = Date.now() + RETRY_MS;
    throw error;
  }).finally(() => { pending = null; });
  return pending;
}
