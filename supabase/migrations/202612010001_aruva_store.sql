-- =====================================================================
-- ARUVA JEWELLERS - complete Supabase setup (Postgres + Auth + Storage)
-- Safe to run more than once, and safe to run on top of the older
-- 202611300001 script (it upgrades that schema in place).
--
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run
-- Then run supabase/seed.sql to load the starter catalogue.
-- =====================================================================

-- ---------- Types ----------------------------------------------------
do $$ begin
  create type public.order_status as enum ('placed','confirmed','processing','shipped','delivered','cancelled','refunded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('pending','paid','failed','refunded');
exception when duplicate_object then null; end $$;

-- ---------- Helpers --------------------------------------------------
-- Supabase Auth stores phone numbers WITHOUT the leading "+" (e.g. 919876543210).
-- Everything in our tables uses E.164 with "+", so normalise in one place.
create or replace function public.normalize_phone(p text)
returns text language sql immutable
as $$
  select case
    when p is null or btrim(p) = '' then null
    when left(btrim(p), 1) = '+' then btrim(p)
    else '+' || btrim(p)
  end
$$;

-- ---------- Tables ---------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
do $$ begin
  alter table public.profiles add constraint profile_phone_format check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');
exception when duplicate_object then null; end $$;
create unique index if not exists profiles_phone_unique on public.profiles(phone) where phone is not null;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admin_users where user_id = auth.uid()); $$;
revoke all on function public.is_admin() from public;
-- anon needs execute too: public-read policies call is_admin() and are evaluated for logged-out visitors.
grant execute on function public.is_admin() to anon, authenticated;

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  subtitle text,
  image_path text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  slug text not null unique,
  name text not null,
  category_id uuid references public.categories(id) on delete set null,
  description text not null default '',
  price_paise bigint not null check (price_paise >= 0),
  compare_at_paise bigint check (compare_at_paise is null or compare_at_paise >= price_paise),
  material text,
  finish text,
  colors text[] not null default '{}',
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  is_new boolean not null default false,
  badge text,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_active_category_idx on public.products(is_active, category_id);
create index if not exists products_featured_idx on public.products(is_featured) where is_active;

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,           -- a Storage path in bucket aruva-media OR a full https:// URL
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique(product_id, storage_path)
);
create unique index if not exists product_one_primary_image on public.product_images(product_id) where is_primary;

create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  storage_path text not null,           -- Storage path OR full https:// URL
  target_url text not null default '/collections/all',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  city text not null,
  state text not null,
  postal_code text not null check (postal_code ~ '^[0-9]{6}$'),
  country_code char(2) not null default 'IN',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists addresses_user_idx on public.addresses(user_id);

create table if not exists public.wishlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, product_id)
);

create table if not exists public.coupons (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,32}$'),
  percent_off integer not null check (percent_off between 1 and 100),
  max_discount_paise bigint check (max_discount_paise is null or max_discount_paise >= 0),
  min_subtotal_paise bigint not null default 0 check (min_subtotal_paise >= 0),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  used_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('ARV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id uuid not null references auth.users(id),
  status public.order_status not null default 'placed',
  payment_status public.payment_status not null default 'pending',
  payment_method text not null check (payment_method in ('cod','online')),
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  shipping_address jsonb not null,
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  shipping_paise bigint not null default 0 check (shipping_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  total_paise bigint not null check (total_paise >= 0),
  customer_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.orders add column if not exists coupon_code text;
create index if not exists orders_user_created_idx on public.orders(user_id, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  sku text,
  image_path text,
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity between 1 and 20),
  line_total_paise bigint not null check (line_total_paise >= 0)
);
create index if not exists order_items_order_idx on public.order_items(order_id);

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.newsletter_subscribers (
  email text primary key check (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz not null default now()
);

-- ---------- Profile sync from Auth ----------------------------------
create or replace function public.sync_profile_from_auth()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, full_name, email, phone, email_verified, phone_verified, updated_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    new.email,
    public.normalize_phone(new.phone),
    new.email_confirmed_at is not null,
    new.phone_confirmed_at is not null,
    now()
  )
  on conflict (id) do update set
    email = excluded.email,
    phone = excluded.phone,
    email_verified = excluded.email_verified,
    phone_verified = excluded.phone_verified,
    full_name = case when excluded.full_name <> '' then excluded.full_name else profiles.full_name end,
    updated_at = now();
  return new;
end; $$;

drop trigger if exists on_auth_user_created_or_updated on auth.users;
create trigger on_auth_user_created_or_updated
  after insert or update of email, phone, email_confirmed_at, phone_confirmed_at, raw_user_meta_data on auth.users
  for each row execute function public.sync_profile_from_auth();

-- Back-fill profiles for any users that already exist.
insert into public.profiles(id, full_name, email, phone, email_verified, phone_verified)
select u.id, coalesce(u.raw_user_meta_data->>'full_name',''), u.email, public.normalize_phone(u.phone),
       u.email_confirmed_at is not null, u.phone_confirmed_at is not null
from auth.users u
on conflict (id) do nothing;

-- ---------- Coupons --------------------------------------------------
-- Returns the discount (in paise) for a code, or raises a readable error. Internal helper.
create or replace function public._coupon_discount(p_code text, p_subtotal bigint, p_lock boolean default false)
returns bigint language plpgsql security definer set search_path = public
as $$
declare
  c public.coupons%rowtype;
  v_discount bigint;
begin
  if p_lock then
    select * into c from public.coupons where code = upper(btrim(p_code)) for update;
  else
    select * into c from public.coupons where code = upper(btrim(p_code));
  end if;
  if not found or not c.is_active
     or (c.starts_at is not null and c.starts_at > now())
     or (c.ends_at is not null and c.ends_at < now())
     or (c.usage_limit is not null and c.used_count >= c.usage_limit) then
    raise exception 'That code is not valid or has expired.';
  end if;
  if p_subtotal < c.min_subtotal_paise then
    raise exception 'Add items worth Rs % or more to use this code.', ceil(c.min_subtotal_paise / 100.0);
  end if;
  v_discount := floor(p_subtotal * c.percent_off / 100.0);
  if c.max_discount_paise is not null then v_discount := least(v_discount, c.max_discount_paise); end if;
  return least(v_discount, p_subtotal);
end; $$;
revoke all on function public._coupon_discount(text, bigint, boolean) from public, anon, authenticated;

create or replace function public.preview_coupon(p_code text, p_subtotal bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_discount bigint;
begin
  if p_code is null or btrim(p_code) = '' or p_subtotal is null or p_subtotal < 0 then
    raise exception 'Enter a discount code.';
  end if;
  v_discount := public._coupon_discount(p_code, p_subtotal, false);
  return jsonb_build_object('code', upper(btrim(p_code)), 'discount_paise', v_discount);
end; $$;
revoke all on function public.preview_coupon(text, bigint) from public;
grant execute on function public.preview_coupon(text, bigint) to anon, authenticated;

-- ---------- Order placement -----------------------------------------
-- Prices, stock, shipping and discounts are ALL calculated here, never trusted from the browser.
drop function if exists public.place_order(jsonb, jsonb, text, text);   -- older 4-argument version
create or replace function public.place_order(
  p_items jsonb,
  p_address jsonb,
  p_payment_method text default 'cod',
  p_customer_note text default null,
  p_coupon_code text default null
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users%rowtype;
  v_settings jsonb;
  v_require_phone boolean;
  v_threshold bigint;
  v_fee bigint;
  v_name text;
  v_phone text;
  v_contact text;
  v_subtotal bigint := 0;
  v_shipping bigint := 0;
  v_discount bigint := 0;
  v_coupon text := null;
  v_order public.orders%rowtype;
  v_item jsonb;
  v_row record;
  v_product public.products%rowtype;
  v_address jsonb;
begin
  if v_uid is null then raise exception 'Please sign in to place an order.'; end if;
  select * into v_user from auth.users where id = v_uid;
  if v_user.email is null or v_user.email_confirmed_at is null then raise exception 'Verify your email before ordering.'; end if;

  select coalesce(value, '{}'::jsonb) into v_settings from public.site_settings where key = 'store';
  v_settings := coalesce(v_settings, '{}'::jsonb);
  v_require_phone := coalesce((v_settings->>'require_phone_verification')::boolean, true);
  v_threshold := coalesce((v_settings->>'free_shipping_threshold_paise')::bigint, 99900);
  v_fee := coalesce((v_settings->>'shipping_fee_paise')::bigint, 7900);

  if v_require_phone and (v_user.phone is null or v_user.phone_confirmed_at is null) then
    raise exception 'Verify your mobile number before ordering.';
  end if;
  if p_payment_method is distinct from 'cod' then raise exception 'Online payments are not enabled yet. Choose Cash on Delivery.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Your bag is empty or invalid.';
  end if;
  if jsonb_typeof(p_address) is distinct from 'object' then raise exception 'Invalid delivery address.'; end if;

  v_name := btrim(coalesce(p_address->>'recipient_name',''));
  v_contact := regexp_replace(coalesce(p_address->>'phone',''), '[^0-9]', '', 'g');
  if length(v_contact) = 12 and left(v_contact, 2) = '91' then v_contact := substr(v_contact, 3); end if;
  if v_name = '' or length(v_name) > 120
     or btrim(coalesce(p_address->>'line1','')) = '' or length(p_address->>'line1') > 200
     or length(coalesce(p_address->>'line2','')) > 200
     or btrim(coalesce(p_address->>'city','')) = '' or length(p_address->>'city') > 80
     or btrim(coalesce(p_address->>'state','')) = '' or length(p_address->>'state') > 80
     or coalesce(p_address->>'postal_code','') !~ '^[0-9]{6}$' then
    raise exception 'Please complete the delivery address.';
  end if;
  if v_contact !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit delivery mobile number.'; end if;
  v_phone := coalesce(public.normalize_phone(v_user.phone), '+91' || v_contact);

  v_address := jsonb_build_object(
    'recipient_name', v_name,
    'phone', v_contact,
    'line1', btrim(p_address->>'line1'),
    'line2', nullif(btrim(coalesce(p_address->>'line2','')), ''),
    'city', btrim(p_address->>'city'),
    'state', btrim(p_address->>'state'),
    'postal_code', p_address->>'postal_code',
    'country', 'IN');

  -- Validate the shape of every cart line first.
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or coalesce(v_item->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_item->>'quantity','') !~ '^[0-9]{1,2}$'
       or (v_item->>'quantity')::integer not between 1 and 20 then
      raise exception 'Your bag contains an invalid item.';
    end if;
  end loop;

  -- Merge duplicate lines per product (so 1 + 1 of the same piece is checked as 2), lock rows in a stable order,
  -- check stock, and calculate trusted prices.
  for v_row in
    select (value->>'product_id')::uuid as product_id, sum((value->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items)
    group by 1 order by 1
  loop
    select * into v_product from public.products where id = v_row.product_id and is_active for update;
    if not found then raise exception 'A piece in your bag is no longer available.'; end if;
    if v_row.qty > 20 then raise exception 'You can order at most 20 of one piece.'; end if;
    if v_product.stock_quantity < v_row.qty then
      raise exception 'Sorry, only % of "%" left in stock.', v_product.stock_quantity, v_product.name;
    end if;
    v_subtotal := v_subtotal + v_product.price_paise * v_row.qty;
  end loop;

  if p_coupon_code is not null and btrim(p_coupon_code) <> '' then
    v_discount := public._coupon_discount(p_coupon_code, v_subtotal, true);
    v_coupon := upper(btrim(p_coupon_code));
  end if;
  if v_subtotal - v_discount < v_threshold then v_shipping := v_fee; end if;

  insert into public.orders(user_id, payment_method, customer_name, customer_email, customer_phone, shipping_address,
    subtotal_paise, shipping_paise, discount_paise, total_paise, customer_note, coupon_code)
  values (v_uid, p_payment_method, v_name, v_user.email, v_phone, v_address,
    v_subtotal, v_shipping, v_discount, v_subtotal + v_shipping - v_discount,
    nullif(left(btrim(coalesce(p_customer_note,'')), 500), ''), v_coupon)
  returning * into v_order;

  if v_coupon is not null then
    update public.coupons set used_count = used_count + 1 where code = v_coupon;
  end if;

  for v_row in
    select (value->>'product_id')::uuid as product_id, sum((value->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items)
    group by 1 order by 1
  loop
    select * into v_product from public.products where id = v_row.product_id;
    insert into public.order_items(order_id, product_id, product_name, sku, image_path, unit_price_paise, quantity, line_total_paise)
    values (v_order.id, v_product.id, v_product.name, v_product.sku,
      (select storage_path from public.product_images where product_id = v_product.id order by is_primary desc, sort_order limit 1),
      v_product.price_paise, v_row.qty, v_product.price_paise * v_row.qty);
    update public.products set stock_quantity = stock_quantity - v_row.qty, updated_at = now() where id = v_product.id;
  end loop;

  return jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number, 'status', v_order.status,
    'subtotal_paise', v_order.subtotal_paise, 'shipping_paise', v_order.shipping_paise,
    'discount_paise', v_order.discount_paise, 'total_paise', v_order.total_paise);
end; $$;
revoke all on function public.place_order(jsonb, jsonb, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, text, text, text) to authenticated;

-- ---------- Order status rules --------------------------------------
-- Cancelling puts the stock back; a cancelled/refunded order cannot be re-opened;
-- delivering a Cash-on-Delivery order marks it as paid.
create or replace function public.orders_status_rules()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if old.status in ('cancelled','refunded') then
      raise exception 'A % order cannot be changed.', old.status;
    end if;
    if new.status in ('cancelled','refunded') then
      update public.products p set stock_quantity = p.stock_quantity + oi.quantity, updated_at = now()
      from public.order_items oi where oi.order_id = new.id and oi.product_id = p.id;
    end if;
    if new.status = 'delivered' and new.payment_method = 'cod' and new.payment_status = 'pending' then
      new.payment_status := 'paid';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists orders_status_rules on public.orders;
create trigger orders_status_rules before update on public.orders
  for each row execute function public.orders_status_rules();

-- ---------- Row Level Security --------------------------------------
alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.banners enable row level security;
alter table public.addresses enable row level security;
alter table public.wishlists enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.site_settings enable row level security;
alter table public.newsletter_subscribers enable row level security;

-- profiles
drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- admin_users
drop policy if exists "admins read admin list" on public.admin_users;
create policy "admins read admin list" on public.admin_users for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- catalogue
drop policy if exists "public read active categories" on public.categories;
create policy "public read active categories" on public.categories for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read active products" on public.products;
create policy "public read active products" on public.products for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists "admins manage products" on public.products;
create policy "admins manage products" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read product images" on public.product_images;
create policy "public read product images" on public.product_images for select to anon, authenticated
  using (exists(select 1 from public.products p where p.id = product_images.product_id and (p.is_active or public.is_admin())));
drop policy if exists "admins manage product images" on public.product_images;
create policy "admins manage product images" on public.product_images for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read active banners" on public.banners;
create policy "public read active banners" on public.banners for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists "admins manage banners" on public.banners;
create policy "admins manage banners" on public.banners for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- customer data
drop policy if exists "customers manage own addresses" on public.addresses;
create policy "customers manage own addresses" on public.addresses for all to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "customers manage own wishlist" on public.wishlists;
create policy "customers manage own wishlist" on public.wishlists for all to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "customers read own orders admins read all" on public.orders;
create policy "customers read own orders admins read all" on public.orders for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admins update orders" on public.orders;
create policy "admins update orders" on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "customers read own order items admins read all" on public.order_items;
create policy "customers read own order items admins read all" on public.order_items for select to authenticated
  using (exists(select 1 from public.orders o where o.id = order_items.order_id and (o.user_id = auth.uid() or public.is_admin())));
-- settings, coupons, newsletter
drop policy if exists "public read settings" on public.site_settings;
create policy "public read settings" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists "admins manage settings" on public.site_settings;
create policy "admins manage settings" on public.site_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins manage coupons" on public.coupons;
create policy "admins manage coupons" on public.coupons for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "anyone can subscribe" on public.newsletter_subscribers;
create policy "anyone can subscribe" on public.newsletter_subscribers for insert to anon, authenticated with check (true);
drop policy if exists "admins read subscribers" on public.newsletter_subscribers;
create policy "admins read subscribers" on public.newsletter_subscribers for select to authenticated using (public.is_admin());

-- ---------- Table privileges (explicit, so nothing depends on project defaults) ----
revoke all on public.profiles, public.admin_users, public.addresses, public.wishlists, public.coupons,
              public.orders, public.order_items, public.newsletter_subscribers from anon;
revoke all on public.categories, public.products, public.product_images, public.banners, public.site_settings from anon;

grant select on public.categories, public.products, public.product_images, public.banners, public.site_settings to anon;
grant insert on public.newsletter_subscribers to anon;

grant select, insert, update, delete on public.categories, public.products, public.product_images, public.banners, public.site_settings to authenticated;
grant select, insert, update, delete on public.addresses, public.wishlists to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;                 -- RLS: admins only
grant select, insert on public.newsletter_subscribers to authenticated;                  -- RLS: insert for all, read for admins
grant select, update on public.orders to authenticated;                                  -- customers read; only admins pass the update policy
grant select on public.order_items to authenticated;
grant select on public.admin_users to authenticated;
revoke all on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;                            -- verified flags cannot be forged

-- ---------- Storage --------------------------------------------------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('aruva-media', 'aruva-media', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = true, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/avif'];

drop policy if exists "public view ARUVA media" on storage.objects;
create policy "public view ARUVA media" on storage.objects for select to anon, authenticated using (bucket_id = 'aruva-media');
drop policy if exists "admins upload ARUVA media" on storage.objects;
create policy "admins upload ARUVA media" on storage.objects for insert to authenticated with check (bucket_id = 'aruva-media' and public.is_admin());
drop policy if exists "admins update ARUVA media" on storage.objects;
create policy "admins update ARUVA media" on storage.objects for update to authenticated using (bucket_id = 'aruva-media' and public.is_admin()) with check (bucket_id = 'aruva-media' and public.is_admin());
drop policy if exists "admins delete ARUVA media" on storage.objects;
create policy "admins delete ARUVA media" on storage.objects for delete to authenticated using (bucket_id = 'aruva-media' and public.is_admin());

-- ---------- Settings & starter coupon -------------------------------
-- Existing values win, so re-running never overwrites what you changed.
insert into public.site_settings(key, value) values
('store', jsonb_build_object(
  'brand', 'ARUVA JEWELLERS',
  'currency', 'INR',
  'free_shipping_threshold_paise', 99900,
  'shipping_fee_paise', 7900,
  'support_phone', '8447868181',
  'website', 'https://www.aruvajewellers.com',
  -- true  = customers must verify email AND mobile OTP before ordering (needs an SMS provider in Supabase Auth)
  -- false = only email verification is required
  'require_phone_verification', true))
on conflict (key) do update set value = excluded.value || public.site_settings.value;

insert into public.coupons(code, percent_off, max_discount_paise, min_subtotal_paise)
values ('ARUVA10', 10, 25000, 0)
on conflict (code) do nothing;
