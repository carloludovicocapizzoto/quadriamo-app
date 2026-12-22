-- Controllo di sola lettura prima della 0033 (database storico, con account). Non modifica niente.
-- Conta gli account e segnala quello che farebbe fermare la migrazione. Nessun contenuto personale nei risultati.
begin transaction read only;
do $$ begin
 if current_user<>'postgres' then raise exception 'QSYNC_CHECK_FAILED: esegui come postgres'; end if;
 if to_regclass('qsync_private.heads') is null then raise exception 'QSYNC_CHECK_FAILED: esegui prima la 0031'; end if;
 if to_regprocedure('public.qsync_write_v2(text,uuid,text)') is not null then raise exception 'QSYNC_CHECK_FAILED: protocollo 2 già installato'; end if;
end $$;
select (select count(*) from auth.users) as account,
 (select count(*) from public.user_data) as documenti,
 (select max(octet_length(data::text)) from public.user_data) as documento_piu_grande_byte,
 (select count(*) from qsync_private.heads where protected or paused) as gia_attivati,
 (select count(*) from qsync_private.receipts) as ricevute_protocollo_1;
commit;
