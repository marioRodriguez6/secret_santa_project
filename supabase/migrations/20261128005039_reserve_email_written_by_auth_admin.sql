create or replace function public.sync_account_identity_claims()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_name text;
  email_address text;
  original_registration_email text;
begin
  if tg_op = 'UPDATE' then
    original_registration_email := nullif(old.raw_app_meta_data ->> 'registration_email', '');
  end if;

  if tg_op = 'INSERT' then
    login_name := coalesce(nullif(new.raw_app_meta_data ->> 'login_id', ''),
      case when new.email like '%@mi-santa-secreto.invalid' then split_part(new.email, '@', 1) end);
    if login_name is not null then
      insert into public.account_identity_claims (kind, identifier, user_id)
      values ('login', lower(btrim(login_name)), new.id);
    end if;
  elsif new.email is not distinct from old.email and new.email_change is not distinct from old.email_change
     and (original_registration_email is not null or nullif(new.raw_app_meta_data ->> 'registration_email', '') is null) then
    return new;
  end if;

  if new.email <> '' and new.email !~* '[.]invalid$' then
    email_address := new.email;
  elsif new.email_change <> '' and new.email_change !~* '[.]invalid$' then
    email_address := new.email_change;
  elsif original_registration_email is null then
    email_address := nullif(new.raw_app_meta_data ->> 'registration_email', '');
  end if;

  if email_address is not null then
    email_address := lower(btrim(email_address));
    -- A historical duplicate can still be pending in Auth after its first claim is released.
    if not exists (
      select from public.account_identity_claims
      where kind = 'email' and identifier = email_address and user_id = new.id
    ) and exists (
      select from auth.users
      where id <> new.id and (lower(email) = email_address or lower(email_change) = email_address)
    ) then
      raise exception 'Ese correo ya está vinculado a una cuenta'
        using errcode = '23505', constraint = 'account_identity_claims_pkey';
    end if;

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

-- Auth persists admin-supplied app metadata after inserting the user row.
create trigger sync_registration_email_metadata
after update of raw_app_meta_data on auth.users
for each row execute function public.sync_account_identity_claims();

insert into public.account_identity_claims (kind, identifier, user_id)
select 'email', lower(btrim(u.raw_app_meta_data ->> 'registration_email')), u.id
from auth.users u
where nullif(btrim(u.raw_app_meta_data ->> 'registration_email'), '') is not null
  and not exists (
    select from public.account_identity_claims c where c.kind = 'email' and c.user_id = u.id
  )
order by u.created_at nulls last, u.id
on conflict do nothing;
