-- Privacy: i tempi di conservazione scritti nell'informativa diventano regole del database (21/12/2026),
-- ed eliminare l'account cancella davvero tutto quello che è legato all'account.
-- 1. Ogni notte: statistiche d'uso (eventi) oltre 180 giorni; feedback e segnalazioni oltre 24 mesi.
-- 2. Ogni notte la funzione report-email (modo "cleanup") toglie gli allegati delle segnalazioni oltre 90 giorni
--    e i file rimasti di chi ha eliminato l'account (cestino qui sotto). Senza la funzione aggiornata non succede niente di male:
--    i file restano finché non la si aggiorna.
-- 3. delete_my_account() cancella anche feedback, segnalazioni e iscrizioni alle notifiche dell'utente, e mette i suoi file
--    (allegati, foto profilo) nel cestino che la funzione svuota la notte stessa.
-- Da eseguire in ogni progetto (produzione e beta), dopo 0027. Rieseguire non cambia niente.

-- ---------- cestino dei file da togliere dall'archivio (lo legge e lo svuota solo il server) ----------
create table if not exists public.storage_trash (
  id      bigint generated always as identity primary key,
  bucket  text not null check (bucket in ('reports', 'avatars')),
  path    text not null check (char_length(path) <= 300),
  at      timestamptz not null default now()
);
alter table public.storage_trash enable row level security;
revoke all on public.storage_trash from public, anon, authenticated;

-- ---------- eliminazione dell'account: tutto quello che è legato all'account ----------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in';
  end if;
  insert into public.storage_trash (bucket, path)
    select 'reports', unnest(r.attachments) from public.tester_reports r where r.user_id = me and cardinality(r.attachments) > 0;
  insert into public.storage_trash (bucket, path) values ('avatars', me::text || '/avatar.webp');
  delete from public.tester_reports where user_id = me;
  delete from public.feedback where user_id = me;
  delete from public.push_subscriptions where user_id = me;
  -- a cascata: user_data, profiles, subscriptions, budget comuni, promemoria
  delete from auth.users where id = me;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- pulizie notturne ----------
select cron.unschedule('quadriamo-usage-events-cleanup') where exists (select 1 from cron.job where jobname = 'quadriamo-usage-events-cleanup');
select cron.schedule('quadriamo-usage-events-cleanup', '45 3 * * *',
  $$ delete from public.usage_events where day < (now() at time zone 'utc')::date - 180 $$);

select cron.unschedule('quadriamo-feedback-cleanup') where exists (select 1 from cron.job where jobname = 'quadriamo-feedback-cleanup');
select cron.schedule('quadriamo-feedback-cleanup', '55 3 * * *',
  $$ delete from public.feedback where created_at < now() - interval '24 months';
     delete from public.tester_reports where created_at < now() - interval '24 months' and cardinality(attachments) = 0 $$);

-- allegati oltre 90 giorni e cestino: li toglie la funzione report-email (indirizzo e segreto dal programma del mattino, come 0027)
create or replace function public.files_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
declare
  cmd text := (select command from cron.job where jobname = 'quadriamo-morning-spend');
  base text := substring(cmd from '(https://[^'']+/functions/v1/)');
  secret text := substring(cmd from '"x-cron-secret"\s*:\s*"([^"]+)"');
begin
  if base is not null and secret is not null then
    perform net.http_post(
      url := base || 'report-email',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
      body := jsonb_build_object('mode', 'cleanup')
    );
  end if;
end $$;
revoke all on function public.files_cleanup() from public, anon, authenticated;

select cron.unschedule('quadriamo-files-cleanup') where exists (select 1 from cron.job where jobname = 'quadriamo-files-cleanup');
select cron.schedule('quadriamo-files-cleanup', '5 4 * * *', $$ select public.files_cleanup() $$);

-- serve solo alla pagina Configurazione dell'area amministratore per sapere se questo script è stato eseguito
create or replace function public.privacy_retention_ready() returns boolean language sql stable as $$ select true $$;
grant execute on function public.privacy_retention_ready() to anon, authenticated;
