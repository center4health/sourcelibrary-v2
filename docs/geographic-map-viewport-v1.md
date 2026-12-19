# Geographic viewport discovery (v1)

`GET /api/explore/map/places?bbox=12.2,41.7,12.8,42.1&types=publication,origin&limit=30&offset=0`

The public bibliographic map snapshot is queried with a longitude,latitude bounding box (west,south,east,north); west > east wraps the antimeridian. Full world: -180,-90,180,90. The existing year/type filters and bounded pagination apply. Place keys are the same grid IDs accepted by `/api/explore/map/city?format=geo-v1&place=...`. Coordinates in each result are longitude,latitude. A cell is included if a qualifying recorded location is inside the viewport. City lookup returns the entire cell, so a cell at the edge can include additional nearby associations.

`indexed_candidate_count` counts distinct candidate books from the snapshot, not a fresh count of visible titles; the city endpoint separately gates each returned book on current visibility. Counts are not a complete worldwide catalogue. No book IDs are exposed by viewport discovery. The returned types are bibliographic relationships, not places mentioned in texts.

The two routes share a warm snapshot index within a process (five-minute TTL, single-flight refresh, 30-second failure backoff). Independent serverless instances may have separate caches. The timestamp is retrieval time, not source-build time; pagination is not a transaction-consistent export. Responses are limited to 200 places and invalid/unavailable requests are not cached. The query scans the already-materialized snapshot; it does not run a geospatial database scan or a query per place. No database migration or infrastructure change.

Validate `npm run test:unit -- tests/unit/geographic-map-books.test.ts tests/unit/geographic-map-city-route.test.ts tests/unit/geographic-map-viewport.test.ts`.
