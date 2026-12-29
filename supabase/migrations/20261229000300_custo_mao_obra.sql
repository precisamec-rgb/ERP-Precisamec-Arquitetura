-- Custo da mão de obra própria em cada obra, pela Programação semanal: dias alocados x salário e encargos.
-- É calculado no banco porque a tabela salarios não pode ser lida por todos os perfis.
--   Direção, Administrativo e RH (que já veem salário): total do mês e valor por pessoa.
--   Financeiro: total do mês; por pessoa, só os dias (valor nulo).
--   Outros perfis: nenhuma linha.
-- Linhas com col nulo são o total da obra no mês. Nada é gravado: mudou a programação ou o salário, muda o custo.
--
-- Regras
--   custo do mês = salário x (1 + FGTS + 1/12 + 1/12 + 1/36 + periculosidade do cargo + hora extra) + ticket alimentação,
--     a mesma conta de Custos e precificação. Valor do dia = custo do mês / dias úteis do mês.
--   Cada pessoa custa no máximo 5 dias por semana: quem está programado de domingo a sábado custa a semana cheia, não 7/5 dela.
--   Pessoa em mais de uma obra no mesmo dia: o dia é dividido em partes iguais. SEDE / OFICINA conta na divisão e não vai para obra.
--   Dia de férias não conta. Só entram dias até hoje.
--   Semana programada vale como está gravada; semana sem programação usa os períodos de Alocar colaborador.
--   Salário: o que valia no dia; antes do primeiro registro, o primeiro; sem registro, o do cargo; sem nenhum, zero e avisa.
create function public.custo_mao_obra()
returns table (obra text, mes text, col text, dias numeric, pessoas integer, valor numeric, sem_salario boolean)
language sql stable security definer set search_path = '' as $$
with perfil as (select private.perfil_atual() as p),
hoje as (select (now() at time zone 'America/Cuiaba')::date as d),
prem as (
  select coalesce((v->>'fgts')::numeric, 0.08) as fgts, coalesce((v->>'he')::numeric, 0.1) as he,
         coalesce((v->>'alimentacao')::numeric, 500) as alim, coalesce(nullif((v->>'diasUteisMes')::numeric, 0), 21.67) as uteis
  from (select (select c.valor from public.config c where c.chave = 'premissas') as v) x
),
prog as (
  select (dados->>'inicio')::date as ini, dados from public.programacoes
  where dados->>'inicio' ~ '^\d{4}-\d\d-\d\d$' and (dados->>'inicio')::date <= (select d from hoje)
),
bruto as (
  -- semanas programadas
  select e.col, p.ini + d.dia::int as dia, i.item->>'obra' as obra
  from prog p
  cross join lateral jsonb_array_elements(coalesce(p.dados->'itens', '[]')) i(item)
  cross join lateral jsonb_array_elements_text(coalesce(i.item->'equipe', '[]')) e(col)
  cross join lateral jsonb_array_elements_text(coalesce(i.item->'dias', '[]')) d(dia)
  where d.dia ~ '^[0-6]$'
  union
  -- semanas sem programação: períodos lançados na obra
  select a.a->>'col', g::date, o.id
  from public.obras o
  cross join lateral jsonb_array_elements(coalesce(nullif(o.dados->'alocacoes', 'null'), '[]')) a(a)
  cross join lateral generate_series((a.a->>'ini')::date, least((a.a->>'fim')::date, (select d + 6 from hoje)), interval '1 day') g
  where a.a->>'ini' ~ '^\d{4}-\d\d-\d\d$' and a.a->>'fim' ~ '^\d{4}-\d\d-\d\d$'
    and coalesce(o.dados->>'status', '') <> 'Cancelada'
    and not exists (select 1 from prog p where p.ini = g::date - extract(dow from g)::int)
),
aloc as (
  select b.col, b.dia, b.obra, b.dia - extract(dow from b.dia)::int as semana, c.dados as pessoa
  from bruto b join public.colaboradores c on c.id = b.col
  where not exists (
    select 1 from jsonb_array_elements(coalesce(nullif(c.dados->'ferias', 'null'), '[]')) f(f)
    where f.f->>'ini' ~ '^\d{4}-\d\d-\d\d$' and f.f->>'fim' ~ '^\d{4}-\d\d-\d\d$'
      and b.dia between (f.f->>'ini')::date and (f.f->>'fim')::date)
),
semanas as (select a.col, a.semana, count(distinct a.dia)::numeric as n from aloc a group by 1, 2),
partes as (
  select a.col, a.dia, a.obra, a.pessoa, least(5, s.n) / s.n / count(*) over (partition by a.col, a.dia) as fator
  from aloc a join semanas s on s.col = a.col and s.semana = a.semana
),
custo as (
  select p.obra, to_char(p.dia, 'YYYY-MM') as mes, p.col, p.fator,
    case when s.sal > 0 then round((round(s.sal * (1 + r.fgts + 1/12.0 + 1/12.0 + 1/36.0 + coalesce(g.peric, 0) + r.he), 2) + r.alim) / r.uteis, 2) end as dia_valor
  from partes p cross join prem r
  left join lateral (
    select (k.dados->>'salario')::numeric as sal, (k.dados->>'periculosidade')::numeric as peric
    from public.cargos k where k.dados->>'cargo' = p.pessoa->>'funcao' limit 1) g on true
  left join lateral (
    select coalesce(
      (select z.valor from public.salarios z where z.colaborador = p.col and z.desde <= p.dia order by z.desde desc, z.criado_em desc limit 1),
      (select z.valor from public.salarios z where z.colaborador = p.col order by z.desde, z.criado_em desc limit 1),
      g.sal) as sal) s on true
  where p.dia <= (select d from hoje) and p.obra <> 'SEDE'
),
pessoa as (
  select c.obra, c.mes, c.col, sum(c.fator) as dias, sum(c.fator * coalesce(c.dia_valor, 0)) as valor, bool_or(c.dia_valor is null) as sem
  from custo c group by 1, 2, 3
)
select x.obra, x.mes, x.col, round(x.dias, 2), 1,
  case when (select p from perfil) in ('diretoria', 'administrativo', 'rh') then round(x.valor, 2) end, x.sem
from pessoa x where (select p from perfil) in ('diretoria', 'administrativo', 'rh', 'financeiro')
union all
select x.obra, x.mes, null, round(sum(x.dias), 2), count(*)::int, round(sum(x.valor), 2), bool_or(x.sem)
from pessoa x where (select p from perfil) in ('diretoria', 'administrativo', 'rh', 'financeiro')
group by x.obra, x.mes
$$;
revoke all on function public.custo_mao_obra() from public, anon;
grant execute on function public.custo_mao_obra() to authenticated;
