create function public.my_exchange_for_invite(p_invite uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.exchanges e
  join public.members m on m.exchange_id = e.id
  where e.invite = p_invite
    and m.user_id = (select auth.uid())
    and not m.retired;
$$;

revoke all on function public.my_exchange_for_invite(uuid) from public, anon, authenticated;
grant execute on function public.my_exchange_for_invite(uuid) to authenticated;
