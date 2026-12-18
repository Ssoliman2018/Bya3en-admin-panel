/*
 * Bayya3een | بياعين — Audit log (Phase 0)
 *
 * Every insert, update and delete on the sensitive tables is written to
 * public.audit_log by a trigger, with the name of the person who did it and
 * the values before and after. Because it is a trigger, no screen, RPC or
 * direct API call can skip it.
 *
 * The log is append-only: admins can read it, nobody can write, edit or
 * delete rows through the API. Only the trigger function writes to it.
 */

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_name text not null,
  actor_kind text not null check (actor_kind in ('admin', 'merchant', 'user', 'system')),
  table_name text not null,
  row_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  before jsonb,
  after jsonb
);

create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_row_idx on public.audit_log (table_name, row_id, at desc);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, at desc);

alter table public.audit_log enable row level security;

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

drop policy if exists audit_log_admin_read on public.audit_log;
create policy audit_log_admin_read
  on public.audit_log for select
  to authenticated
  using (public.is_platform_admin());

-- Who is acting right now: the admin's team name, the merchant's store, the
-- signed-in user's email, or the system (no signed-in user, e.g. SQL editor,
-- service role, scheduled jobs).
create or replace function public.audit_actor()
returns table (actor_id uuid, actor_name text, actor_kind text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    return query select null::uuid, 'النظام'::text, 'system'::text;
    return;
  end if;

  select t.name into v_name from public.admin_team t where t.auth_user_id = v_uid;
  if found then
    return query select v_uid, v_name, 'admin'::text;
    return;
  end if;

  select 'تاجر: ' || m.store_name into v_name from public.merchants m where m.auth_user_id = v_uid;
  if found then
    return query select v_uid, v_name, 'merchant'::text;
    return;
  end if;

  select u.email into v_name from auth.users u where u.id = v_uid;
  return query select v_uid, coalesce(v_name, 'مستخدم'), 'user'::text;
end;
$$;

revoke all on function public.audit_actor() from public, anon;
grant execute on function public.audit_actor() to authenticated;

-- Display name only, for columns that store who made a change.
create or replace function public.audit_actor_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select a.actor_name from public.audit_actor() a;
$$;

revoke all on function public.audit_actor_name() from public, anon;
grant execute on function public.audit_actor_name() to authenticated;

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_before jsonb := v_old;
  v_after jsonb := v_new;
  v_key text;
  v_actor record;
begin
  if tg_op = 'UPDATE' then
    -- Keep only the columns that changed; skip touches of updated_at alone.
    v_before := '{}'::jsonb;
    v_after := '{}'::jsonb;
    for v_key in select jsonb_object_keys(v_new) loop
      if v_key <> 'updated_at' and (v_old -> v_key) is distinct from (v_new -> v_key) then
        v_before := v_before || jsonb_build_object(v_key, v_old -> v_key);
        v_after := v_after || jsonb_build_object(v_key, v_new -> v_key);
      end if;
    end loop;
    if v_after = '{}'::jsonb then
      return null;
    end if;
  end if;

  select * into v_actor from public.audit_actor();

  insert into public.audit_log (actor_id, actor_name, actor_kind, table_name, row_id, action, before, after)
  values (
    v_actor.actor_id,
    v_actor.actor_name,
    v_actor.actor_kind,
    tg_table_name,
    coalesce(
      v_row ->> 'id',
      v_row ->> 'key',
      v_row ->> 'code',
      v_row ->> 'category_id',
      concat_ws('/', v_row ->> 'role_key', v_row ->> 'section_key')
    ),
    lower(tg_op),
    v_before,
    v_after
  );

  return null;
end;
$$;

revoke all on function public.audit_row() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'admin_team', 'admin_roles', 'admin_role_permissions',
    'merchants', 'products', 'categories',
    'orders', 'order_items',
    'affiliates', 'affiliate_withdrawals',
    'category_commission_rates', 'commission_settings', 'commission_campaigns', 'commission_eligibility',
    'merchant_settlements', 'finance_ledger', 'finance_months', 'finance_recon',
    'subscriptions', 'subscription_payments', 'subscription_packages', 'subscription_policy', 'subscription_promos',
    'home_banners', 'home_featured'
  ] loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format(
      'create trigger audit_row after insert or update or delete on public.%I for each row execute function public.audit_row()',
      t
    );
  end loop;
end $$;

-- The commission change log used to say "الإدارة" for every change.
alter table public.commission_change_log
  alter column who set default public.audit_actor_name();
