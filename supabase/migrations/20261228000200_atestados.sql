-- Recursos Humanos > Colaboradores > Atestados: afastamentos com o documento anexado.
-- Atestado é dado de saúde: fica fora da coleção colaboradores, do histórico e do bucket anexos,
-- que todos os perfis leem. Quem pode ver está só em private.pode_atestado().
-- Não há alteração: corrigir = excluir e registrar de novo.
create function private.pode_atestado() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.perfil_atual() in ('diretoria','administrativo','rh'), false)
$$;
revoke all on function private.pode_atestado() from public, anon;
grant execute on function private.pode_atestado() to authenticated;

create table public.atestados (
  id uuid primary key default gen_random_uuid(),
  colaborador text not null check (colaborador <> ''),
  tipo text not null check (tipo in ('Atestado médico','Atestado odontológico','Declaração de comparecimento','Acompanhamento de familiar','Outro')),
  inicio date not null,
  dias integer not null check (dias between 0 and 730), -- 0 = só algumas horas
  profissional text not null default '' check (length(profissional) <= 200),
  obs text not null default '' check (length(obs) <= 1000),
  caminho text not null unique,
  arquivo text not null,
  arquivo_tipo text not null check (arquivo_tipo in ('image/jpeg','application/pdf')),
  criado_por text not null default private.nome_atual(),
  criado_em timestamptz not null default now()
);
create index atestados_colaborador on public.atestados(colaborador);

alter table public.atestados enable row level security;
create policy atestados_ler on public.atestados for select to authenticated using ((select private.pode_atestado()));
create policy atestados_incluir on public.atestados for insert to authenticated with check ((select private.pode_atestado()));
create policy atestados_excluir on public.atestados for delete to authenticated using ((select private.pode_atestado()));
revoke all on public.atestados from public, anon, authenticated;
grant select, delete on public.atestados to authenticated;
-- quem registrou e quando vêm do banco, não do navegador
grant insert (colaborador, tipo, inicio, dias, profissional, obs, caminho, arquivo, arquivo_tipo) on public.atestados to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atestados', 'atestados', false, 10485760, array['image/jpeg','application/pdf'])
on conflict (id) do nothing;
create policy atestados_arq_ler on storage.objects for select to authenticated
  using (bucket_id = 'atestados' and (select private.pode_atestado()));
create policy atestados_arq_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'atestados' and (select private.pode_atestado()));
create policy atestados_arq_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'atestados' and (select private.pode_atestado()));
-- sem política de update: documento gravado não é trocado por cima
