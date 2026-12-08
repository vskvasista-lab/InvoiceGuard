begin;
create table if not exists public.users (
 id uuid primary key default gen_random_uuid(), email text unique not null, password_hash text not null,
 created_at timestamptz not null default now()
);
create table if not exists public.suppliers (
 owner_id uuid not null references public.users on delete cascade, id text not null, name text not null, primary key(owner_id,id)
);
create table if not exists public.purchase_orders (
 owner_id uuid not null references public.users on delete cascade, id text not null, supplier_id text not null, item text not null,
 quantity integer not null check(quantity between 1 and 1000000), unit_paise bigint not null check(unit_paise between 1 and 100000000),
 currency text not null check(currency='INR'), primary key(owner_id,id),
 foreign key(owner_id,supplier_id) references public.suppliers(owner_id,id)
);
create table if not exists public.delivery_records (
 owner_id uuid not null references public.users on delete cascade, id text not null, po_id text not null, item text not null,
 quantity integer not null check(quantity between 1 and 1000000), primary key(owner_id,id),
 foreign key(owner_id,po_id) references public.purchase_orders(owner_id,id)
);
-- An uploaded invoice may legitimately reference a missing supplier or purchase order.
create table if not exists public.invoices (
 owner_id uuid not null references public.users on delete cascade, id text not null, invoice_no text not null,
 supplier_id text not null, po_id text not null, item text not null, quantity integer not null check(quantity between 1 and 1000000),
 unit_paise bigint not null check(unit_paise between 1 and 100000000), currency text not null check(currency='INR'),
 description text not null, source text not null check(source in ('sample','upload','history')), created_at timestamptz not null default now(),
 primary key(owner_id,id)
);
create table if not exists public.investigations (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.users on delete cascade, invoice_id text not null,
 request_id uuid not null, goal text not null, status text not null default 'running'
 check(status in ('running','awaiting_review','needs_clarification','failed','interrupted')),
 message text not null default '', snapshot jsonb not null default '{}', worker uuid not null, deadline timestamptz not null,
 created_at timestamptz not null default now(), unique(owner_id,id), unique(owner_id,request_id),
 foreign key(owner_id,invoice_id) references public.invoices(owner_id,id)
);
create unique index if not exists ig_one_active on public.investigations(owner_id) where status='running';
create index if not exists ig_history on public.investigations(owner_id,created_at desc);
create index if not exists ig_invoice_po on public.invoices(owner_id,po_id);
create index if not exists ig_invoice_number on public.invoices(owner_id,supplier_id,invoice_no);
create index if not exists ig_delivery_po on public.delivery_records(owner_id,po_id);
create table if not exists public.trace_events (
 id bigint generated always as identity primary key, owner_id uuid not null, run_id uuid not null,
 agent text not null, type text not null, payload jsonb not null, created_at timestamptz not null default now(),
 foreign key(owner_id,run_id) references public.investigations(owner_id,id) on delete cascade
);
create index if not exists ig_trace on public.trace_events(owner_id,run_id,id);
create table if not exists public.review_decisions (
 owner_id uuid not null, run_id uuid not null, action text not null check(action in ('approve','reject','clarify')),
 note text not null default '', created_at timestamptz not null default now(), primary key(owner_id,run_id),
 foreign key(owner_id,run_id) references public.investigations(owner_id,id) on delete cascade
);
create or replace function public.ig_review(p_owner uuid,p_run uuid,p_action text,p_note text)
returns void language plpgsql security invoker set search_path='' as $$
declare current_status text; saved public.review_decisions%rowtype;
begin
 select status into current_status from public.investigations where owner_id=p_owner and id=p_run for update;
 if current_status is distinct from 'awaiting_review' then raise exception 'Run is not reviewable'; end if;
 select * into saved from public.review_decisions where owner_id=p_owner and run_id=p_run;
 if found then
   if saved.action=p_action and saved.note=p_note then return; end if;
   raise exception 'Decision already recorded';
 end if;
 insert into public.review_decisions(owner_id,run_id,action,note) values(p_owner,p_run,p_action,p_note);
end $$;
create or replace function public.ig_seed_samples(p_owner uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare s record;
begin
 for s in select * from (values
 ('101','Atlas Paper Co.','Kraft cartons',50,50,50,12000),
 ('102','Meridian Supply','Machine housings',100,80,100,50000),
 ('103','Orbit Industrial','Steel brackets',30,30,30,24000),
 ('104','Saffron Textiles','Canvas rolls',20,0,20,80000)
 ) as v(code,supplier,item,ordered,delivered,billed,price) loop
 insert into public.suppliers values(p_owner,'SUP-'||s.code,s.supplier) on conflict do nothing;
 insert into public.purchase_orders values(p_owner,'PO-'||s.code,'SUP-'||s.code,s.item,s.ordered,s.price,'INR') on conflict do nothing;
 if s.delivered>0 then
 insert into public.delivery_records values(p_owner,'GRN-'||s.code,'PO-'||s.code,s.item,s.delivered) on conflict do nothing;
 end if;
 insert into public.invoices(owner_id,id,invoice_no,supplier_id,po_id,item,quantity,unit_paise,currency,description,source)
 values(p_owner,'INV-'||s.code,'BILL-'||s.code,'SUP-'||s.code,'PO-'||s.code,s.item,s.billed,s.price,'INR','Synthetic sample','sample') on conflict do nothing;
 end loop;
 insert into public.purchase_orders values(p_owner,'PO-103-H','SUP-103','Steel brackets',30,24000,'INR') on conflict do nothing;
 insert into public.invoices(owner_id,id,invoice_no,supplier_id,po_id,item,quantity,unit_paise,currency,description,source)
 values(p_owner,'INV-103-H','BILL-103','SUP-103','PO-103-H','Steel brackets',30,24000,'INR','Synthetic historical record','history') on conflict do nothing;
end $$;
do $$ declare t text; begin
 foreach t in array array['users','suppliers','purchase_orders','delivery_records','invoices','investigations','trace_events','review_decisions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update on public.%I to service_role',t);
 end loop;
end $$;
grant usage on schema public to service_role;
grant usage,select on sequence public.trace_events_id_seq to service_role;
revoke all on function public.ig_review(uuid,uuid,text,text),public.ig_seed_samples(uuid) from public,anon,authenticated;
grant execute on function public.ig_review(uuid,uuid,text,text),public.ig_seed_samples(uuid) to service_role;
commit;
