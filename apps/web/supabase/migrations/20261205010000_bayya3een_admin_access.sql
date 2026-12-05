-- Bayya3een: only listed team members are platform admins.
--
-- Before this migration is_platform_admin() returned true for any signed-in
-- account that was not a merchant, so every customer, seller, or stranger who
-- signed up could read and change orders, finance and settings. Admin access
-- now comes only from an active admin_team row linked to the auth user.

-- ---------------------------------------------------------------------------
-- 1) Link team members to auth accounts
-- ---------------------------------------------------------------------------

alter table public.admin_team
  add column if not exists auth_user_id uuid unique references auth.users (id) on delete set null,
  add column if not exists is_active boolean not null default true;

-- ---------------------------------------------------------------------------
-- 2) Admin checks
-- ---------------------------------------------------------------------------

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.admin_team t
      where t.auth_user_id = auth.uid()
        and t.is_active
    );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.admin_team t
      where t.auth_user_id = auth.uid()
        and t.is_active
        and t.role_key = 'super'
    );
$$;

revoke all on function public.is_super_admin() from public;
grant execute on function public.is_super_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Only a Super Admin manages the team and its roles
-- ---------------------------------------------------------------------------

drop policy if exists admin_team_admin_all on public.admin_team;
create policy admin_team_admin_read on public.admin_team
  for select to authenticated
  using (public.is_platform_admin());
create policy admin_team_super_write on public.admin_team
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists admin_roles_admin_all on public.admin_roles;
create policy admin_roles_admin_read on public.admin_roles
  for select to authenticated
  using (public.is_platform_admin());
create policy admin_roles_super_write on public.admin_roles
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists admin_role_permissions_admin_all on public.admin_role_permissions;
create policy admin_role_permissions_admin_read on public.admin_role_permissions
  for select to authenticated
  using (public.is_platform_admin());
create policy admin_role_permissions_super_write on public.admin_role_permissions
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 4) Granting access: run from the SQL editor (postgres / service_role only)
--
--   select public.grant_platform_admin('person@example.com', 'super');
--
-- The person must already have an account (signed up or invited).
-- ---------------------------------------------------------------------------

create or replace function public.grant_platform_admin(p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_name text;
  v_id uuid;
begin
  select u.id, coalesce(u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1))
    into v_user, v_name
  from auth.users u
  where lower(u.email) = lower(trim(p_email));

  if v_user is null then
    raise exception 'No account with email %', p_email;
  end if;

  if not exists (select 1 from public.admin_roles r where r.key = p_role) then
    raise exception 'Unknown role %', p_role;
  end if;

  insert into public.admin_team (name, email, role_key, auth_user_id, is_active)
  values (v_name, lower(trim(p_email)), p_role, v_user, true)
  on conflict (email) do update
    set auth_user_id = excluded.auth_user_id,
        role_key = excluded.role_key,
        is_active = true
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.grant_platform_admin(text, text) from public, anon, authenticated;
grant execute on function public.grant_platform_admin(text, text) to service_role;
