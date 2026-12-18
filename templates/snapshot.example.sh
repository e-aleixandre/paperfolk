#!/usr/bin/env bash
# Lector de estado para `paperfolk snapshot <tag>` (ejemplo para Postgres).
# Copia este archivo como snapshot.sh y adapta la consulta a tu esquema.
#
# Reglas:
#   - SOLO LECTURA: usuario con solo SELECT y transacción READ ONLY.
#   - Escribe un único JSON en stdout (los avisos, a stderr).
#   - Paperfolk pasa la etiqueta (S_0, S_1, S_1b, S_2…) como último argumento
#     y en PAPERFOLK_TAG. Usa ids estables en cada colección: el diff empareja
#     por `id`, no por posición.
set -euo pipefail
tag="${1:?uso: snapshot.sh <tag>}"
: "${PAPERFOLK_READ_ONLY:?ejecútalo con paperfolk snapshot}"

PGURL="${COMANDA_RO_URL:-postgres://paperfolk_ro@127.0.0.1:5432/comanda_ensayo}"

psql "$PGURL" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
BEGIN TRANSACTION READ ONLY;
SELECT json_build_object(
  'captured_at', now(),
  'cuentas', (
    SELECT coalesce(json_agg(json_build_object(
      'id', v.slug,
      'nombre', v.name,
      'mesas', (SELECT count(*) FROM tables t WHERE t.venue_id = v.id),
      'reservas', (
        SELECT coalesce(json_agg(json_build_object(
          'id', r.id, 'estado', r.status, 'personas', r.covers, 'mesa', r.table_id
        ) ORDER BY r.id), '[]'::json)
        FROM reservations r WHERE r.venue_id = v.id
      )
    ) ORDER BY v.slug), '[]'::json)
    FROM venues v WHERE v.slug IN ('taberna-del-puerto')
  )
);
COMMIT;
SQL
echo "snapshot $tag leído" >&2
