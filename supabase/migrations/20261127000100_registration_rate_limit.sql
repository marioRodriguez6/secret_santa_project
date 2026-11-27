create table public.registration_limits (
  bucket timestamptz primary key,
  attempts integer not null check (attempts between 1 and 30)
);
alter table public.registration_limits enable row level security;
revoke all on public.registration_limits from anon, authenticated;

create function public.reserve_registration() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  current_hour timestamptz := date_trunc('hour', now());
begin
  delete from public.registration_limits where bucket < current_hour - interval '1 day';
  insert into public.registration_limits as limits(bucket, attempts)
    values (current_hour, 1)
    on conflict (bucket) do update set attempts = limits.attempts + 1
      where limits.attempts < 30;
  return found;
end;
$$;
revoke execute on function public.reserve_registration() from public, anon, authenticated;
grant execute on function public.reserve_registration() to service_role;
