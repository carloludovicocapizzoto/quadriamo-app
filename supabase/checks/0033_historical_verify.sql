-- Controllo di sola lettura dopo la 0033 (database storico). Se finisce senza errori, è tutto a posto.
begin transaction read only;
do $$ declare r text; t text; f text; begin
 if current_user<>'postgres' then raise exception 'QSYNC_CHECK_FAILED: esegui come postgres'; end if;
 foreach t in array array['heads','history','receipts','policy','daily_usage','legacy_copies','portfolio_writer_context'] loop
  if not exists(select 1 from pg_class where oid=to_regclass('qsync_private.'||t) and relrowsecurity) then
   raise exception 'QSYNC_CHECK_FAILED: tabella % assente o senza RLS',t; end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,'qsync_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') then
    raise exception 'QSYNC_CHECK_FAILED: % può accedere a %',r,t; end if;
  end loop;
 end loop;
 foreach f in array array['public.qsync_read()','public.qsync_write_v2(text,uuid,text)','public.qsync_write_portfolio_v1(text,uuid,text)'] loop
  if not has_function_privilege('authenticated',f,'execute') or has_function_privilege('anon',f,'execute')
    or has_function_privilege('service_role',f,'execute') then raise exception 'QSYNC_CHECK_FAILED: permessi di %',f; end if;
 end loop;
 foreach f in array array['public.qsync_activate()','public.qsync_write(text,uuid,jsonb)'] loop
  if has_function_privilege('authenticated',f,'execute') then raise exception 'QSYNC_CHECK_FAILED: % ancora aperta',f; end if;
 end loop;
 if not (has_table_privilege('authenticated','public.user_data','SELECT') and has_table_privilege('authenticated','public.user_data','INSERT')
   and has_table_privilege('authenticated','public.user_data','UPDATE')) then raise exception 'QSYNC_CHECK_FAILED: l''app vecchia non può più salvare'; end if;
 if has_table_privilege('anon','public.user_data','SELECT,INSERT,UPDATE,DELETE')
   or has_table_privilege('service_role','public.user_data','INSERT,UPDATE,DELETE') then raise exception 'QSYNC_CHECK_FAILED: permessi di user_data'; end if;
 if (select count(*) from pg_trigger where tgrelid='public.user_data'::regclass and tgenabled='O'
   and tgname in ('qsync_before_write','qsync_after_write','qsync_portfolio_compat_insert','qsync_portfolio_compat_update'))<>4 then
  raise exception 'QSYNC_CHECK_FAILED: mancano protezioni su user_data'; end if;
 -- L'impronta dell'ultima revisione deve corrispondere al documento: niente è cambiato di nascosto.
 if exists(select 1 from public.user_data u left join qsync_private.heads h using(user_id)
   left join qsync_private.history x on x.user_id=u.user_id and x.revision=h.revision
   where x.document_hash is distinct from encode(sha256(convert_to(u.data::text,'UTF8')),'hex')) then
  raise exception 'QSYNC_CHECK_FAILED: un documento non corrisponde alla sua revisione'; end if;
end $$;
select (select count(*) from public.user_data) as documenti,
 (select count(*) from qsync_private.heads where protected) as passati_alla_nuova_app,
 (select count(*) from qsync_private.heads where not protected) as ancora_con_la_vecchia,
 (select count(*) from qsync_private.legacy_copies) as copie_di_prima;
commit;
