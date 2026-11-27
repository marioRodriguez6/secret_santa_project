create table public.verification_receipts (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.verification_receipts enable row level security;
revoke all on table public.verification_receipts from public, anon, authenticated;
grant select, insert, delete on table public.verification_receipts to service_role;
