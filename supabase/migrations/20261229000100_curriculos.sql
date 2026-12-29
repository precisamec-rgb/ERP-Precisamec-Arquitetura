-- Recrutamento: currículo de quem foi contratado, anexado pelo RH na solicitação (SR).
-- Currículo é dado pessoal: fica fora do bucket anexos, que todos os perfis leem.
-- Quem pode ver está só em private.pode_curriculo(). Não há alteração: trocar = excluir e anexar de novo.
create function private.pode_curriculo() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.perfil_atual() in ('diretoria','administrativo','rh'), false)
$$;
revoke all on function private.pode_curriculo() from public, anon;
grant execute on function private.pode_curriculo() to authenticated;

create table public.curriculos (
  id uuid primary key default gen_random_uuid(),
  colaborador text not null check (colaborador <> ''),
  caminho text not null unique,
  arquivo text not null check (length(arquivo) between 1 and 300),
  arquivo_tipo text not null check (arquivo_tipo in ('image/jpeg','application/pdf')),
  criado_por text not null default private.nome_atual(),
  criado_em timestamptz not null default now()
);
create index curriculos_colaborador on public.curriculos(colaborador);

alter table public.curriculos enable row level security;
create policy curriculos_ler on public.curriculos for select to authenticated using ((select private.pode_curriculo()));
create policy curriculos_incluir on public.curriculos for insert to authenticated with check ((select private.pode_curriculo()));
create policy curriculos_excluir on public.curriculos for delete to authenticated using ((select private.pode_curriculo()));
revoke all on public.curriculos from public, anon, authenticated;
grant select, delete on public.curriculos to authenticated;
-- quem anexou e quando vêm do banco, não do navegador
grant insert (colaborador, caminho, arquivo, arquivo_tipo) on public.curriculos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('curriculos', 'curriculos', false, 10485760, array['image/jpeg','application/pdf'])
on conflict (id) do nothing;
create policy curriculos_arq_ler on storage.objects for select to authenticated
  using (bucket_id = 'curriculos' and (select private.pode_curriculo()));
create policy curriculos_arq_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'curriculos' and (select private.pode_curriculo()));
create policy curriculos_arq_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'curriculos' and (select private.pode_curriculo()));
-- sem política de update: documento gravado não é trocado por cima
