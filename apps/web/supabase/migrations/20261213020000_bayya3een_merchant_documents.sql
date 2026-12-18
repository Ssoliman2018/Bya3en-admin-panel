/*
 * Bayya3een | بياعين — Merchant documents (Phase 2, step 2)
 *
 * Plan: the merchant signs up with the national ID card and the payout
 * account only; the other documents come within the grace period
 * (platform_settings.merchant_docs_grace_days, 30 days). A merchant whose
 * documents are still missing or rejected after that has its products
 * hidden and its settlements paused automatically.
 *
 * - merchant_document_kinds: which documents, for whom (individual or
 *   company), and whether at signup or later. The final list waits for the
 *   lawyer and accountant, so it is data, not code.
 * - Files go to the private bucket merchant_documents, in the uploader's own
 *   folder <auth user id>/. Only the merchant and the team (merchants
 *   section) can read them, through short signed links.
 * - The team approves or rejects each document; a rejected one is uploaded
 *   again. A merchant can only become active once its signup documents are
 *   approved.
 * - Payout: InstaPay address or mobile wallet number (bank is no longer
 *   offered). The full account is kept for paying settlements.
 */

-- ---------------------------------------------------------------------------
-- Which documents
-- ---------------------------------------------------------------------------
create table if not exists public.merchant_document_kinds (
  kind text primary key,
  name_ar text not null,
  hint_ar text,
  applies_to text not null check (applies_to in ('all', 'ind', 'co')),
  due text not null check (due in ('signup', 'later')),
  sort_order int not null default 0,
  is_active boolean not null default true
);
alter table public.merchant_document_kinds enable row level security;
drop policy if exists merchant_document_kinds_read on public.merchant_document_kinds;
create policy merchant_document_kinds_read on public.merchant_document_kinds
  for select to anon, authenticated using (true);
grant select on public.merchant_document_kinds to anon, authenticated;

insert into public.merchant_document_kinds (kind, name_ar, hint_ar, applies_to, due, sort_order) values
  ('nid_front', 'وش بطاقة الرقم القومي', 'صورة واضحة، الأربع أركان باينين', 'all', 'signup', 1),
  ('nid_back', 'ضهر بطاقة الرقم القومي', 'صورة واضحة، الأربع أركان باينين', 'all', 'signup', 2),
  ('tax_card', 'البطاقة الضريبية', 'صورة أو PDF', 'all', 'later', 3),
  ('commercial_register', 'السجل التجاري', 'مستخرج حديث، صورة أو PDF', 'co', 'later', 4)
on conflict (kind) do nothing;

-- ---------------------------------------------------------------------------
-- Merchant: full payout account and the documents deadline
-- ---------------------------------------------------------------------------
alter table public.merchants
  add column if not exists payout_account text,
  add column if not exists docs_due_at timestamptz;
comment on column public.merchants.payout_account is 'Full InstaPay address or wallet number, for paying settlements. Team only.';
comment on column public.merchants.docs_due_at is 'Missing or rejected documents after this time hide the products and pause settlements. Null = merchant from before Phase 2.';

alter table public.merchants drop constraint if exists merchants_payout_method_check;
alter table public.merchants add constraint merchants_payout_method_check
  check (payout_method is null or payout_method in ('ip', 'wallet', 'bank'));

-- ---------------------------------------------------------------------------
-- Uploaded documents: one current file per merchant and kind
-- ---------------------------------------------------------------------------
create table if not exists public.merchant_documents (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  kind text not null references public.merchant_document_kinds (kind),
  path text not null,
  file_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason text,
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_by_name text,
  unique (merchant_id, kind),
  check (status <> 'rejected' or reject_reason is not null)
);
create index if not exists merchant_documents_status_idx on public.merchant_documents (status);

create or replace function public.merchant_docs_admin(p_level text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin()
      or case p_level
           when 'edit' then public.admin_section_access('merchants') = 'edit'
           else public.admin_section_access('merchants') in ('view', 'edit')
         end;
$$;
revoke all on function public.merchant_docs_admin(text) from public;
grant execute on function public.merchant_docs_admin(text) to authenticated;

alter table public.merchant_documents enable row level security;
drop policy if exists merchant_documents_read on public.merchant_documents;
create policy merchant_documents_read on public.merchant_documents
  for select to authenticated
  using (
    public.merchant_docs_admin('view')
    or merchant_id in (select m.id from public.merchants m where m.auth_user_id = auth.uid())
  );
revoke all on public.merchant_documents from anon, authenticated;
grant select on public.merchant_documents to authenticated;

drop trigger if exists audit_row on public.merchant_documents;
create trigger audit_row after insert or update or delete on public.merchant_documents
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Private bucket
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('merchant_documents', 'merchant_documents', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists merchant_documents_owner_insert on storage.objects;
create policy merchant_documents_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'merchant_documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists merchant_documents_read on storage.objects;
create policy merchant_documents_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'merchant_documents'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.merchant_docs_admin('view'))
  );

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.merchant_doc_path_ok(p_uid uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_path ~ ('^' || p_uid::text || '/[A-Za-z0-9._-]+$'), false)
     and exists (select 1 from storage.objects o where o.bucket_id = 'merchant_documents' and o.name = p_path);
$$;
revoke all on function public.merchant_doc_path_ok(uuid, text) from public;

-- Documents still missing or rejected, among those this merchant needs.
create or replace function public.merchant_docs_missing(p_merchant uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from public.merchant_document_kinds k
    join public.merchants m on m.id = p_merchant
    left join public.merchant_documents d on d.merchant_id = m.id and d.kind = k.kind
   where k.is_active
     and (k.applies_to = 'all' or k.applies_to = m.business_kind)
     and (d.id is null or d.status = 'rejected');
$$;
revoke all on function public.merchant_docs_missing(uuid) from public;

create or replace function public.merchant_docs_overdue(p_merchant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select m.docs_due_at < now() from public.merchants m where m.id = p_merchant), false)
     and public.merchant_docs_missing(p_merchant) > 0;
$$;
revoke all on function public.merchant_docs_overdue(uuid) from public;
grant execute on function public.merchant_docs_overdue(uuid) to authenticated;

-- Products are hidden while documents are overdue (and settlements paused, Phase 2 step 5).
CREATE OR REPLACE FUNCTION public.merchant_hidden_reason(p_merchant uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with m as (select status from public.merchants where id = p_merchant),
  pol as (select merchant_expiry, merchant_grace from public.subscription_policy where id = 'default'),
  s as (
    select status, ends_at from public.subscriptions
    where party_type = 'merchant' and owner_code = p_merchant::text
    order by ends_at desc limit 1
  )
  select case
    when not exists (select 1 from m) then 'التاجر مش موجود'
    when (select status from m) = 'suspended' then 'التاجر موقوف'
    when (select status from m) <> 'active' then 'حساب التاجر لسه بيتراجع'
    when public.merchant_docs_overdue(p_merchant) then 'المستندات ناقصة والمهلة خلصت'
    when not exists (select 1 from s) then 'مفيش اشتراك'
    when (select status from s) = 'active' and (select ends_at from s) >= current_date then null
    when coalesce((select merchant_expiry from pol), 'grace_then_hide') = 'keep' then null
    when coalesce((select merchant_expiry from pol), 'grace_then_hide') = 'hide_now' then 'الاشتراك منتهي'
    when (select status from s) = 'active'
      and current_date - (select ends_at from s) <= coalesce((select merchant_grace from pol), 7) then null
    else 'الاشتراك منتهي من أكتر من ' || coalesce((select merchant_grace from pol), 7) || ' أيام'
  end;
$function$;

-- ---------------------------------------------------------------------------
-- Signup: national ID files + payout account. Tax and register numbers are
-- optional now (their documents come within the grace period).
-- ---------------------------------------------------------------------------
drop function if exists public.register_merchant(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text[], text);

create or replace function public.register_merchant(
  p_contact_name text,
  p_phone text,
  p_email text,
  p_store_name text,
  p_kind text,
  p_national_id text,
  p_tax_id text,
  p_cr_number text,
  p_category text,
  p_governorate text,
  p_area text,
  p_address text,
  p_payout_method text,
  p_payout_account text,
  p_documents jsonb,
  p_package text
)
returns table (id uuid, status public.merchant_status, marketplace_fee_pct numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_contact text := btrim(coalesce(p_contact_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_store text := btrim(coalesce(p_store_name, ''));
  v_nid text := regexp_replace(coalesce(p_national_id, ''), '\D', '', 'g');
  v_tax text := regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g');
  v_cr text := regexp_replace(coalesce(p_cr_number, ''), '\D', '', 'g');
  v_acct text := lower(btrim(coalesce(p_payout_account, '')));
  v_docs jsonb := coalesce(p_documents, '[]'::jsonb);
  v_doc jsonb;
  v_id uuid;
  v_fee numeric;
  v_grace int;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from merchants m where m.auth_user_id = v_uid) then
    raise exception 'already_registered' using errcode = '23505';
  end if;
  if char_length(v_contact) < 5 or char_length(v_contact) > 120 or v_contact !~ '\s' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if v_email !~ '^\S+@\S+\.\S+$' or char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if char_length(v_store) < 3 or char_length(v_store) > 120 then
    raise exception 'invalid_store' using errcode = '22023';
  end if;
  if p_kind not in ('ind', 'co') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if v_nid !~ '^[0-9]{14}$' then
    raise exception 'invalid_national_id' using errcode = '22023';
  end if;
  if v_tax <> '' and v_tax !~ '^[0-9]{9}$' then
    raise exception 'invalid_tax_id' using errcode = '22023';
  end if;
  if p_kind = 'co' and v_cr <> '' and v_cr !~ '^[0-9]{4,}$' then
    raise exception 'invalid_cr' using errcode = '22023';
  end if;
  if not exists (select 1 from categories c where c.id = p_category) then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if not ((p_payout_method = 'ip' and v_acct ~ '^[a-z0-9._-]{2,40}@instapay$')
          or (p_payout_method = 'wallet' and v_acct ~ '^01[0125][0-9]{8}$')) then
    raise exception 'invalid_payout' using errcode = '22023';
  end if;
  if jsonb_typeof(v_docs) <> 'array' then
    raise exception 'missing_documents' using errcode = '22023';
  end if;
  -- Every signup document, each a file this user uploaded.
  if exists (
    select 1 from merchant_document_kinds k
     where k.is_active and k.due = 'signup' and (k.applies_to = 'all' or k.applies_to = p_kind)
       and not exists (
         select 1 from jsonb_array_elements(v_docs) d
          where d->>'kind' = k.kind and merchant_doc_path_ok(v_uid, d->>'path')
       )
  ) then
    raise exception 'missing_documents' using errcode = '22023';
  end if;
  if p_package is not null and not exists (
    select 1 from subscription_packages sp where sp.id = p_package and sp.party_type = 'merchant' and sp.is_active
  ) then
    raise exception 'invalid_package' using errcode = '22023';
  end if;
  if exists (select 1 from merchants m where m.phone_hash = md5(v_phone)) then
    raise exception 'phone_taken' using errcode = '23505';
  end if;

  v_fee := merchant_category_fee(p_category);
  select coalesce(ps.merchant_docs_grace_days, 30) into v_grace from platform_settings ps limit 1;

  insert into merchants (
    store_name, legal_name, contact_name, phone, email, city, governorate, category_id, marketplace_fee_pct,
    status, national_id_masked, tax_id_masked, cr_number, business_kind, area, pickup_address, payout_method,
    payout_account_masked, payout_account, documents, requested_package_id, phone_hash, notes, auth_user_id, account_id,
    docs_due_at
  ) values (
    v_store,
    case when p_kind = 'co' then v_store || ' للتجارة' else v_contact || ' (' || v_store || ')' end,
    v_contact,
    substr(v_phone, 1, 3) || ' •••• ' || substr(v_phone, 8, 4),
    v_email,
    nullif(btrim(coalesce(p_area, '')), ''),
    nullif(btrim(coalesce(p_governorate, '')), ''),
    p_category,
    v_fee,
    'pending',
    '•••••••••• ' || right(v_nid, 4),
    case when v_tax <> '' then 'TX ••• ' || right(v_tax, 3) end,
    case when p_kind = 'co' and v_cr <> '' then 'CR ' || v_cr end,
    p_kind,
    nullif(btrim(coalesce(p_area, '')), ''),
    nullif(btrim(coalesce(p_address, '')), ''),
    p_payout_method,
    case when p_payout_method = 'ip' then v_acct else substr(v_acct, 1, 3) || ' •••• ' || right(v_acct, 4) end,
    v_acct,
    array(select distinct d->>'kind' from jsonb_array_elements(v_docs) d order by 1),
    p_package,
    md5(v_phone),
    'تسجيل ذاتي من لوحة التاجر',
    v_uid,
    v_uid,
    now() + make_interval(days => v_grace)
  )
  returning merchants.id into v_id;

  -- Signup and any later documents sent along, each once.
  for v_doc in
    select distinct on (d->>'kind') d
      from jsonb_array_elements(v_docs) d
      join merchant_document_kinds k on k.kind = d->>'kind' and k.is_active
                                     and (k.applies_to = 'all' or k.applies_to = p_kind)
     where merchant_doc_path_ok(v_uid, d->>'path')
  loop
    insert into merchant_documents (merchant_id, kind, path, file_name)
    values (v_id, v_doc->>'kind', v_doc->>'path', left(coalesce(nullif(btrim(v_doc->>'name'), ''), 'document'), 200));
  end loop;

  return query select v_id, 'pending'::public.merchant_status, v_fee;
end;
$$;
revoke all on function public.register_merchant(text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.register_merchant(text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Merchant: upload a document (a missing one, or again after a rejection)
-- ---------------------------------------------------------------------------
create or replace function public.merchant_upload_document(p_kind text, p_path text, p_file_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_merchant public.merchants%rowtype;
  v_status text;
begin
  select * into v_merchant from merchants m where m.auth_user_id = auth.uid();
  if not found or v_merchant.status = 'rejected' then
    raise exception 'not_a_merchant' using errcode = '42501';
  end if;
  if not exists (
    select 1 from merchant_document_kinds k
     where k.kind = p_kind and k.is_active and (k.applies_to = 'all' or k.applies_to = v_merchant.business_kind)
  ) then
    raise exception 'invalid_document_kind' using errcode = '22023';
  end if;
  if not merchant_doc_path_ok(auth.uid(), p_path) then
    raise exception 'invalid_document_file' using errcode = '22023';
  end if;

  select d.status into v_status from merchant_documents d where d.merchant_id = v_merchant.id and d.kind = p_kind for update;
  if v_status = 'approved' then
    raise exception 'document_already_approved' using errcode = '22023';
  end if;

  insert into merchant_documents (merchant_id, kind, path, file_name)
  values (v_merchant.id, p_kind, p_path, left(coalesce(nullif(btrim(p_file_name), ''), 'document'), 200))
  on conflict (merchant_id, kind) do update
    set path = excluded.path,
        file_name = excluded.file_name,
        status = 'pending',
        reject_reason = null,
        uploaded_at = now(),
        reviewed_at = null,
        reviewed_by = null,
        reviewed_by_name = null;
  return 'pending';
end;
$$;
revoke all on function public.merchant_upload_document(text, text, text) from public;
grant execute on function public.merchant_upload_document(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Merchant: my documents, the deadline, and whether products are hidden for it
-- ---------------------------------------------------------------------------
create or replace function public.merchant_my_documents()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_merchant public.merchants%rowtype;
begin
  select * into v_merchant from merchants m where m.auth_user_id = auth.uid();
  if not found then
    raise exception 'not_a_merchant' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'dueAt', v_merchant.docs_due_at,
    'missing', merchant_docs_missing(v_merchant.id),
    'overdue', merchant_docs_overdue(v_merchant.id),
    'docs', coalesce((
      select jsonb_agg(jsonb_build_object(
          'kind', k.kind, 'name', k.name_ar, 'hint', k.hint_ar, 'due', k.due,
          'status', coalesce(d.status, 'missing'), 'reason', d.reject_reason,
          'fileName', d.file_name, 'uploadedAt', d.uploaded_at)
        order by k.sort_order)
        from merchant_document_kinds k
        left join merchant_documents d on d.merchant_id = v_merchant.id and d.kind = k.kind
       where k.is_active and (k.applies_to = 'all' or k.applies_to = v_merchant.business_kind)
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.merchant_my_documents() from public;
grant execute on function public.merchant_my_documents() to authenticated;

-- ---------------------------------------------------------------------------
-- Team: approve or reject one document
-- ---------------------------------------------------------------------------
create or replace function public.review_merchant_document(p_document uuid, p_approve boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_status text;
begin
  if not merchant_docs_admin('edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not p_approve and (v_reason is null or char_length(v_reason) > 300) then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  update merchant_documents d
     set status = case when p_approve then 'approved' else 'rejected' end,
         reject_reason = case when p_approve then null else v_reason end,
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         reviewed_by_name = admin_name()
   where d.id = p_document
  returning d.status into v_status;
  if v_status is null then
    raise exception 'document_not_found' using errcode = 'P0002';
  end if;
  return v_status;
end;
$$;
revoke all on function public.review_merchant_document(uuid, boolean, text) from public;
grant execute on function public.review_merchant_document(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A self-registered merchant becomes active only with approved signup documents
-- ---------------------------------------------------------------------------
create or replace function public.merchants_require_signup_docs()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'active' and old.status is distinct from 'active' and new.docs_due_at is not null
     and exists (
       select 1 from merchant_document_kinds k
        where k.is_active and k.due = 'signup' and (k.applies_to = 'all' or k.applies_to = new.business_kind)
          and not exists (
            select 1 from merchant_documents d
             where d.merchant_id = new.id and d.kind = k.kind and d.status = 'approved'
          )
     ) then
    raise exception 'signup_docs_not_approved'
      using hint = 'Approve the national ID documents before activating the merchant.';
  end if;
  return new;
end;
$$;
drop trigger if exists merchants_require_signup_docs on public.merchants;
create trigger merchants_require_signup_docs
  before update of status on public.merchants
  for each row execute function public.merchants_require_signup_docs();
