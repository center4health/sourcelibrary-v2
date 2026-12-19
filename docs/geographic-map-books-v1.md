# Geographic book metadata (geo-v1)

An optional machine-readable response on the existing public map-place route, for atlas integrations and other catalogue readers. No change to the current map client's response shape.

`GET /api/explore/map/city?place=41.9,12.5&format=geo-v1&limit=30&offset=0&types=publication,origin`

- `place` uses the existing 0.1-degree lat,lng key from `mapPlaceKey`; relationship coordinates themselves are [longitude, latitude].
- `types`: publication, author_birth, author_death, origin. These are bibliographic relationships from the existing map snapshot, not named entities mentioned within the text.
- `from`/`to`: inclusive year bounds, BCE supported; undated books remain eligible as in the existing reader.
- `limit`: 1–200, default 30. `offset`: nonnegative integer up to 100000. Response includes total and next_offset (null at the end); stable tie-breaking by id within the existing readable-first, oldest-first sort. Offset pagination is over a mutable snapshot/catalogue, not a transaction-consistent export.
- Each book retains id, title, display_title, author, year, slug, translated and adds book_url, language, relationships and image_rights. The opt-in thumb is null unless conservative external thumbnail reuse checks pass. The existing on-site thumbnail policy is unaffected.
- The holding library's stated rights take precedence. Importer assumptions and old publication dates are not licenses. Restricted/unknown rights, absent required CC attribution, off-CDN URLs, non-thumbnail variants and fenced masters do not produce an external thumbnail. Clients should render credits/license and fall back to text if no thumbnail is available. Do not treat the dataset metadata license as a scan license.
- Invalid opt-in queries return 400; a missing or unavailable snapshot/DB returns 503 with no-store, rather than masquerading as an empty place. Successful empty queries return the same versioned envelope with an empty books array. Only visible catalogue books are returned.

The route reuses the existing warm map snapshot index and existing per-place batch book lookup, not a request per book. The page limit caps the wire response, not the existing per-place hydration workload. It does not introduce a new index, background job, database migration, CORS policy, authentication change, or scrape any images.

Follow-up proposal: a discoverable, bounded viewport/place index endpoint with snapshot version/coverage, then a stable QID-based mention API (with page/section precision) distinct from publication/origin geography. Do not conflate those two data sets.

Validation: `npm run test:unit -- tests/unit/geographic-map-books.test.ts tests/unit/geographic-map-city-route.test.ts`. A maintainer should run the full suite and preview integration checks before merging.
