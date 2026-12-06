-- Impronta del catalogo e conteggi aggregati: si calcolano uguali sull'origine e sul ripristino.
-- Nessun dato personale: solo nomi di oggetti, impronte md5 e numeri di righe.
-- Schemi applicativi dell'Alpha. Il ruolo che concede un permesso (grantor) e il proprietario sono esclusi:
-- nel ripristino locale cambiano, ma chi ha quali permessi deve restare identico.
\pset format unaligned
\pset tuples_only on
with s(n) as (values ('public'),('qsync_private'),('alpha_http')),
parts as (
select 'columns' part, c.table_schema||'.'||c.table_name||'.'||c.column_name||':'||c.data_type||':'||c.is_nullable||':'||coalesce(c.column_default,'') x
  from information_schema.columns c join s on s.n=c.table_schema
union all
select 'functions', n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||'):'||md5(pg_get_functiondef(p.oid))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace join s on s.n=n.nspname where p.prokind in ('f','p')
union all
select 'rls', n.nspname||'.'||c.relname||':rls='||c.relrowsecurity||':force='||c.relforcerowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace join s on s.n=n.nspname where c.relkind in ('r','p')
union all
select 'policies', schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||array_to_string(roles,',')||':'||coalesce(qual,'')||':'||coalesce(with_check,'')
  from pg_policies join s on s.n=schemaname
union all
select 'table_acl', n.nspname||'.'||c.relname||':'||coalesce(g.rolname,'PUBLIC')||':'||a.privilege_type
  from pg_class c join pg_namespace n on n.oid=c.relnamespace join s on s.n=n.nspname
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a left join pg_roles g on g.oid=a.grantee
  where c.relkind in ('r','p','v','m','S') and a.grantee <> c.relowner
union all
select 'function_acl', n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||'):'||coalesce(g.rolname,'PUBLIC')||':'||a.privilege_type
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace join s on s.n=n.nspname
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles g on g.oid=a.grantee
  where a.grantee <> p.proowner
union all
select 'triggers', n.nspname||'.'||c.relname||'.'||t.tgname||':'||md5(pg_get_triggerdef(t.oid))
  from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join s on s.n=n.nspname where not t.tgisinternal
)
select line from (
  select 1 o, part, 'hash.'||part||'='||md5(string_agg(x, E'\n' order by x)) line from parts group by part
  union all select 2, 'all', 'hash.all='||md5(string_agg(part||':'||x, E'\n' order by part, x)) from parts
) h order by o, part;
-- righe per tabella (solo numeri)
select 'rows.'||table_schema||'.'||table_name||'='||(xpath('/row/c/text()',
    query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_type='BASE TABLE' and (table_schema in ('public','qsync_private','alpha_http')
    or (table_schema, table_name) in (('auth','users'),('auth','identities'),('storage','buckets'),('storage','objects')))
  order by 1;
