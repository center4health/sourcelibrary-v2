# Book-level place mentions (v1)

`GET /api/explore/map/mentions?qid=Q220&limit=30&offset=0`

Uses the existing canonical entity read model, behind its existing read-path flag. The indexed document is looked up by exact Wikidata QID and place type, with one batched visible-book query. A disabled or unavailable index returns 503, an unknown indexed place 404, invalid parameters 400. No fallback to a name search or an unbounded legacy scan.

The nightly read model holds up to 500 ranked candidate book IDs, not all mentions. The API preserves that order, filters currently visible titles, reports the visible count *within the available index*, and indicates candidate-index truncation. The source build timestamp is supplied when recorded. The relationship is `mentioned_in`, with book-level evidence only. No page reference, origin, publication place or author birthplace is inferred from this relationship.

Cards share the bibliographic map endpoint's external image policy, canonical links, attribution and metadata projection. Clients can display both map data sources but must keep their relationships and coverage separate. No database changes or background jobs are introduced.

Validate `npm run test:unit -- tests/unit/geographic-map-mentions.test.ts tests/unit/geographic-map-city-route.test.ts` and preview against a representative populated canonical read model before adoption.
