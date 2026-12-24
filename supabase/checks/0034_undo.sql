-- Annulla la 0034: rimette i permessi che Supabase concede di partenza. Le regole per riga restano come sono.
begin;
do $$
declare t text;
begin
  foreach t in array array['admin_keys', 'admins', 'news_items', 'news_sources', 'push_reminders', 'push_subscriptions', 'research_answers'] loop
    if to_regclass('public.' || t) is not null then execute format('grant insert, update, delete on public.%I to anon, authenticated', t); end if;
  end loop;
  foreach t in array array['shared_invites', 'subscriptions'] loop
    if to_regclass('public.' || t) is not null then execute format('grant insert, update, delete on public.%I to authenticated', t); end if;
  end loop;
end $$;
grant execute on function public.handle_new_user() to anon, authenticated;
commit;
