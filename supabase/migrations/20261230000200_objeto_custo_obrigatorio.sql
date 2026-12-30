-- Todo gasto do cartão e todo reembolso saem da conferência com objeto de custo, com ou sem obra.
-- O gasto do cartão aprovado passa a contar no custo da obra (lido por custo_cartao).
alter table public.gastos_cartao add column if not exists objeto text;

-- nome do objeto ou veículo para o histórico; nulo se não existir
create or replace function private.objeto_nome(p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(o.dados->>'codigo' || ' · ', '') || coalesce(o.dados->>'nome', o.id) from public.objetos_custo o where o.id = p_id
  union all
  select coalesce(v.dados->>'codCusto' || ' · ', '') || coalesce(v.dados->>'nome', v.id) from public.veiculos v where v.id = p_id
  limit 1
$$;
revoke all on function private.objeto_nome(text) from public, anon, authenticated;

do $mig$
declare
  f text; r text[];
begin
  f := pg_get_functiondef('private.cartao_executar(text,jsonb)'::regprocedure);
  foreach r slice 1 in array array[
    array[$a$v_txt text; v_enviar boolean$a$, $a$v_txt text; v_obj text := nullif(d->>'objeto', ''); v_enviar boolean$a$],
    array[$a$raise exception 'Este gasto não está aguardando conferência.'; end if;$a$,
      $a$raise exception 'Este gasto não está aguardando conferência.'; end if;
      if v_obj is null then raise exception 'Escolha o objeto de custo. Se o campo não aparece, atualize a página (F5).'; end if;
      if private.objeto_nome(v_obj) is null then raise exception 'Objeto de custo não encontrado.'; end if;$a$],
    array[$a$set situacao = 'aprovado', desde = now(), motivo = '', conferido_nome$a$, $a$set situacao = 'aprovado', objeto = v_obj, desde = now(), motivo = '', conferido_nome$a$],
    array[$a$values (g.id, 'Conferido e aprovado', quem)$a$, $a$values (g.id, 'Conferido e aprovado; objeto de custo ' || private.objeto_nome(v_obj), quem)$a$],
    array[$a$  /* ----- Financeiro: relatório ----- */$a$,
      $a$  /* ----- Financeiro: trocar o objeto de custo depois de aprovado ----- */
  elsif p_acao = 'gasto_objeto' then
    if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção trocam o objeto de custo.'; end if;
    select * into g from public.gastos_cartao where id = v_id for update;
    if g.id is null or g.situacao not in ('aprovado','em_relatorio','encerrado') then raise exception 'O objeto de custo é escolhido na conferência.'; end if;
    if d ? 'desde' and (d->>'desde')::timestamptz <> g.desde then raise exception 'Este gasto mudou enquanto a tela estava aberta. Confira de novo.'; end if;
    if v_obj is null then raise exception 'Escolha o objeto de custo.'; end if;
    if private.objeto_nome(v_obj) is null then raise exception 'Objeto de custo não encontrado.'; end if;
    if v_obj is distinct from g.objeto then
      update public.gastos_cartao set objeto = v_obj where id = g.id;
      insert into public.cartao_eventos(registro, acao, quem) values (g.id, 'Objeto de custo trocado: ' || coalesce(private.objeto_nome(g.objeto), 'nenhum') || ' → ' || private.objeto_nome(v_obj), quem);
    end if;
    return jsonb_build_object('id', g.id);

  /* ----- Financeiro: relatório ----- */$a$]
  ] loop
    if length(f) - length(replace(f, r[1], '')) <> length(r[1]) then raise exception 'Trecho não encontrado uma única vez: %', r[1]; end if;
    f := replace(f, r[1], r[2]);
  end loop;
  execute f;

  f := pg_get_functiondef('private.reembolso_executar(text,jsonb)'::regprocedure);
  r := array[$a$      if b.obra is null then
        v_obj := nullif(d->>'objeto', '');
        if v_obj is null then raise exception 'Escolha o objeto de custo do título. Se o campo não aparece, atualize a página (F5).'; end if;
        if not exists (select 1 from public.objetos_custo o where o.id = v_obj) and not exists (select 1 from public.veiculos v where v.id = v_obj) then
          raise exception 'Objeto de custo não encontrado.'; end if;
      end if;$a$,
    $a$      v_obj := nullif(d->>'objeto', '');
      if v_obj is null then raise exception 'Escolha o objeto de custo do título. Se o campo não aparece, atualize a página (F5).'; end if;
      if private.objeto_nome(v_obj) is null then raise exception 'Objeto de custo não encontrado.'; end if;$a$];
  if length(f) - length(replace(f, r[1], '')) <> length(r[1]) then raise exception 'Trecho do reembolso não encontrado uma única vez'; end if;
  execute replace(f, r[1], r[2]);
end $mig$;

-- Gastos do cartão já aprovados, para o custo da obra e dos objetos.
--   Financeiro e Direção: um gasto por linha. Outros perfis, que já veem o custo da obra: total por obra, objeto e mês.
create or replace function public.custo_cartao()
returns table (obra text, mes text, objeto text, gasto text, descricao text, qtd integer, valor numeric)
language sql stable security definer set search_path = '' as $$
with p as (select private.perfil_atual() as perfil),
g as (
  select x.* from public.gastos_cartao x where x.situacao in ('aprovado','em_relatorio','encerrado') and x.valor is not null and x.data is not null
)
select coalesce(g.obra, ''), to_char(g.data, 'YYYY-MM'), coalesce(g.objeto, ''), g.id, g.estabelecimento || ' · ' || g.justificativa, 1, g.valor
from g where (select perfil from p) in ('financeiro','diretoria')
union all
select coalesce(g.obra, ''), to_char(g.data, 'YYYY-MM'), coalesce(g.objeto, ''), null, 'Gastos no cartão', count(*)::int, sum(g.valor)
from g where (select perfil from p) is not null and (select perfil from p) not in ('financeiro','diretoria') group by 1, 2, 3
$$;
revoke all on function public.custo_cartao() from public, anon;
grant execute on function public.custo_cartao() to authenticated;
