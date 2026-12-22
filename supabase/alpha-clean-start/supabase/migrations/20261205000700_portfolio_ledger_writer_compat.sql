-- Alpha Clean Start only. Install server write protection and a default-closed
-- per-account allowlist before any account can receive portfolio capability.
-- Existing schema-5 edits remain supported until that account is promoted with ledger data.
begin;
set local lock_timeout='5s';

do $$ begin
  if current_user <> 'postgres'
    or to_regclass('public.user_data') is null
    or to_regclass('qsync_private.heads') is null
    or to_regprocedure('public.qsync_read()') is null
    or to_regprocedure('public.qsync_write_v2(text,uuid,text)') is null
    or to_regprocedure('alpha_http.check_request()') is null
    or to_regprocedure('public.alpha_admit_request(text,text)') is null
    or exists (select 1 from pg_catalog.pg_attribute
      where attrelid='qsync_private.heads'::regclass and attname='portfolio_schema' and not attisdropped)
    or to_regprocedure('public.qsync_write_portfolio_v1(text,uuid,text)') is not null
    or to_regprocedure('qsync_private.guard_portfolio_write()') is not null
    or to_regprocedure('qsync_private.contains_portfolio_ledger_markers(jsonb)') is not null
    or to_regprocedure('qsync_private.portfolio_access_enabled(uuid)') is not null
    or to_regprocedure('qsync_private.set_portfolio_access(uuid,boolean)') is not null
    or to_regclass('qsync_private.portfolio_accounts') is not null
    or to_regclass('qsync_private.portfolio_writer_context') is not null then
    raise exception 'QSYNC_PORTFOLIO_PREREQUISITE: expected Alpha protocol-2 writer and gateway; inspect migration history';
  end if;
  if not exists (select 1 from pg_catalog.pg_class
    where oid='public.user_data'::regclass and relrowsecurity
      and pg_catalog.pg_get_userbyid(relowner)='postgres') then
    raise exception 'QSYNC_PORTFOLIO_PREREQUISITE: user_data must remain postgres-owned with RLS';
  end if;
end $$;

-- Serialize the install against all current-document writes. Capability is not
-- visible until commit, after the trigger, RPC, and gateway admission are ready.
lock table qsync_private.heads in share row exclusive mode;
lock table public.user_data in share row exclusive mode;

alter table qsync_private.heads
  add column portfolio_schema smallint not null default 0
    check (portfolio_schema in (0,1));

-- Absence means closed. Only the postgres-owned operator can manage this table;
-- application roles cannot inspect or mutate rollout membership.
create table qsync_private.portfolio_accounts (
  user_id uuid primary key references qsync_private.heads(user_id) on delete cascade,
  enabled boolean not null default false,
  changed_at timestamptz not null default clock_timestamp()
);
alter table qsync_private.portfolio_accounts enable row level security;
revoke all on qsync_private.portfolio_accounts from public,anon,authenticated,service_role;

create function qsync_private.portfolio_access_enabled(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(p_user_id is not null and p_user_id=auth.uid() and exists(
    select 1 from qsync_private.portfolio_accounts a
    join qsync_private.heads h on h.user_id=a.user_id
    where a.user_id=p_user_id and a.enabled and h.protected and not h.paused
  ),false)
$$;
revoke all on function qsync_private.portfolio_access_enabled(uuid) from public,anon,authenticated,service_role;

-- Owner-only management entrypoint. Lock the account head so allowlist changes
-- serialize with the versioned writer's authoritative check.
create function qsync_private.set_portfolio_access(p_user_id uuid,p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from qsync_private.heads where user_id=p_user_id for update;
  if not found then raise exception 'QSYNC_PORTFOLIO_ACCOUNT_NOT_FOUND'; end if;
  if p_enabled then
    insert into qsync_private.portfolio_accounts(user_id,enabled,changed_at)
      values(p_user_id,true,clock_timestamp())
      on conflict(user_id) do update set enabled=true,changed_at=excluded.changed_at;
  else
    delete from qsync_private.portfolio_accounts where user_id=p_user_id;
  end if;
end $$;
revoke all on function qsync_private.set_portfolio_access(uuid,boolean) from public,anon,authenticated,service_role;

-- Any marker key, including an unknown/malformed value, is protected from old-writer replacement.
-- The versioned writer separately requires exact JSON number 1 for supported v1 markers.
create function qsync_private.contains_portfolio_ledger_markers(p_document jsonb)
returns boolean language sql immutable security definer set search_path='' as $$
  select coalesce(
    (jsonb_typeof(p_document#>'{investments}')='object'
      and (p_document#>'{investments}') ? 'ledgerSchema')
    or coalesce((
      select bool_or(jsonb_typeof(h.value)='object' and (
        h.value ? 'tradeLedgerVersion'
        or h.value ? 'opening'
        or h.value ? 'deletedTrades'))
      from jsonb_array_elements(
        case when jsonb_typeof(p_document#>'{investments,holdings}')='array'
          then p_document#>'{investments,holdings}' else '[]'::jsonb end
      ) as h(value)
    ),false),false)
$$;
revoke all on function qsync_private.contains_portfolio_ledger_markers(jsonb) from public,anon,authenticated,service_role;

-- Reconcile any pre-existing v1 documents into the persistent server marker.
update qsync_private.heads h set portfolio_schema=1
from public.user_data u
where u.user_id=h.user_id and qsync_private.contains_portfolio_ledger_markers(u.data);

create table qsync_private.portfolio_writer_context (
  transaction_id bigint not null,
  backend_pid integer not null,
  user_id uuid not null references qsync_private.heads(user_id) on delete cascade,
  primary key(transaction_id,user_id)
);
alter table qsync_private.portfolio_writer_context enable row level security;
revoke all on qsync_private.portfolio_writer_context from public,anon,authenticated,service_role;

create function qsync_private.guard_portfolio_write()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid; promoted boolean; versioned_writer boolean;
begin
  if TG_OP='DELETE' then
    -- Account deletion is an owner-initiated cascade, not a document sync write.
    return old;
  end if;
  owner_id=new.user_id;
  select coalesce(h.portfolio_schema,0)>=1 into promoted
    from qsync_private.heads h where h.user_id=owner_id for update;
  promoted=coalesce(promoted,false);
  select exists(
    select 1 from qsync_private.portfolio_writer_context c
    where c.transaction_id=txid_current()
      and c.backend_pid=pg_backend_pid()
      and c.user_id=owner_id
  ) into versioned_writer;

  if versioned_writer then
    if new.data#>'{investments,ledgerSchema}' is distinct from '1'::jsonb
      or exists(
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(new.data#>'{investments,holdings}')='array'
            then new.data#>'{investments,holdings}' else '[]'::jsonb end
        ) as h(value)
        where jsonb_typeof(h.value)='object' and h.value ? 'tradeLedgerVersion'
          and h.value->'tradeLedgerVersion' is distinct from '1'::jsonb
      ) then
      raise sqlstate 'PT409' using message='QSYNC_PORTFOLIO_MARKER_REQUIRED';
    end if;
  elsif TG_OP='INSERT' then
    if qsync_private.contains_portfolio_ledger_markers(new.data) then
      raise sqlstate 'PT409' using message='QSYNC_PORTFOLIO_WRITER_REQUIRED';
    end if;
  else
    if promoted and not qsync_private.contains_portfolio_ledger_markers(new.data) then
      raise sqlstate 'PT409' using message='QSYNC_PORTFOLIO_DOWNGRADE_BLOCKED';
    end if;
    if (promoted
        or qsync_private.contains_portfolio_ledger_markers(old.data)
        or qsync_private.contains_portfolio_ledger_markers(new.data))
      and old.data->'investments' is distinct from new.data->'investments' then
      raise sqlstate 'PT409' using message='QSYNC_PORTFOLIO_WRITER_REQUIRED';
    end if;
  end if;
  return new;
end $$;
revoke all on function qsync_private.guard_portfolio_write() from public,anon,authenticated,service_role;
create trigger qsync_portfolio_compat_insert
  before insert on public.user_data
  for each row execute function qsync_private.guard_portfolio_write();
create trigger qsync_portfolio_compat_update
  before update of data on public.user_data
  for each row execute function qsync_private.guard_portfolio_write();

create or replace function public.qsync_read() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'protocol',coalesce(h.minimum_protocol,2),'revision',coalesce(h.revision,0)::text,
    'mode',case when h.paused then 'paused' when coalesce(h.protected,true) then 'protected' else 'legacy' end,
    'document',u.data,'activationAllowed',false) ||
      case when qsync_private.portfolio_access_enabled(a.id)
        then jsonb_build_object('portfolioSchema',1) else '{}'::jsonb end
  end
  from (select auth.uid() as id) a
  left join qsync_private.heads h on h.user_id=a.id
  left join public.user_data u on u.user_id=a.id
$$;
revoke all on function public.qsync_read() from public,anon,service_role;
grant execute on function public.qsync_read() to authenticated;

-- Versioned writer for the compatible client. It creates a transaction-local
-- authorization row, then reuses the established CAS, limits, and immutable ACK
-- implementation. The trigger accepts portfolio changes only in this call path.
create function public.qsync_write_portfolio_v1(
  p_expected_revision text,p_operation uuid,p_document_json text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid=auth.uid(); answer jsonb;
begin
  if owner_id is null then raise sqlstate '42501' using message='QSYNC_AUTH_REQUIRED'; end if;
  -- Acquire the account-head lock before the context FK can take KEY SHARE.
  -- This serializes versioned writers in the established CAS lock order.
  perform 1 from qsync_private.heads where user_id=owner_id for update;
  if not found then raise sqlstate 'PT409' using message='QSYNC_UPGRADE_REQUIRED'; end if;
  -- Lock the membership row too. Revocation takes locks in the same order;
  -- under READ COMMITTED this linearizes grant/revoke with writes, while an
  -- older REPEATABLE READ snapshot fails closed if that row changed meanwhile.
  perform 1 from qsync_private.portfolio_accounts where user_id=owner_id for update;
  if not found then
    raise sqlstate '42501' using message='QSYNC_PORTFOLIO_ACCESS_DENIED';
  end if;
  if not qsync_private.portfolio_access_enabled(owner_id) then
    raise sqlstate '42501' using message='QSYNC_PORTFOLIO_ACCESS_DENIED';
  end if;
  insert into qsync_private.portfolio_writer_context(transaction_id,backend_pid,user_id)
    values(txid_current(),pg_backend_pid(),owner_id);
  answer=public.qsync_write_v2(p_expected_revision,p_operation,p_document_json);
  if answer->>'status'='applied' and exists(
    select 1 from public.user_data u where u.user_id=owner_id
      and u.data#>'{investments,ledgerSchema}'='1'::jsonb
  ) then
    update qsync_private.heads set portfolio_schema=1 where user_id=owner_id;
  end if;
  delete from qsync_private.portfolio_writer_context
    where transaction_id=txid_current() and backend_pid=pg_backend_pid() and user_id=owner_id;
  return answer;
exception when others then
  delete from qsync_private.portfolio_writer_context
    where transaction_id=txid_current() and backend_pid=pg_backend_pid() and user_id=owner_id;
  raise;
end $$;
revoke all on function public.qsync_write_portfolio_v1(text,uuid,text) from public,anon,service_role;
grant execute on function public.qsync_write_portfolio_v1(text,uuid,text) to authenticated;

-- The direct Data API gate validates the exact route before any signed proxy request.
create or replace function alpha_http.check_request() returns void
language plpgsql security definer set search_path='' as $$
declare h jsonb; method text; path text; ts text; bytes text; signature text;
  canonical text; expected text; secret_key bytea; max_bytes integer; owner_id uuid;
begin
  owner_id=auth.uid();
  if auth.role() is distinct from 'authenticated' or owner_id is null then
    raise sqlstate '42501' using message='ALPHA_AUTH_REQUIRED';
  end if;
  h=nullif(current_setting('request.headers',true),'')::jsonb;
  method=upper(nullif(current_setting('request.method',true),''));
  path=trim(both '/' from nullif(current_setting('request.path',true),''));
  ts=h->>'x-alpha-ts'; bytes=h->>'x-alpha-bytes'; signature=h->>'x-alpha-signature';
  if method not in ('GET','HEAD','POST','PATCH') or path not in (
    'rpc/alpha_admit_request','rpc/qsync_read','rpc/qsync_write_v2',
    'rpc/qsync_write_portfolio_v1','profiles','subscriptions') then
    raise sqlstate '42501' using message='ALPHA_ROUTE_DENIED';
  end if;
  select secret into secret_key from alpha_http.gateway_key where id;
  if secret_key is null then raise sqlstate 'PT503' using message='ALPHA_GATEWAY_UNCONFIGURED'; end if;
  if ts is null or ts !~ '^[0-9]{10,11}$' or bytes is null or bytes !~ '^(0|[1-9][0-9]{0,7})$'
     or signature is null or signature !~ '^[0-9a-f]{64}$'
     or abs(extract(epoch from clock_timestamp())::bigint-ts::bigint)>30 then
    raise sqlstate '42501' using message='ALPHA_GATEWAY_SIGNATURE_REQUIRED';
  end if;
  select max_body_bytes into max_bytes from alpha_http.policy where id;
  if bytes::integer>max_bytes then raise sqlstate 'PT413' using message='ALPHA_HTTP_BODY_TOO_LARGE'; end if;
  canonical=ts||E'\n'||method||E'\n'||path||E'\n'||owner_id::text||E'\n'||bytes;
  expected=encode(extensions.hmac(convert_to(canonical,'UTF8'),secret_key,'sha256'),'hex');
  if signature is distinct from expected then
    raise sqlstate '42501' using message='ALPHA_GATEWAY_SIGNATURE_REQUIRED';
  end if;
end $$;

create or replace function public.alpha_admit_request(p_route text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid=auth.uid(); b timestamptz; n bigint; p alpha_http.policy;
  allowed boolean=true; retry_after integer;
begin
  if owner_id is null then raise sqlstate '42501' using message='ALPHA_AUTH_REQUIRED'; end if;
  if p_route not in ('rpc/qsync_read','rpc/qsync_write_v2',
       'rpc/qsync_write_portfolio_v1','profiles','subscriptions')
     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise sqlstate '22023' using message='ALPHA_ADMISSION_INVALID';
  end if;
  if p_route='rpc/qsync_write_portfolio_v1'
    and not qsync_private.portfolio_access_enabled(owner_id) then
    return jsonb_build_object('allowed',false,'retry_after_seconds',0,
      'code','QSYNC_PORTFOLIO_ACCESS_DENIED');
  end if;
  select * into strict p from alpha_http.policy where id;
  b=date_trunc('minute',clock_timestamp() at time zone 'UTC') at time zone 'UTC';
  insert into alpha_http.requests values(b,'user',owner_id::text,1)
    on conflict(minute_utc,scope,key) do update set hits=alpha_http.requests.hits+1 returning hits into n;
  if n>p.per_user_minute then allowed=false; end if;
  if p_route in ('rpc/qsync_write_v2','rpc/qsync_write_portfolio_v1') then
    insert into alpha_http.requests values(b,'write',owner_id::text,1)
      on conflict(minute_utc,scope,key) do update set hits=alpha_http.requests.hits+1 returning hits into n;
    if n>p.per_write_minute then allowed=false; end if;
  end if;
  insert into alpha_http.requests values(b,'ip',p_ip_hash,1)
    on conflict(minute_utc,scope,key) do update set hits=alpha_http.requests.hits+1 returning hits into n;
  if n>p.per_ip_minute then allowed=false; end if;
  retry_after=greatest(1,ceil(extract(epoch from b+interval '1 minute'-clock_timestamp()))::integer);
  return jsonb_build_object('allowed',allowed,'retry_after_seconds',case when allowed then 0 else retry_after end);
end $$;

notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
