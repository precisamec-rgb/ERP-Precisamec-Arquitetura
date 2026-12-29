-- Financeiro > Objetos de custo: para onde vai cada gasto que não é de obra.
-- Mesmo modelo e mesmas regras de acesso das outras coleções do ERP. Obras e veículos não são
-- copiados para cá: a tela lê as tabelas deles.
create table public.objetos_custo (
  id text primary key,
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
alter table public.objetos_custo enable row level security;
create policy objetos_custo_ler on public.objetos_custo for select to authenticated
  using ((select private.perfil_atual()) is not null);
create policy objetos_custo_incluir on public.objetos_custo for insert to authenticated
  with check ((select private.perfil_atual()) in ('diretoria','financeiro'));
create policy objetos_custo_alterar on public.objetos_custo for update to authenticated
  using ((select private.perfil_atual()) in ('diretoria','financeiro'))
  with check ((select private.perfil_atual()) in ('diretoria','financeiro'));
create policy objetos_custo_excluir on public.objetos_custo for delete to authenticated
  using ((select private.perfil_atual()) in ('diretoria','financeiro'));
create trigger objetos_custo_carimbo before insert or update on public.objetos_custo
  for each row execute function private.carimbar();
grant select, insert, update, delete on public.objetos_custo to authenticated, service_role;
alter publication supabase_realtime add table public.objetos_custo;

insert into public.objetos_custo (id, dados)
select id, jsonb_build_object('id', id, 'nome', nome, 'tipo', 'Geral', 'descricao', descricao)
from (values
  ('OBJ-001', 'Administrativo', 'Escritório, barracão, assessorias, software e pessoal administrativo.'),
  ('OBJ-002', 'Equipe de campo', 'Folha, encargos, benefícios, exames e rescisões de quem trabalha em obra.'),
  ('OBJ-003', 'Frota geral', 'Seguro, rastreio e gastos de veículos sem um veículo definido.'),
  ('OBJ-004', 'Almoxarifado', 'EPI e consumíveis de uso geral.'),
  ('OBJ-005', 'Financeiro e impostos', 'Empréstimos, financiamentos, consórcio, IOF, Simples e DAM.'),
  ('OBJ-006', 'Patrimônio e sócios', 'Imóveis, compra de veículo, cotas e gastos dos sócios.')
) v(id, nome, descricao);
