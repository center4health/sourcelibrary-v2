import { collectGeographicRelationships, parseGeographicFilters, parseGeographicPagination, type RawMapLocation, type GeographicBookQuery } from '@/lib/geographic-map-books';

export interface GeographicBounds { west: number; south: number; east: number; north: number }
type ViewportQuery = Omit<GeographicBookQuery, 'place'> & { bounds: GeographicBounds };

export function parseViewportQuery(params: URLSearchParams): ViewportQuery {
  const raw = params.get('bbox') || '';
  const parts = raw.split(',');
  if (parts.length !== 4 || parts.some(p => !/^-?\d+(\.\d+)?$/.test(p))) throw Error('Expected bbox=west,south,east,north');
  const [west, south, east, north] = parts.map(Number);
  if (![west,south,east,north].every(Number.isFinite) || Math.abs(west)>180 || Math.abs(east)>180 ||
      Math.abs(south)>90 || Math.abs(north)>90 || south>=north || west===east || (west===180 && east===-180)) {
    throw Error('Invalid bounding box');
  }
  return { bounds: { west, south, east, north }, ...parseGeographicFilters(params), ...parseGeographicPagination(params) };
}

export function insideViewport(lat: number, lng: number, bounds: GeographicBounds): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180 ||
      lat<bounds.south || lat>bounds.north) return false;
  // +180 and -180 identify the same meridian.
  const lons = Math.abs(lng)===180 ? [180,-180] : [lng];
  return lons.some(x => bounds.west<=bounds.east
    ? x>=bounds.west && x<=bounds.east : x>=bounds.west || x<=bounds.east);
}

/** Counts are distinct candidates in the snapshot, not live visible-book counts.
 * Use the same place key and year/type selection as the city endpoint.
 */
export function discoverGeographicPlaces(index: Map<string, RawMapLocation[]>, query: ViewportQuery) {
  const places = [];
  for (const [id, group] of index) {
    const local = group.filter(loc => insideViewport(loc.lat, loc.lng, query.bounds));
    if (!local.length) continue;
    const relationships = collectGeographicRelationships(local, query);
    if (!relationships.size) continue;
    const all = [...relationships.values()].flat();
    const label = all.find(r => r.type === 'publication') || all[0];
    places.push({ id, city: label.city, country: label.country, coordinates: label.coordinates,
      relationship_types: [...new Set(all.map(r => r.type))].sort(), indexed_candidate_count: relationships.size });
  }
  places.sort((a,b) => b.indexed_candidate_count-a.indexed_candidate_count || a.id.localeCompare(b.id));
  return { places: places.slice(query.offset,query.offset+query.limit), total: places.length,
    offset: query.offset, limit: query.limit, next_offset: query.offset+query.limit<places.length ? query.offset+query.limit : null };
}
