#!/usr/bin/env bash
# 40 encaissements envoyés en même temps, base locale jetable, données fictives.
# Usage : PGHOST=… PGPORT=… PGUSER=… bash supabase/tests/rdv_collection_race/run.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../../.." && pwd); db=rdv_collection_race
case "${PGHOST:-}" in /*|localhost|127.0.0.1) ;; *) echo "Base locale uniquement"; exit 1;; esac
dropdb --if-exists "$db"; createdb "$db"; export PGDATABASE=$db
psql -qv ON_ERROR_STOP=1 -f "$here/schema.sql" -f "$root/supabase/migrations/20261228180000_rdv_collection_follow_up.sql"
pay() { # référence, réservation, identifiant, montant
  psql -qtA -c "select coalesce(j->>'error', case when (j->>'already_recorded')::boolean then 'rejeu' else 'ok' end) from (select rdv_collection_pay('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',$1,$2,'manual:$3',7000,0,null,$4,'cash',now(),'33333333-3333-4333-8333-333333333333','manual','Client Fictif',null,now(),'test') j) x"
}
scenario() { # nom, attendu ok, total attendu, filtre
  local ok total; ok=$(sort "$tmp" | uniq -c | tr '\n' ';')
  total=$(psql -qtA -c "select coalesce(sum(gross_cents),0) from rdv_financial_entries where $3")
  echo "$1 : $ok total=$total"; [ "$total" = "$2" ] || { echo "ÉCHEC"; exit 1; }
}
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
E="'google-calendar:fictif0001'"; B="'44444444-4444-4444-8444-444444444444'"
for i in $(seq 1 40); do pay "$E" null "telephone-distinct-$i" 7000 & done >"$tmp"; wait; scenario "40 appareils, un événement Google" 7000 "external_booking_ref=$E"
for i in $(seq 1 40); do pay "'google-calendar:fictif0002'" null "meme-identifiant-rejoue" 2000 & done >"$tmp"; wait; scenario "40 reprises du même envoi" 2000 "external_booking_ref='google-calendar:fictif0002'"
for i in $(seq 1 40); do pay null "$B" "reservation-partiel-$i" 2000 & done >"$tmp"; wait; scenario "40 acomptes de 20 € sur 70 €" 6000 "booking_id=$B"
