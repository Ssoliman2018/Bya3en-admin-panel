/*
 * Bayya3een | بياعين — Product weight, dimensions and shipping type (Phase 0)
 *
 * Decision: weight, dimensions and shipping type (standard or bulky) are
 * required for every product; shipping is priced by weight, size and
 * governorate. A merchant who enters them wrong pays the difference.
 *
 * Rule: a product cannot become live without all five values. The check runs
 * only when a product moves into 'live' (insert or status change), so the
 * products already live keep working until the team fills them in.
 */

alter table public.products
  add column if not exists weight_kg numeric(7, 3),
  add column if not exists length_cm numeric(6, 1),
  add column if not exists width_cm numeric(6, 1),
  add column if not exists height_cm numeric(6, 1),
  add column if not exists shipping_type text;

alter table public.products
  drop constraint if exists products_weight_kg_positive,
  drop constraint if exists products_dimensions_positive,
  drop constraint if exists products_shipping_type_valid;

alter table public.products
  add constraint products_weight_kg_positive
    check (weight_kg is null or (weight_kg > 0 and weight_kg <= 1000)),
  add constraint products_dimensions_positive
    check (
      (length_cm is null or (length_cm > 0 and length_cm <= 1000))
      and (width_cm is null or (width_cm > 0 and width_cm <= 1000))
      and (height_cm is null or (height_cm > 0 and height_cm <= 1000))
    ),
  add constraint products_shipping_type_valid
    check (shipping_type is null or shipping_type in ('standard', 'bulky'));

comment on column public.products.weight_kg is 'Shipping weight in kg, packed.';
comment on column public.products.shipping_type is 'standard or bulky (large items priced separately).';

create or replace function public.products_require_shipping()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'live'
     and (tg_op = 'INSERT' or old.status is distinct from 'live')
     and (
       new.weight_kg is null
       or new.length_cm is null
       or new.width_cm is null
       or new.height_cm is null
       or new.shipping_type is null
     ) then
    raise exception 'missing_shipping_data'
      using hint = 'Set weight_kg, length_cm, width_cm, height_cm and shipping_type before publishing.';
  end if;
  return new;
end;
$$;

drop trigger if exists products_require_shipping on public.products;
create trigger products_require_shipping
  before insert or update of status on public.products
  for each row execute function public.products_require_shipping();
