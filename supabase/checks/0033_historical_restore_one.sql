-- Riporta UN account alla copia salvata al suo primo salvataggio dalla nuova app (conservata 90 giorni).
-- Si perde quello che la persona ha scritto dopo: prima avvisarla e farle esportare i dati dall'app.
-- Sostituire l'identificativo qui sotto con quello dell'account (Supabase → Authentication → Users → User UID).
begin;
do $$
declare who uuid := '00000000-0000-0000-0000-000000000000'; copy jsonb;
begin
 select document into copy from qsync_private.legacy_copies where user_id=who;
 if copy is null then raise exception 'QSYNC_RESTORE_NO_COPY: nessuna copia per questo account'; end if;
 -- riga tolta e rimessa nella stessa operazione: vale anche per chi ha già il registro delle compravendite, e la revisione avanza
 update qsync_private.heads set protected=false, portfolio_schema=0 where user_id=who;
 delete from public.user_data where user_id=who;
 insert into public.user_data(user_id,data,updated_at) values(who,copy,now());
 update qsync_private.heads set protected=true where user_id=who;
end $$;
commit;
