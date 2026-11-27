create function public.delete_exchange(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.exchanges
  where id = p_id and owner = auth.uid();

  if not found then
    raise exception 'Solo el organizador puede eliminar el intercambio'
      using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.delete_exchange(uuid) from public, anon;
grant execute on function public.delete_exchange(uuid) to authenticated;
