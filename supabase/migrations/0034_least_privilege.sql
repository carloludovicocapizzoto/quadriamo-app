-- Permessi minimi: toglie dalle tabelle quello che Supabase concede di partenza e che l'app non usa mai.
-- Oggi non è una falla: le regole per riga (RLS) bloccano già tutto. Qui si aggiunge una seconda porta chiusa, così un errore
-- futuro in una regola non basta ad aprire una tabella. L'app, l'area admin e le funzioni del server non cambiano:
-- le scritture qui sotto passano solo da funzioni security definer o dal ruolo del server.
-- Si esegue dopo la 0033 (database storico). Rieseguire non cambia niente. Per tornare indietro: supabase/checks/0034_undo.sql.
begin;
set local lock_timeout = '5s';

-- 1. Svuotare una tabella non rispetta le regole per riga: nessun utente deve poterlo fare.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 2. Tabelle che scrive solo il server: gli utenti al massimo le leggono, con le regole che già ci sono.
do $$
declare t text;
begin
  foreach t in array array['admin_keys', 'admins', 'news_items', 'news_sources', 'news_sent', 'push_reminders',
    'push_subscriptions', 'research_answers', 'shared_invites', 'storage_trash', 'subscriptions'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

-- 3. Funzione del trigger di registrazione: la chiama il database, nessun altro.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 4. Due funzioni di controllo («select true») senza percorso di ricerca fisso.
alter function public.site_feedback_ready() set search_path = '';
alter function public.privacy_retention_ready() set search_path = '';

-- Se qualcosa non torna, si annulla tutto.
do $$
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(role)
    where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege(r.role, c.oid, 'truncate')) then
    raise exception 'QUADRIAMO_0034: resta un permesso di svuotare una tabella';
  end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) then
    raise exception 'QUADRIAMO_0034: una tabella non ha le regole per riga';
  end if;
end $$;
commit;
