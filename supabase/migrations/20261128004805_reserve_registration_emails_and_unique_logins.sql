-- Reserve account identifiers even while a real email is awaiting confirmation.
create table public.account_identity_claims (
  kind text not null check (kind in ('login', 'email')),
  identifier text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (kind, identifier),
  unique (kind, user_id)
);

alter table public.account_identity_claims enable row level security;
revoke all on table public.account_identity_claims from public, anon, authenticated;

create function public.sync_account_identity_claims()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_name text;
  email_address text;
begin
  if tg_op = 'INSERT' then
    login_name := coalesce(nullif(new.raw_app_meta_data ->> 'login_id', ''),
      case when new.email like '%@mi-santa-secreto.invalid' then split_part(new.email, '@', 1) end);
    if login_name is not null then
      insert into public.account_identity_claims (kind, identifier, user_id)
      values ('login', lower(btrim(login_name)), new.id);
    end if;
  elsif new.email is not distinct from old.email and new.email_change is not distinct from old.email_change then
    return new;
  end if;

  if new.email <> '' and new.email !~* '[.]invalid$' then
    email_address := new.email;
  elsif new.email_change <> '' and new.email_change !~* '[.]invalid$' then
    email_address := new.email_change;
  elsif tg_op = 'INSERT' then
    email_address := nullif(new.raw_app_meta_data ->> 'registration_email', '');
  end if;

  if email_address is not null then
    email_address := lower(btrim(email_address));
    delete from public.account_identity_claims
      where kind = 'email' and user_id = new.id and identifier <> email_address;

    insert into public.account_identity_claims (kind, identifier, user_id)
    values ('email', email_address, new.id)
    on conflict (kind, identifier) do nothing;
    if not exists (
      select 1 from public.account_identity_claims
      where kind = 'email' and identifier = email_address and user_id = new.id
    ) then
      raise exception 'Ese correo ya está vinculado a una cuenta'
        using errcode = '23505', constraint = 'account_identity_claims_pkey';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_account_identity_claims() from public, anon, authenticated;

create trigger sync_account_identity_claims
after insert or update of email, email_change on auth.users
for each row execute function public.sync_account_identity_claims();

with candidates as (
  select id, created_at, 'login' as kind,
    coalesce(nullif(raw_app_meta_data ->> 'login_id', ''),
      case when email like '%@mi-santa-secreto.invalid' then split_part(email, '@', 1) end) as identifier,
    0 as priority, created_at as claimed_at
  from auth.users
  union all
  select id, created_at, 'email',
    case when email <> '' and email !~* '[.]invalid$' then email
         when email_change <> '' and email_change !~* '[.]invalid$' then email_change end,
    case when email <> '' and email !~* '[.]invalid$' then 0 else 1 end,
    coalesce(email_change_sent_at, created_at)
  from auth.users
), normalized as (
  select id, kind, lower(btrim(identifier)) as identifier, priority, claimed_at, created_at
  from candidates where nullif(btrim(identifier), '') is not null
)
insert into public.account_identity_claims (kind, identifier, user_id)
select distinct on (kind, identifier) kind, identifier, id
from normalized
order by kind, identifier, priority, claimed_at nulls last, created_at nulls last, id;

create function public.registration_identifier_conflict(p_login text, p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select from public.account_identity_claims
      where kind = 'email' and identifier = lower(btrim(p_email))) then 'email'
    when exists (select from public.account_identity_claims
      where kind = 'login' and identifier = lower(btrim(p_login))) then 'login'
  end;
$$;

revoke all on function public.registration_identifier_conflict(text, text) from public, anon, authenticated;
grant execute on function public.registration_identifier_conflict(text, text) to service_role;
