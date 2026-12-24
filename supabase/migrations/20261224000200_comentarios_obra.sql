-- Comentários da obra (com resposta e marcação @usuário): um registro por comentário.
-- Mesmo modelo e mesmas regras de acesso das outras coleções do ERP.
create table public.comentarios (
  id text primary key,
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
alter table public.comentarios enable row level security;
create policy comentarios_acesso on public.comentarios for all to authenticated
  using ((select private.perfil_atual()) is not null)
  with check ((select private.perfil_atual()) is not null);
create trigger comentarios_carimbo before insert or update on public.comentarios
  for each row execute function private.carimbar();
grant select, insert, update, delete on public.comentarios to authenticated, service_role;
alter publication supabase_realtime add table public.comentarios;
