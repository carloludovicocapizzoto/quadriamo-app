-- Uscita di emergenza: da usare SOLO se si rimette online l'app vecchia dopo la 0033.
-- Riapre all'app vecchia gli account già passati alla nuova. I dati restano quelli di adesso, niente torna indietro.
-- Chi ha registrato compravendite con la nuova app resta chiuso (sola lettura): l'app vecchia non le conosce e le rovinerebbe.
begin;
update qsync_private.heads set protected=false where protected and portfolio_schema=0;
select count(*) as ancora_chiusi from qsync_private.heads where protected;
commit;
