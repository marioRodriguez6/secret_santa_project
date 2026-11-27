create function public.remove_exchange_member(p_id uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  organizer uuid;
  is_drawn boolean;
begin
  if caller is null or p_member is null then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;

  select owner, drawn into organizer, is_drawn
  from public.exchanges where id = p_id for update;

  if not found or (caller <> organizer and (
    caller <> p_member or not exists (
      select 1 from public.members where exchange_id = p_id and user_id = caller
    )
  )) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;

  if p_member = organizer then
    raise exception 'El organizador debe permanecer en el intercambio';
  end if;
  if is_drawn then
    raise exception 'La lista de participantes se cerró al realizar el sorteo';
  end if;

  delete from public.members where exchange_id = p_id and user_id = p_member;
end;
$$;

revoke execute on function public.remove_exchange_member(uuid, uuid) from public, anon;
grant execute on function public.remove_exchange_member(uuid, uuid) to authenticated;
