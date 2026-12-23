-- Recursos Humanos > Colaboradores: salários (um registro por mudança; o atual é o de data mais recente já em vigor).
-- Fica fora da coleção colaboradores porque ela é lida por todos os perfis. Aqui só Direção e Administrativo
-- leem, registram e excluem. Não há alteração: corrigir = excluir e registrar de novo.
create function private.nome_atual() returns text
language sql stable security definer set search_path = '' as $$
  select p.nome from public.perfis p where p.user_id = (select auth.uid()) and p.ativo
$$;
revoke all on function private.nome_atual() from public, anon;
grant execute on function private.nome_atual() to authenticated;

create table public.salarios (
  id uuid primary key default gen_random_uuid(),
  colaborador text not null,
  valor numeric(12,2) not null check (valor > 0),
  desde date not null,
  motivo text not null check (motivo in ('Admissão','Reajuste','Promoção','Dissídio','Outro')),
  criado_por text not null default private.nome_atual(),
  criado_em timestamptz not null default now()
);
create index salarios_colaborador on public.salarios(colaborador);

alter table public.salarios enable row level security;
create policy salarios_ler on public.salarios for select to authenticated using ((select private.perfil_atual()) in ('diretoria','administrativo'));
create policy salarios_incluir on public.salarios for insert to authenticated with check ((select private.perfil_atual()) in ('diretoria','administrativo'));
create policy salarios_excluir on public.salarios for delete to authenticated using ((select private.perfil_atual()) in ('diretoria','administrativo'));
revoke all on public.salarios from public, anon, authenticated;
grant select, delete on public.salarios to authenticated;
-- quem registrou e quando vêm do banco, não do navegador
grant insert (colaborador, valor, desde, motivo) on public.salarios to authenticated;
