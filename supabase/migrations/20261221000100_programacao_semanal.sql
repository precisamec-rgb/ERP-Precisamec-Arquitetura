-- Administrativo > Programação semanal: programações (uma por semana, domingo a sábado) e veículos.
-- Mesmo modelo das outras coleções do ERP: id + registro inteiro em jsonb, com as mesmas regras de acesso.
do $$
declare t text;
begin
  foreach t in array array['programacoes', 'veiculos'] loop
    execute format('create table public.%I (
      id text primary key,
      dados jsonb not null,
      criado_em timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      atualizado_por uuid default auth.uid()
    )', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select private.perfil_atual()) is not null)
      with check ((select private.perfil_atual()) is not null)', t || '_acesso', t);
    execute format('create trigger %I before insert or update on public.%I
      for each row execute function private.carimbar()', t || '_carimbo', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;
