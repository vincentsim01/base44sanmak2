-- StockFlow — PostgreSQL schema (Supabase / Neon)
-- Generated from the app's nine tables.
--
-- HOW TO RUN
--   Supabase : Dashboard > SQL Editor > New query > paste this file > Run
--   Neon     : Dashboard > SQL Editor > paste this file > Run
--              (or: psql "postgresql://...neon.tech/dbname" -f database-schema.sql)
--
-- NOTES
--   * ids are text, matching the app's own record ids, so exported rows keep their ids.
--   * Every table carries the app's built-in columns: id, created_date, updated_date, created_by_id.
--   * Money and quantity columns are numeric (exact decimals, no float rounding).
--   * The script is safe to run twice (create ... if not exists).
--   * If you expose these tables through the Supabase API (anon key) instead of
--     server-side only, enable Row Level Security on each table and add policies.

begin;

-- Local application accounts (password hashes only; never store plain passwords).
create table if not exists app_users (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null default 'user' check (role in ('admin','user')),
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

-- ---------------------------------------------------------------- updated_date

create or replace function set_updated_date()
returns trigger as $$
begin
  new.updated_date = now();
  return new;
end;
$$ language plpgsql;

-- ---------------------------------------------------------------- products

create table if not exists products (
  id                 text primary key default gen_random_uuid()::text,
  name               text not null,
  sku                text not null,
  brand              text,
  category           text,
  quantity           numeric not null default 0,
  min_stock_level    numeric not null default 10,
  warehouse_location text,
  unit_price         numeric,
  supplier           text,
  image_url          text,
  status             text not null default 'active'
                     check (status in ('active', 'discontinued', 'out_of_stock')),
  is_favourite       boolean not null default false,
  created_date       timestamptz not null default now(),
  updated_date       timestamptz not null default now(),
  created_by_id      text
);

create index if not exists products_category_idx on products (category);
create index if not exists products_status_idx   on products (status);
create index if not exists products_sku_idx      on products (sku);
create index if not exists products_name_idx     on products (lower(name));

-- ---------------------------------------------------------------- product_categories

create table if not exists product_categories (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  value         text not null,
  color         text,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists product_categories_value_idx on product_categories (value);

-- ---------------------------------------------------------------- suppliers

create table if not exists suppliers (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  type          text not null default 'supplier'
                check (type in ('supplier', 'vendor')),
  contact_name  text,
  email         text,
  phone         text,
  address       text,
  website       text,
  payment_terms text
                check (payment_terms in ('net_15', 'net_30', 'net_60', 'net_90', 'prepaid', 'cod')),
  status        text not null default 'active'
                check (status in ('active', 'inactive')),
  notes         text,
  is_favourite  boolean not null default false,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists suppliers_name_idx   on suppliers (lower(name));
create index if not exists suppliers_status_idx on suppliers (status);

-- ---------------------------------------------------------------- supplier_categories

create table if not exists supplier_categories (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  value         text not null,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists supplier_categories_value_idx on supplier_categories (value);

-- ---------------------------------------------------------------- product_suppliers

create table if not exists product_suppliers (
  id             text primary key default gen_random_uuid()::text,
  product_id     text not null,
  variant_id     text,
  deleted_variant_id text,
  variant_color  text,
  variant_sku    text,
  product_name   text,
  supplier_id    text not null,
  supplier_name  text,
  unit_price     numeric,
  lead_time_days numeric,
  min_order_qty  numeric,
  notes          text,
  created_date   timestamptz not null default now(),
  updated_date   timestamptz not null default now(),
  created_by_id  text
);

create index if not exists product_suppliers_product_idx  on product_suppliers (product_id);
create index if not exists product_suppliers_supplier_idx on product_suppliers (supplier_id);

-- ---------------------------------------------------------------- customers

create table if not exists customers (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  email         text,
  phone         text,
  company       text,
  address       text,
  customer_type text not null default 'retail'
                check (customer_type in ('retail', 'wholesale', 'b2b')),
  status        text not null default 'active'
                check (status in ('active', 'inactive')),
  notes         text,
  is_favourite  boolean not null default false,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists customers_name_idx   on customers (lower(name));
create index if not exists customers_status_idx on customers (status);

-- ---------------------------------------------------------------- stock_movements

create table if not exists stock_movements (
  id             text primary key default gen_random_uuid()::text,
  product_id     text not null,
  product_name   text,
  type           text not null
                 check (type in ('inbound', 'outbound', 'adjustment')),
  quantity       numeric not null,
  reference      text,
  supplier_id    text,
  supplier_name  text,
  customer_id    text,
  customer_name  text,
  unit_price     numeric,
  purpose        text
                 check (purpose in ('sale', 'discard', 'return', 'transfer', 'other')),
  destination    text,
  sale_price     numeric,
  purchase_price numeric,
  profit         numeric,
  notes          text,
  created_date   timestamptz not null default now(),
  updated_date   timestamptz not null default now(),
  created_by_id  text,
  warehouse_id   text,
  warehouse_name text
);

create index if not exists stock_movements_product_idx  on stock_movements (product_id);
create index if not exists stock_movements_type_idx     on stock_movements (type);
create index if not exists stock_movements_created_idx  on stock_movements (created_date desc);
create index if not exists stock_movements_customer_idx on stock_movements (customer_id);

-- ---------------------------------------------------------------- customer_transactions

create table if not exists customer_transactions (
  id            text primary key default gen_random_uuid()::text,
  customer_id   text,
  customer_name text,
  purpose       text not null default 'sale'
                check (purpose in ('sale', 'donation', 'other')),
  date          timestamptz not null default now(),
  reference     text,
  status        text not null default 'pending'
                check (status in ('pending', 'paid', 'cancelled')),
  notes         text,
  items         jsonb not null default '[]'::jsonb,
  total_value   numeric not null default 0,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists customer_transactions_customer_idx on customer_transactions (customer_id);
create index if not exists customer_transactions_date_idx     on customer_transactions (date desc);
create index if not exists customer_transactions_status_idx   on customer_transactions (status);

-- items is an array of { product_id, product_name, quantity, unit_price }

-- ---------------------------------------------------------------- warehouse_zones

create table if not exists warehouse_zones (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  code          text not null,
  description   text,
  capacity      numeric,
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now(),
  created_by_id text
);

create index if not exists warehouse_zones_code_idx on warehouse_zones (code);

-- ---------------------------------------------------------------- updated_date triggers

do $$
declare
  t text;
begin
  foreach t in array array[
    'products', 'product_categories', 'suppliers', 'supplier_categories',
    'product_suppliers', 'customers', 'stock_movements',
    'customer_transactions', 'warehouse_zones'
  ] loop
    execute format('drop trigger if exists %I_set_updated on %I', t, t);
    execute format(
      'create trigger %I_set_updated before update on %I
         for each row execute function set_updated_date()', t, t);
  end loop;
end $$;

commit;