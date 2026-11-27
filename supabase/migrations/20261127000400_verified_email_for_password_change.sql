create function public.enforce_verified_email_for_password_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and (old.email_confirmed_at is null or old.email is null
          or old.email ~* '\.invalid$' or new.email is distinct from old.email) then
    raise exception 'Se requiere un correo verificado para cambiar la contraseña'
      using errcode = '42501';
  end if;

  -- Initial verification is one-way. An existing verified address cannot be replaced
  -- through the general Auth API while the project uses single-email confirmation.
  if old.email_confirmed_at is not null and old.email !~* '\.invalid$'
     and new.email is distinct from old.email then
    raise exception 'No se puede reemplazar un correo ya verificado'
      using errcode = '42501';
  end if;

  -- Only accept the first real address through Auth's pending email confirmation.
  if new.email is distinct from old.email
     and (new.email is null or new.email ~* '[.]invalid$'
          or old.email_change is distinct from new.email
          or coalesce(old.email_change_token_new, '') = '') then
    raise exception 'Confirma el correo antes de vincularlo'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_verified_email_for_password_change()
from public, anon, authenticated;

create trigger require_verified_email_for_password_change
before update of email, encrypted_password on auth.users
for each row execute function public.enforce_verified_email_for_password_change();
