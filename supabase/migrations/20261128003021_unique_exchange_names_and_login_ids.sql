-- Participant names are unique within each exchange, independently of account names.
create unique index members_exchange_display_name_key
  on public.members (exchange_id, lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))))
  where not retired;

-- Check the reserved login server-side without exposing account records.
create function public.registration_login_reserved(p_login text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select from auth.users
    where email = p_login || '@mi-santa-secreto.invalid'
       or raw_app_meta_data ->> 'login_id' = p_login
  );
$$;

revoke all on function public.registration_login_reserved(text) from public, anon, authenticated;
grant execute on function public.registration_login_reserved(text) to service_role;
