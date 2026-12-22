#!/usr/bin/env bash
# Prova generale con dati FINTI: un database come quello storico (migrazioni 0001–0028, 8 account inventati nei formati
# trovati in produzione), poi copia cifrata e collaudo con gli stessi script che useremo sui dati veri.
#   tools/storico/prova-generale.sh            tutto deve passare
#   tools/storico/prova-generale.sh guasto     un documento rovinato: il collaudo DEVE accorgersene
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); . "$HERE/server.sh"
start_server; sql -c "alter database postgres owner to postgres"
sql -f "$ROOT/tests/db/supabase.sql" >/dev/null
sql >/dev/null <<'SQL'
create role authenticator;
alter table auth.users add column aud text, add column role text, add column encrypted_password text;
create table auth.identities (id uuid primary key, user_id uuid references auth.users(id) on delete cascade, provider text, provider_id text, email text);
alter table storage.objects drop column id, add column id uuid primary key default gen_random_uuid(), add column owner uuid, add column metadata jsonb;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
drop function net.http_post(text, jsonb, jsonb, int);
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ select 1::bigint $$;
SQL
supabase_grants; sql -c "grant create on schema public to postgres; alter table storage.objects owner to postgres; alter table storage.buckets owner to postgres; alter table auth.users owner to postgres; grant usage on schema auth,storage,cron,net to postgres"
for f in "$ROOT"/supabase/migrations/00*.sql; do case $f in */0029*|*/003*) ;; *) owner -f "$f" >/dev/null 2>"$WORK/err" || { cat "$WORK/err" >&2; die "$f"; };; esac; done
cat > "$WORK/dati.ts" <<TS
import { computeMonth, defaultSettings, emptyInvestments } from '$ROOT/src/engine'
const q = (v: unknown) => "'" + (typeof v === 'string' ? v : JSON.stringify(v)).replaceAll("'", "''") + "'"
void computeMonth
const cats = ['groceries', 'fixedCosts', 'eatingOut', 'funShopping', 'salary']
for (let u = 1; u <= 8; u++) {
  const id = '10000000-0000-4000-8000-00000000000' + u
  const settings: any = defaultSettings({ firstMonth: { year: 2026, month: 9 } })
  const known = settings.categories.map((c: any) => c.id), income = settings.categories.find((c: any) => c.type === 'income').id
  const spend = cats.filter(c => known.includes(c) && c !== income)
  const transactions = Array.from({ length: [55, 0, 3, 12, 20, 1, 30, 8][u - 1] }, (_, i) => ({ id: 't' + u + '-' + i, amount: i % 9 === 0 ? 1500.25 + i : 3.33 * (i + 1),
    category: i % 9 === 0 ? income : spend[i % spend.length], date: '2026-' + String(9 + i % 4).padStart(2, '0') + '-' + String(1 + i % 20).padStart(2, '0'), description: "prova d'àccento €" + i, updatedAt: '2026-12-01T10:00:00Z' }))
  const d: any = { version: 1, settings, transactions, settingsUpdatedAt: '2026-12-01T10:00:00Z', activity: ['2026-12-01'] }
  if (u % 4 === 1) { delete settings.events; settings.schema = 3; settings.recurring = [{ name: 'Affitto', amount: 500, day: 5, category: 'fixedCosts' }] }
  if (u % 4 === 2) { delete settings.events; delete settings.schema; settings.recurring = [] }
  if (u === 4) d.investments = { ...emptyInvestments(), holdings: [{ id: 'h1', name: 'ETF', units: 12.5, avgPrice: 80.1 }] }
  if (u === 5) { d.goals = [{ id: 'g', name: 'Viaggio', target: 900, contributions: [{ id: 'c', date: '2026-11-02', amount: 50 }] }]; d.deleted = { via: '2026-11-01T00:00:00Z' } }
  console.log("insert into auth.users(id,email,aud,role,encrypted_password) values (" + q(id) + "," + q('persona' + u + '@synthetic.invalid') + ",'authenticated','authenticated','SEGRETO-FINTO');")
  console.log("insert into auth.identities values (gen_random_uuid()," + q(id) + ",'email'," + q(id) + "," + q('persona' + u + '@synthetic.invalid') + ");")
  console.log("insert into public.user_data(user_id,data,updated_at) values (" + q(id) + "," + q(d) + ",'2026-12-01T10:00:00Z');")
}
TS
cat > "$WORK/go.mjs" <<JS
import { rolldown } from '$ROOT/node_modules/rolldown/dist/index.mjs'
await (await rolldown({ input: '$WORK/dati.ts', platform: 'node', logLevel: 'silent' })).write({ file: '$WORK/dati.mjs', format: 'esm', codeSplitting: false })
JS
node "$WORK/go.mjs"; node "$WORK/dati.mjs" > "$WORK/dati.sql"; sql -f "$WORK/dati.sql"
sql -c "insert into public.push_subscriptions(endpoint,p256dh,auth_key) values ('https://push.invalid/1','a','b')" >/dev/null
[ "${1:-}" != guasto ] || sql -c "update public.user_data set data=jsonb_set(data,'{transactions}',(data->'transactions')||(data->'transactions'->0)) where user_id='10000000-0000-4000-8000-000000000003'"
age-keygen -o "$WORK/chiave" 2>/dev/null; age-keygen -y "$WORK/chiave" > "$WORK/chiave.pub"
"$ROOT/tools/alpha/backup/backup.sh" --storico --ref gnwwopzmyfjmbdwkvics --local "$SOCK" --user supabase_admin --key-pub "$WORK/chiave.pub" --out "$WORK/copie" 2>&1 | grep -v "^[1-4]/4" || true
BK=$(ls -d "$WORK"/copie/storico-*)
for f in "$BK"/*.age; do ! age -d -i "$WORK/chiave" "$f" | grep -qa SEGRETO-FINTO || die "una password è finita nella copia"; done
! grep -rqa "synthetic.invalid\|SEGRETO" "$BK" || die "dati in chiaro nella copia"
"$PG/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null
set +e; "$HERE/collaudo.sh" "$BK" "$WORK/chiave"; code=$?; set -e
! grep -qE "synthetic.invalid|t[1-8]-[0-9]|prova d|10000000-" "$BK"/COLLAUDO-*.txt || die "il rapporto contiene dati"
if [ "${1:-}" = guasto ]; then [ $code != 0 ] && echo "OK: il guasto è stato visto" || die "il guasto NON è stato visto"; else exit $code; fi
