#!/usr/bin/env bash
# State reader for `paperfolk snapshot <tag>` (Postgres example).
# Copy this file as snapshot.sh and adapt the query to your schema.
#
# Rules:
#   - READ-ONLY: a user with SELECT only, and a READ ONLY transaction.
#   - Write a single JSON document to stdout (warnings go to stderr).
#   - Paperfolk passes the tag (S_0, S_1, S_1b, S_2…) as the last argument
#     and in PAPERFOLK_TAG. Give every item a stable `id` in every list
#     (nested lists too): lists without `id` are compared by position, so
#     adding one item can make another look like it changed.
set -euo pipefail
tag="${1:?usage: snapshot.sh <tag>}"
: "${PAPERFOLK_READ_ONLY:?run it through npx paperfolk snapshot}"

PGURL="${COMANDA_RO_URL:-postgres://paperfolk_ro@127.0.0.1:5432/comanda_rehearsal}"

psql "$PGURL" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
BEGIN TRANSACTION READ ONLY;
SELECT json_build_object(
  'captured_at', now(),
  'accounts', (
    SELECT coalesce(json_agg(json_build_object(
      'id', v.slug,
      'name', v.name,
      'tables', (SELECT count(*) FROM tables t WHERE t.venue_id = v.id),
      'bookings', (
        SELECT coalesce(json_agg(json_build_object(
          'id', r.id, 'status', r.status, 'covers', r.covers, 'table', r.table_id
        ) ORDER BY r.id), '[]'::json)
        FROM reservations r WHERE r.venue_id = v.id
      )
    ) ORDER BY v.slug), '[]'::json)
    FROM venues v WHERE v.slug IN ('harbor-tavern')
  )
);
COMMIT;
SQL
echo "snapshot $tag read" >&2
