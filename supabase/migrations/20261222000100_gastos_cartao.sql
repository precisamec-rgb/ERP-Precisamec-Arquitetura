-- Controle de gastos no cartão de crédito.
-- Diferente das outras coleções do ERP, aqui o navegador só LÊ as tabelas. Tudo o que grava passa por
-- public.cartao_acao(), que confere o perfil, a situação e o dono antes de mudar algo e escreve o histórico.
--   Encarregado e Supervisor: só os próprios gastos.
--   Financeiro: gastos já enviados, relatórios e cartões.
--   Direção: vê tudo e decide os relatórios.

create table public.cartoes_credito (
  id text primary key,
  apelido text not null,
  bandeira text not null,
  final text not null check (final ~ '^[0-9]{4}$'),   -- nunca o número completo
  responsavel text,                                   -- com quem está agora: login (perfis.usuario); vazio = com o Financeiro
  limite numeric(12,2) check (limite is null or limite > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Alocação: com quem o cartão esteve em cada período (fim vazio = ainda está)
create table public.cartao_alocacoes (
  id bigint generated always as identity primary key,
  cartao text not null references public.cartoes_credito(id),
  usuario text not null,
  nome text not null,
  inicio date not null,
  fim date check (fim >= inicio),
  obs text not null default '',
  entregue_nome text not null,
  recebido_nome text,
  criado_em timestamptz not null default now()
);
create unique index cartao_alocacoes_uma_aberta on public.cartao_alocacoes(cartao) where fim is null;
create index cartao_alocacoes_cartao on public.cartao_alocacoes(cartao);

create table public.relatorios_cartao (
  id text primary key,
  inicio date not null,
  fim date not null check (fim >= inicio),
  filtro jsonb not null default '{}',
  observacoes text not null default '',
  situacao text not null default 'rascunho' check (situacao in ('rascunho','direcao','devolvido','aprovado')),
  desde timestamptz not null default now(),
  motivo text not null default '',
  em_questao jsonb not null default '[]',
  criado_nome text not null,
  criado_em timestamptz not null default now(),
  enviado_nome text,
  enviado_em timestamptz,
  decidido_nome text,
  decidido_em timestamptz
);

create table public.gastos_cartao (
  id text primary key,
  chave uuid not null unique,                         -- evita gravar duas vezes o mesmo envio
  dono uuid not null references auth.users(id),
  usuario text not null,
  nome text not null,
  perfil text not null,
  valor numeric(12,2) check (valor is null or valor > 0),
  justificativa text not null default '',
  data date,
  cartao text references public.cartoes_credito(id),
  estabelecimento text not null default '',
  categoria text not null default '',
  obra text,
  sem_obra boolean not null default false,
  comprovantes jsonb not null default '[]',           -- [{id,nome,tipo,tamanho,caminho}]
  situacao text not null default 'rascunho'
    check (situacao in ('rascunho','conferencia','devolvido','reprovado','aprovado','em_relatorio','encerrado')),
  desde timestamptz not null default now(),
  motivo text not null default '',
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  conferido_nome text,
  conferido_em timestamptz,
  relatorio text references public.relatorios_cartao(id),  -- uma coluna só: nunca em dois relatórios
  relatorio_com text check (relatorio_com in ('financeiro','direcao')),
  check ((situacao in ('em_relatorio','encerrado')) = (relatorio is not null))
);
create index gastos_cartao_dono on public.gastos_cartao(dono);
create index gastos_cartao_relatorio on public.gastos_cartao(relatorio);
create index gastos_cartao_cartao on public.gastos_cartao(cartao);

create table public.cartao_eventos (
  id bigint generated always as identity primary key,
  registro text not null,
  acao text not null,
  motivo text not null default '',
  quem text not null,
  quando timestamptz not null default now()
);
create index cartao_eventos_registro on public.cartao_eventos(registro);

-- Numeração: só aumenta, número de rascunho excluído não volta
create table private.cartao_numeros (prefixo text primary key, ultimo integer not null);
insert into private.cartao_numeros values ('GC', 0), ('RGC', 0), ('CTC', 0);

-- O histórico não pode ser editado nem apagado, nem por função do banco
create function private.cartao_evento_fixo() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'O histórico do cartão não pode ser alterado nem apagado.'; end $$;
create trigger cartao_eventos_fixo before update or delete on public.cartao_eventos
  for each row execute function private.cartao_evento_fixo();
create trigger cartao_eventos_fixo_tudo before truncate on public.cartao_eventos
  for each statement execute function private.cartao_evento_fixo();

/* ---------- quem pode ver ---------- */
create function private.cartao_ve_gasto(p_dono uuid, p_enviado timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p.perfil
      when 'diretoria' then true
      when 'financeiro' then p_enviado is not null or p_dono = p.user_id
      else p_dono = p.user_id end
    from public.perfis p where p.user_id = (select auth.uid()) and p.ativo), false)
$$;
create function private.cartao_ve_cartao(p_id text, p_responsavel text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.perfil in ('financeiro','diretoria') or p.usuario = p_responsavel
      or exists (select 1 from public.cartao_alocacoes a where a.cartao = p_id and a.usuario = p.usuario)
      or exists (select 1 from public.gastos_cartao g where g.cartao = p_id and g.dono = p.user_id)
    from public.perfis p where p.user_id = (select auth.uid()) and p.ativo), false)
$$;
create function private.cartao_ve_registro(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when private.eh_diretoria() then true
    when p_id like 'GC-%' then exists (select 1 from public.gastos_cartao g where g.id = p_id and private.cartao_ve_gasto(g.dono, g.enviado_em))
    else coalesce(private.perfil_atual() = 'financeiro', false) end
$$;
create function private.cartao_ve_arquivo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.perfil_atual() is not null and split_part(p_nome, '/', 1) = (select auth.uid())::text)
    or exists (select 1 from public.gastos_cartao g
      where g.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)) and private.cartao_ve_gasto(g.dono, g.enviado_em))
$$;
-- Só o arquivo que ainda não faz parte de um gasto enviado pode ser apagado, e só por quem o incluiu
create function private.cartao_apaga_arquivo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.perfil_atual() is not null and split_part(p_nome, '/', 1) = (select auth.uid())::text
    and not exists (select 1 from public.gastos_cartao g
      where g.enviado_em is not null and g.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)))
$$;

alter table public.cartoes_credito enable row level security;
alter table public.cartao_alocacoes enable row level security;
alter table public.relatorios_cartao enable row level security;
alter table public.gastos_cartao enable row level security;
alter table public.cartao_eventos enable row level security;
create policy cartoes_credito_ler on public.cartoes_credito for select to authenticated using (private.cartao_ve_cartao(id, responsavel));
create policy cartao_alocacoes_ler on public.cartao_alocacoes for select to authenticated using ((select private.perfil_atual()) in ('financeiro','diretoria')
  or usuario = (select p.usuario from public.perfis p where p.user_id = (select auth.uid()) and p.ativo));
create policy relatorios_cartao_ler on public.relatorios_cartao for select to authenticated using ((select private.perfil_atual()) in ('financeiro','diretoria'));
create policy gastos_cartao_ler on public.gastos_cartao for select to authenticated using (private.cartao_ve_gasto(dono, enviado_em));
create policy cartao_eventos_ler on public.cartao_eventos for select to authenticated using (private.cartao_ve_registro(registro));
-- sem insert/update/delete para o navegador: só leitura
revoke all on public.cartoes_credito, public.cartao_alocacoes, public.relatorios_cartao, public.gastos_cartao, public.cartao_eventos from public, anon, authenticated;
grant select on public.cartoes_credito, public.cartao_alocacoes, public.relatorios_cartao, public.gastos_cartao, public.cartao_eventos to authenticated;
grant select on public.cartoes_credito, public.cartao_alocacoes, public.relatorios_cartao, public.gastos_cartao, public.cartao_eventos to service_role;

/* ---------- ações ---------- */
create function private.cartao_numero(p_prefixo text, p_casas int) returns text
language sql security definer set search_path = '' as $$
  update private.cartao_numeros set ultimo = ultimo + 1 where prefixo = p_prefixo
  returning p_prefixo || '-' || case when ultimo < 10 ^ p_casas then lpad(ultimo::text, p_casas, '0') else ultimo::text end
$$;

create function private.cartao_executar(p_acao text, d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  eu public.perfis; quem text; g public.gastos_cartao; r public.relatorios_cartao; c public.cartoes_credito;
  v_id text := nullif(d->>'id', ''); v_motivo text := btrim(coalesce(d->>'motivo', '')); v_dec text := d->>'decisao';
  v_ids text[]; v_falta text[] := '{}'; v_n int; v_dia date; v_para text; v_novo boolean := false; v_txt text; v_enviar boolean := coalesce((d->>'enviar')::boolean, false);
begin
  select * into eu from public.perfis where user_id = (select auth.uid()) and ativo;
  if eu.user_id is null then raise exception 'Sem acesso.'; end if;
  quem := eu.nome || ' (' || case eu.perfil when 'diretoria' then 'Direção' when 'financeiro' then 'Financeiro'
    when 'encarregado' then 'Encarregado' when 'supervisor' then 'Supervisão' else eu.perfil end || ')';

  /* ----- gasto: salvar rascunho ou enviar ----- */
  if p_acao = 'gasto_salvar' then
    if eu.perfil not in ('encarregado','supervisor') then raise exception 'Só Encarregado e Supervisão lançam gastos no cartão.'; end if;
    if v_id is null then
      -- mesma chave = a gravação anterior chegou, só a resposta se perdeu
      select * into g from public.gastos_cartao where chave = (d->>'chave')::uuid and dono = eu.user_id for update;
      if g.id is null then
        g.id := private.cartao_numero('GC', 4); v_novo := true;
        insert into public.gastos_cartao (id, chave, dono, usuario, nome, perfil)
          values (g.id, (d->>'chave')::uuid, eu.user_id, eu.usuario, eu.nome, eu.perfil) returning * into g;
      elsif v_enviar and g.situacao = 'conferencia' then return jsonb_build_object('id', g.id);
      end if;
    else
      select * into g from public.gastos_cartao where id = v_id and dono = eu.user_id for update;
      if g.id is null then raise exception 'Gasto não encontrado.'; end if;
    end if;
    if g.situacao not in ('rascunho','devolvido') then raise exception 'Este gasto já foi enviado e não pode ser editado.'; end if;

    g.valor := nullif(d->>'valor', '')::numeric; if g.valor <= 0 then g.valor := null; end if;
    g.justificativa := left(btrim(coalesce(d->>'justificativa', '')), 2000);
    g.data := nullif(d->>'data', '')::date;
    g.cartao := nullif(d->>'cartao', '');
    g.estabelecimento := left(btrim(coalesce(d->>'estabelecimento', '')), 200);
    g.categoria := coalesce(d->>'categoria', '');
    g.sem_obra := coalesce((d->>'sem_obra')::boolean, false);
    g.obra := case when g.sem_obra then null else nullif(d->>'obra', '') end;
    g.comprovantes := coalesce(d->'comprovantes', '[]');
    if g.data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da compra não pode ser futura.'; end if;
    if g.categoria not in ('','Combustível','Alimentação','Hospedagem','Material','Ferramenta','Manutenção de veículo','Pedágio/Estacionamento','Outros') then raise exception 'Categoria inválida.'; end if;
    if g.obra is not null and not exists (select 1 from public.obras o where o.id = g.obra) then raise exception 'Obra não encontrada.'; end if;
    -- vale quem estava com o cartão na data da compra: a compra pode ser lançada depois de devolver o cartão
    if g.cartao is not null and not exists (select 1 from public.cartao_alocacoes a where a.cartao = g.cartao and a.usuario = eu.usuario
        and (g.data is null or g.data between a.inicio and coalesce(a.fim, 'infinity'))) then
      raise exception 'Este cartão não estava com você na data da compra.'; end if;
    if jsonb_typeof(g.comprovantes) <> 'array' or jsonb_array_length(g.comprovantes) > 20 then raise exception 'Comprovantes inválidos.'; end if;
    if exists (select 1 from jsonb_array_elements(g.comprovantes) x where split_part(coalesce(x->>'caminho', ''), '/', 1) <> eu.user_id::text
        or not exists (select 1 from storage.objects o where o.bucket_id = 'comprovantes-cartao' and o.name = x->>'caminho')) then
      raise exception 'Um dos comprovantes não chegou ao banco. Tente salvar de novo.'; end if;

    if v_enviar then
      if jsonb_array_length(g.comprovantes) = 0 then v_falta := v_falta || 'comprovante'::text; end if;
      if g.valor is null then v_falta := v_falta || 'valor'::text; end if;
      if g.justificativa = '' then v_falta := v_falta || 'justificativa'::text; end if;
      if g.data is null then v_falta := v_falta || 'data da compra'::text; end if;
      if g.cartao is null then v_falta := v_falta || 'cartão'::text; end if;
      if g.estabelecimento = '' then v_falta := v_falta || 'estabelecimento'::text; end if;
      if g.categoria = '' then v_falta := v_falta || 'categoria'::text; end if;
      if g.obra is null and not g.sem_obra then v_falta := v_falta || 'obra'::text; end if;
      if cardinality(v_falta) > 0 then raise exception 'Falta preencher: %.', array_to_string(v_falta, ', '); end if;
    end if;
    if v_novo then insert into public.cartao_eventos(registro, acao, quem) values (g.id, 'Gasto criado', quem); end if;
    if v_enviar then
      insert into public.cartao_eventos(registro, acao, quem) values (g.id, case when g.enviado_em is null then 'Enviado ao Financeiro' else 'Corrigido e reenviado ao Financeiro' end, quem);
      g.situacao := 'conferencia'; g.desde := now(); g.enviado_em := now(); g.motivo := '';
    elsif not v_novo then
      insert into public.cartao_eventos(registro, acao, quem) values (g.id, case when g.situacao = 'devolvido' then 'Correção salva, ainda não reenviada' else 'Rascunho alterado' end, quem);
    end if;
    update public.gastos_cartao set valor = g.valor, justificativa = g.justificativa, data = g.data, cartao = g.cartao,
      estabelecimento = g.estabelecimento, categoria = g.categoria, obra = g.obra, sem_obra = g.sem_obra, comprovantes = g.comprovantes,
      situacao = g.situacao, desde = g.desde, enviado_em = g.enviado_em, motivo = g.motivo where id = g.id;
    return jsonb_build_object('id', g.id);

  elsif p_acao = 'gasto_excluir' then
    select * into g from public.gastos_cartao where id = v_id and dono = eu.user_id for update;
    if g.id is null then raise exception 'Gasto não encontrado.'; end if;
    if g.situacao <> 'rascunho' or g.enviado_em is not null then raise exception 'Só rascunhos nunca enviados podem ser excluídos.'; end if;
    delete from public.gastos_cartao where id = g.id;
    insert into public.cartao_eventos(registro, acao, quem) values (g.id, 'Rascunho excluído', quem);
    return jsonb_build_object('id', g.id);

  /* ----- Financeiro: conferência ----- */
  elsif p_acao = 'gasto_conferir' then
    if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro confere os gastos.'; end if;
    -- primeiro o relatório, depois o gasto: mesma ordem em todas as ações, para não travar uma na outra
    select relatorio into v_txt from public.gastos_cartao where id = v_id;
    if v_txt is not null then select * into r from public.relatorios_cartao where id = v_txt for update; end if;
    select * into g from public.gastos_cartao where id = v_id for update;
    if g.id is null or g.enviado_em is null then raise exception 'Gasto não encontrado.'; end if;
    if g.relatorio is distinct from v_txt or (d ? 'desde' and (d->>'desde')::timestamptz <> g.desde) then raise exception 'Este gasto mudou enquanto a tela estava aberta. Confira de novo.'; end if;
    if g.dono = eu.user_id then raise exception 'Ninguém pode conferir um gasto lançado por si mesmo.'; end if;
    if v_dec = 'aprovar' then
      if g.situacao <> 'conferencia' then raise exception 'Este gasto não está aguardando conferência.'; end if;
      update public.gastos_cartao set situacao = 'aprovado', desde = now(), motivo = '', conferido_nome = eu.nome, conferido_em = now() where id = g.id;
      insert into public.cartao_eventos(registro, acao, quem) values (g.id, 'Conferido e aprovado pelo Financeiro', quem);
    elsif v_dec in ('devolver','reprovar') then
      if v_motivo = '' then raise exception 'Informe o motivo.'; end if;
      if not (g.situacao in ('conferencia','aprovado') or (g.situacao = 'em_relatorio' and r.situacao in ('rascunho','devolvido'))) then
        raise exception 'Este gasto não pode ser devolvido nem reprovado agora.'; end if;
      update public.gastos_cartao set situacao = case v_dec when 'devolver' then 'devolvido' else 'reprovado' end, desde = now(), motivo = v_motivo,
        relatorio = null, relatorio_com = null, conferido_nome = eu.nome, conferido_em = now() where id = g.id;
      if g.relatorio is not null then
        update public.relatorios_cartao set em_questao = em_questao - g.id where id = g.relatorio;
        insert into public.cartao_eventos(registro, acao, quem) values (g.relatorio, 'Gasto ' || g.id || ' retirado do relatório', quem), (g.id, 'Retirado do relatório ' || g.relatorio, quem);
      end if;
      insert into public.cartao_eventos(registro, acao, motivo, quem) values (g.id, case v_dec when 'devolver' then 'Devolvido para correção' else 'Reprovado pelo Financeiro' end, v_motivo, quem);
    else raise exception 'Decisão inválida.'; end if;
    return jsonb_build_object('id', g.id);

  /* ----- Financeiro: relatório ----- */
  elsif p_acao = 'relatorio_salvar' then
    if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro monta relatórios.'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_ids from jsonb_array_elements_text(coalesce(d->'gastos', '[]')) x;
    if v_id is null then
      insert into public.relatorios_cartao (id, inicio, fim, criado_nome) values (private.cartao_numero('RGC', 4), (d->>'inicio')::date, (d->>'fim')::date, eu.nome) returning * into r;
      insert into public.cartao_eventos(registro, acao, quem) values (r.id, 'Relatório criado', quem);
    else
      select * into r from public.relatorios_cartao where id = v_id for update;
      if r.id is null then raise exception 'Relatório não encontrado.'; end if;
      if r.situacao not in ('rascunho','devolvido') then raise exception 'Este relatório não pode ser alterado agora.'; end if;
      if d ? 'desde' and (d->>'desde')::timestamptz <> r.desde then raise exception 'Este relatório mudou enquanto a tela estava aberta. Confira de novo.'; end if;
    end if;
    perform 1 from public.gastos_cartao where id = any(v_ids) or relatorio = r.id order by id for update;
    select string_agg(id || coalesce(' (' || relatorio || ')', ''), ', ') into v_txt from public.gastos_cartao
      where id = any(v_ids) and not (situacao = 'aprovado' or (situacao = 'em_relatorio' and relatorio = r.id));
    if v_txt is not null then raise exception 'Gasto já incluído em outro relatório ou não aprovado: %.', v_txt; end if;
    select count(*) into v_n from public.gastos_cartao where id = any(v_ids) and data between (d->>'inicio')::date and (d->>'fim')::date;
    if v_n <> cardinality(v_ids) then raise exception 'Há gasto fora do período do relatório.'; end if;
    if v_enviar and v_n = 0 then raise exception 'Inclua pelo menos um gasto no relatório.'; end if;

    with fora as (update public.gastos_cartao set situacao = 'aprovado', desde = now(), relatorio = null, relatorio_com = null
      where relatorio = r.id and not id = any(v_ids) returning id)
    insert into public.cartao_eventos(registro, acao, quem) select x.reg, x.acao, quem from fora f
      cross join lateral (values (f.id, 'Retirado do relatório ' || r.id), (r.id, 'Gasto ' || f.id || ' retirado do relatório')) x(reg, acao);
    with entra as (update public.gastos_cartao set situacao = 'em_relatorio', desde = now(), relatorio = r.id, relatorio_com = 'financeiro'
      where id = any(v_ids) and relatorio is null returning id)
    insert into public.cartao_eventos(registro, acao, quem) select x.reg, x.acao, quem from entra e
      cross join lateral (values (e.id, 'Incluído no relatório ' || r.id), (r.id, 'Gasto ' || e.id || ' incluído no relatório')) x(reg, acao);
    update public.relatorios_cartao set inicio = (d->>'inicio')::date, fim = (d->>'fim')::date, filtro = coalesce(d->'filtro', '{}'),
      observacoes = left(btrim(coalesce(d->>'observacoes', '')), 4000),
      em_questao = (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(em_questao) x where (x #>> '{}') = any(v_ids)) where id = r.id;
    if v_enviar then
      insert into public.cartao_eventos(registro, acao, quem) values (r.id, case when r.enviado_em is null then 'Enviado para aprovação da Direção' else 'Reenviado para aprovação da Direção' end, quem);
      update public.relatorios_cartao set situacao = 'direcao', desde = now(), enviado_em = now(), enviado_nome = eu.nome, motivo = '', em_questao = '[]' where id = r.id;
      update public.gastos_cartao set relatorio_com = 'direcao', desde = now() where relatorio = r.id;
    end if;
    return jsonb_build_object('id', r.id);

  elsif p_acao = 'relatorio_excluir' then
    if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro exclui rascunhos de relatório.'; end if;
    select * into r from public.relatorios_cartao where id = v_id for update;
    if r.id is null then raise exception 'Relatório não encontrado.'; end if;
    if r.situacao <> 'rascunho' or r.enviado_em is not null then raise exception 'Só rascunhos nunca enviados podem ser excluídos.'; end if;
    with fora as (update public.gastos_cartao set situacao = 'aprovado', desde = now(), relatorio = null, relatorio_com = null where relatorio = r.id returning id)
    insert into public.cartao_eventos(registro, acao, quem) select id, 'Retirado do relatório ' || r.id || ' (rascunho excluído)', quem from fora;
    delete from public.relatorios_cartao where id = r.id;
    insert into public.cartao_eventos(registro, acao, quem) values (r.id, 'Rascunho excluído', quem);
    return jsonb_build_object('id', r.id);

  /* ----- Direção: decisão ----- */
  elsif p_acao = 'relatorio_decidir' then
    if eu.perfil <> 'diretoria' then raise exception 'Só a Direção decide os relatórios.'; end if;
    select * into r from public.relatorios_cartao where id = v_id for update;
    if r.id is null then raise exception 'Relatório não encontrado.'; end if;
    if r.situacao <> 'direcao' then raise exception 'Este relatório não está aguardando a Direção.'; end if;
    if d ? 'desde' and (d->>'desde')::timestamptz <> r.desde then raise exception 'Este relatório mudou enquanto a tela estava aberta. Confira de novo.'; end if;
    if v_dec = 'aprovar' then
      if exists (select 1 from public.gastos_cartao where relatorio = r.id and dono = eu.user_id) then raise exception 'Ninguém pode aprovar gasto lançado por si mesmo.'; end if;
      update public.relatorios_cartao set situacao = 'aprovado', desde = now(), decidido_nome = eu.nome, decidido_em = now(), motivo = '' where id = r.id;
      with fim as (update public.gastos_cartao set situacao = 'encerrado', desde = now(), relatorio_com = null where relatorio = r.id returning id)
      insert into public.cartao_eventos(registro, acao, quem) select id, 'Encerrado: relatório ' || r.id || ' aprovado pela Direção', quem from fim;
      insert into public.cartao_eventos(registro, acao, quem) values (r.id, 'Relatório aprovado pela Direção', quem);
    elsif v_dec = 'devolver' then
      if v_motivo = '' then raise exception 'Informe o motivo.'; end if;
      select coalesce(array_agg(id order by id), '{}') into v_ids from public.gastos_cartao
        where relatorio = r.id and id in (select jsonb_array_elements_text(coalesce(d->'gastos', '[]')));
      update public.relatorios_cartao set situacao = 'devolvido', desde = now(), decidido_nome = eu.nome, decidido_em = now(), motivo = v_motivo, em_questao = to_jsonb(v_ids) where id = r.id;
      update public.gastos_cartao set relatorio_com = 'financeiro', desde = now() where relatorio = r.id;
      insert into public.cartao_eventos(registro, acao, motivo, quem) values (r.id, 'Devolvido ao Financeiro pela Direção' ||
        case when cardinality(v_ids) > 0 then ' (gastos em questão: ' || array_to_string(v_ids, ', ') || ')' else '' end, v_motivo, quem);
      insert into public.cartao_eventos(registro, acao, motivo, quem) select x, 'Marcado pela Direção no relatório ' || r.id, v_motivo, quem from unnest(v_ids) x;
    else raise exception 'Decisão inválida.'; end if;
    return jsonb_build_object('id', r.id);

  /* ----- Financeiro: cartões ----- */
  elsif p_acao = 'cartao_salvar' then
    if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro cadastra cartões.'; end if;
    c.apelido := left(btrim(coalesce(d->>'apelido', '')), 80); c.bandeira := left(btrim(coalesce(d->>'bandeira', '')), 80); c.final := coalesce(d->>'final', '');
    c.limite := nullif(d->>'limite', '')::numeric; c.ativo := coalesce((d->>'ativo')::boolean, true);
    if c.apelido = '' or c.bandeira = '' then raise exception 'Informe o apelido e o banco/bandeira do cartão.'; end if;
    if c.final !~ '^[0-9]{4}$' then raise exception 'Informe somente os 4 últimos dígitos do cartão.'; end if;
    if regexp_replace(c.apelido, '[\s.-]', '', 'g') ~ '[0-9]{8}' or regexp_replace(c.bandeira, '[\s.-]', '', 'g') ~ '[0-9]{8}' then
      raise exception 'Não escreva o número do cartão. Use somente os 4 últimos dígitos.'; end if;
    if c.limite <= 0 then raise exception 'O limite mensal precisa ser maior que zero.'; end if;
    if v_id is null then
      insert into public.cartoes_credito (id, apelido, bandeira, final, limite, ativo)
        values (private.cartao_numero('CTC', 3), c.apelido, c.bandeira, c.final, c.limite, c.ativo) returning id into v_id;
      insert into public.cartao_eventos(registro, acao, quem) values (v_id, 'Cartão cadastrado', quem);
    else
      select responsavel into v_txt from public.cartoes_credito where id = v_id for update;
      if not found then raise exception 'Cartão não encontrado.'; end if;
      if not c.ativo and v_txt is not null then raise exception 'Este cartão ainda está com alguém. Registre a devolução antes de inativar.'; end if;
      update public.cartoes_credito set apelido = c.apelido, bandeira = c.bandeira, final = c.final, limite = c.limite, ativo = c.ativo, atualizado_em = now() where id = v_id;
      insert into public.cartao_eventos(registro, acao, quem) values (v_id, 'Cadastro alterado: ' || case when c.ativo then 'ativo' else 'inativo' end || coalesce(', limite R$ ' || c.limite, ', sem limite'), quem);
    end if;
    return jsonb_build_object('id', v_id);

  /* ----- Financeiro: alocação (usuario vazio = devolvido ao Financeiro) ----- */
  elsif p_acao = 'cartao_alocar' then
    if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro aloca cartões.'; end if;
    select * into c from public.cartoes_credito where id = v_id for update;
    if c.id is null then raise exception 'Cartão não encontrado.'; end if;
    v_dia := (d->>'data')::date;
    if v_dia is null or v_dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data, que não pode ser futura.'; end if;
    if d ? 'de' and coalesce(d->>'de', '') <> coalesce(c.responsavel, '') then raise exception 'Este cartão mudou de mão enquanto a tela estava aberta. Confira de novo.'; end if;
    v_para := nullif(d->>'usuario', '');
    if v_para is not distinct from c.responsavel then raise exception 'O cartão já está com esta pessoa.'; end if;
    if exists (select 1 from public.cartao_alocacoes where cartao = c.id and coalesce(fim, inicio) > v_dia) then raise exception 'A data é anterior à última movimentação deste cartão.'; end if;
    if v_para is not null then
      if not c.ativo then raise exception 'Cartão inativo não pode ser entregue.'; end if;
      select nome into v_txt from public.perfis where usuario = v_para and ativo;
      if v_txt is null then raise exception 'Escolha uma pessoa com acesso ativo ao sistema.'; end if;
    end if;
    update public.cartao_alocacoes set fim = v_dia, recebido_nome = eu.nome where cartao = c.id and fim is null;
    if v_para is not null then
      insert into public.cartao_alocacoes (cartao, usuario, nome, inicio, obs, entregue_nome) values (c.id, v_para, v_txt, v_dia, left(btrim(coalesce(d->>'obs', '')), 500), eu.nome);
    end if;
    update public.cartoes_credito set responsavel = v_para, atualizado_em = now() where id = c.id;
    insert into public.cartao_eventos(registro, acao, motivo, quem) values (c.id, case when v_para is null then 'Devolvido ao Financeiro em ' else 'Entregue a ' || v_txt || ' em ' end || to_char(v_dia, 'DD/MM/YYYY'), left(btrim(coalesce(d->>'obs', '')), 500), quem);
    return jsonb_build_object('id', c.id);
  end if;
  raise exception 'Ação desconhecida.';
end $$;

create function public.cartao_acao(p_acao text, p_dados jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select private.cartao_executar(p_acao, p_dados) $$;

revoke all on function public.cartao_acao(text, jsonb), private.cartao_executar(text, jsonb), private.cartao_numero(text, int), private.cartao_evento_fixo(),
  private.cartao_ve_gasto(uuid, timestamptz), private.cartao_ve_cartao(text, text), private.cartao_ve_registro(text), private.cartao_ve_arquivo(text), private.cartao_apaga_arquivo(text) from public, anon;
grant execute on function public.cartao_acao(text, jsonb), private.cartao_executar(text, jsonb),
  private.cartao_ve_gasto(uuid, timestamptz), private.cartao_ve_cartao(text, text), private.cartao_ve_registro(text), private.cartao_ve_arquivo(text), private.cartao_apaga_arquivo(text) to authenticated;

/* ---------- comprovantes: bucket privado próprio ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes-cartao', 'comprovantes-cartao', false, 10485760, array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;
create policy comprovantes_cartao_ler on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes-cartao' and private.cartao_ve_arquivo(name));
create policy comprovantes_cartao_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes-cartao' and split_part(name, '/', 1) = (select auth.uid())::text and (select private.perfil_atual()) in ('encarregado','supervisor'));
create policy comprovantes_cartao_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes-cartao' and private.cartao_apaga_arquivo(name));
-- sem política de update: comprovante gravado não é trocado por cima

alter publication supabase_realtime add table public.cartoes_credito, public.cartao_alocacoes, public.relatorios_cartao, public.gastos_cartao;
