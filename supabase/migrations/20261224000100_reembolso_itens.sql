-- Reembolso com vários itens: cada compra tem os próprios comprovantes, valor, data, descrição, estabelecimento e categoria.
-- As colunas que já existiam viram o resumo da solicitação, calculado aqui a partir dos itens. A chave Pix passa a ser obrigatória no envio.
alter table public.reembolsos add column itens jsonb not null default '[]';  -- [{valor,data,descricao,estabelecimento,categoria,comprovantes}]
update public.reembolsos set itens = jsonb_build_array(jsonb_build_object('valor', valor, 'data', data, 'descricao', descricao,
  'estabelecimento', estabelecimento, 'categoria', categoria, 'comprovantes', comprovantes));

create or replace function private.reembolso_executar(p_acao text, d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  eu public.perfis; quem text; b public.reembolsos;
  v_id text := nullif(d->>'id', ''); v_motivo text := left(btrim(coalesce(d->>'motivo', '')), 2000); v_dec text := d->>'decisao';
  v_falta text[] := '{}'; v_novo boolean := false; v_enviar boolean := coalesce((d->>'enviar')::boolean, false);
  v_itens jsonb; v_it jsonb; v_comps jsonb; v_nome text; v_q int; v_i int := 0; v_val numeric; v_data date;
  v_n int; v_tit text; v_venc date; v_forma text; v_cat text; v_dia timestamp := now() at time zone 'America/Cuiaba';
begin
  select * into eu from public.perfis where user_id = (select auth.uid()) and ativo;
  if eu.user_id is null then raise exception 'Sem acesso.'; end if;
  quem := eu.nome || ' (' || case eu.perfil when 'diretoria' then 'Direção' when 'financeiro' then 'Financeiro' when 'encarregado' then 'Encarregado'
    when 'supervisor' then 'Supervisão' when 'comercial' then 'Comercial' when 'administrativo' then 'Administrativo' when 'almoxarife' then 'Almoxarifado' else eu.perfil end || ')';

  /* ----- salvar rascunho ou enviar ----- */
  if p_acao = 'reembolso_salvar' then
    if v_id is null then
      -- mesma chave = a gravação anterior chegou, só a resposta se perdeu
      select * into b from public.reembolsos where chave = (d->>'chave')::uuid and dono = eu.user_id for update;
      if b.id is null then
        v_novo := true;
        insert into public.reembolsos (id, chave, dono, usuario, nome, perfil)
          values (private.cartao_numero('RB', 4), (d->>'chave')::uuid, eu.user_id, eu.usuario, eu.nome, eu.perfil) returning * into b;
      elsif v_enviar and b.situacao = 'conferencia' then return jsonb_build_object('id', b.id);
      end if;
    else
      select * into b from public.reembolsos where id = v_id and dono = eu.user_id for update;
      if b.id is null then raise exception 'Reembolso não encontrado.'; end if;
    end if;
    if b.situacao not in ('rascunho','devolvido') then raise exception 'Este reembolso já foi enviado e não pode ser editado.'; end if;

    b.justificativa := left(btrim(coalesce(d->>'justificativa', '')), 2000);
    b.sem_obra := coalesce((d->>'sem_obra')::boolean, false);
    b.obra := case when b.sem_obra then null else nullif(d->>'obra', '') end;
    b.pix := left(btrim(coalesce(d->>'pix', '')), 120);
    if b.obra is not null and not exists (select 1 from public.obras o where o.id = b.obra) then raise exception 'Obra não encontrada.'; end if;

    -- uma compra por item; página aberta antes desta versão ainda manda uma compra só, sem "itens"
    v_itens := case when jsonb_typeof(d->'itens') = 'array' and d->'itens' <> '[]' then d->'itens' else jsonb_build_array(d) end;
    v_q := jsonb_array_length(v_itens);
    if v_q > 40 then raise exception 'São no máximo 40 itens por reembolso.'; end if;
    b.itens := '[]'; b.comprovantes := '[]'; b.valor := null; b.data := null; b.descricao := '';
    for v_it in select x from jsonb_array_elements(v_itens) with ordinality e(x, n) order by n loop
      v_i := v_i + 1; v_nome := case when v_q > 1 then ' (item ' || v_i || ')' else '' end;
      v_val := round(nullif(v_it->>'valor', '')::numeric, 2); if v_val <= 0 then v_val := null; end if;
      v_data := nullif(v_it->>'data', '')::date;
      v_comps := coalesce(v_it->'comprovantes', '[]');
      v_it := jsonb_build_object('valor', v_val, 'data', v_data, 'descricao', left(btrim(coalesce(v_it->>'descricao', '')), 300),
        'estabelecimento', left(btrim(coalesce(v_it->>'estabelecimento', '')), 200), 'categoria', coalesce(v_it->>'categoria', ''), 'comprovantes', v_comps);
      if v_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da compra não pode ser futura.'; end if;
      if v_it->>'categoria' not in ('','Combustível','Alimentação','Hospedagem','Material','Ferramenta','Manutenção de veículo','Pedágio/Estacionamento','Outros') then raise exception 'Categoria inválida.'; end if;
      if jsonb_typeof(v_comps) <> 'array' then raise exception 'Comprovantes inválidos.'; end if;
      if v_comps = '[]' then v_falta := v_falta || ('comprovante' || v_nome); end if;
      if v_val is null then v_falta := v_falta || ('valor' || v_nome); end if;
      if v_data is null then v_falta := v_falta || ('data da compra' || v_nome); end if;
      if v_it->>'descricao' = '' then v_falta := v_falta || ('o que foi comprado' || v_nome); end if;
      if v_it->>'estabelecimento' = '' then v_falta := v_falta || ('estabelecimento' || v_nome); end if;
      if v_it->>'categoria' = '' then v_falta := v_falta || ('categoria' || v_nome); end if;
      -- resumo da solicitação: total, compra mais recente e primeira descrição
      b.itens := b.itens || jsonb_build_array(v_it); b.comprovantes := b.comprovantes || v_comps;
      if v_val is not null then b.valor := coalesce(b.valor, 0) + v_val; end if;
      b.data := greatest(b.data, v_data);
      if b.descricao = '' then b.descricao := v_it->>'descricao'; end if;
    end loop;
    if b.descricao <> '' and v_q > 1 then b.descricao := b.descricao || ' e mais ' || (v_q - 1) || case when v_q > 2 then ' itens' else ' item' end; end if;
    select left(coalesce(string_agg(e, ', ' order by n), ''), 200) into b.estabelecimento
      from (select x->>'estabelecimento' e, min(n) n from jsonb_array_elements(b.itens) with ordinality t(x, n) where x->>'estabelecimento' <> '' group by 1) q;
    select case when count(distinct x->>'categoria') > 1 then 'Várias categorias' else coalesce(max(x->>'categoria'), '') end into b.categoria
      from jsonb_array_elements(b.itens) x where x->>'categoria' <> '';
    if jsonb_array_length(b.comprovantes) > 40 then raise exception 'São no máximo 40 comprovantes por reembolso.'; end if;
    if exists (select 1 from jsonb_array_elements(b.comprovantes) x where split_part(coalesce(x->>'caminho', ''), '/', 1) <> eu.user_id::text
        or not exists (select 1 from storage.objects o where o.bucket_id = 'comprovantes-cartao' and o.name = x->>'caminho')) then
      raise exception 'Um dos comprovantes não chegou ao banco. Tente salvar de novo.'; end if;

    if v_enviar then
      if b.obra is null and not b.sem_obra then v_falta := v_falta || 'obra'::text; end if;
      if b.pix = '' then v_falta := v_falta || 'chave Pix'::text; end if;
      if b.justificativa = '' then v_falta := v_falta || 'justificativa'::text; end if;
      if cardinality(v_falta) > 0 then raise exception 'Falta preencher: %.', array_to_string(v_falta, ', '); end if;
    end if;
    if v_novo then insert into public.cartao_eventos(registro, acao, quem) values (b.id, 'Reembolso criado', quem); end if;
    if v_enviar then
      insert into public.cartao_eventos(registro, acao, quem) values (b.id, case when b.enviado_em is null then 'Enviado ao Financeiro' else 'Corrigido e reenviado ao Financeiro' end, quem);
      b.situacao := 'conferencia'; b.desde := now(); b.enviado_em := now(); b.motivo := '';
    elsif not v_novo then
      insert into public.cartao_eventos(registro, acao, quem) values (b.id, case when b.situacao = 'devolvido' then 'Correção salva, ainda não reenviada' else 'Rascunho alterado' end, quem);
    end if;
    update public.reembolsos set valor = b.valor, descricao = b.descricao, justificativa = b.justificativa, data = b.data, estabelecimento = b.estabelecimento,
      categoria = b.categoria, obra = b.obra, sem_obra = b.sem_obra, pix = b.pix, itens = b.itens, comprovantes = b.comprovantes,
      situacao = b.situacao, desde = b.desde, enviado_em = b.enviado_em, motivo = b.motivo where id = b.id;
    return jsonb_build_object('id', b.id);

  elsif p_acao = 'reembolso_excluir' then
    select * into b from public.reembolsos where id = v_id and dono = eu.user_id for update;
    if b.id is null then raise exception 'Reembolso não encontrado.'; end if;
    if b.situacao <> 'rascunho' or b.enviado_em is not null then raise exception 'Só rascunhos nunca enviados podem ser excluídos.'; end if;
    delete from public.reembolsos where id = b.id;
    insert into public.cartao_eventos(registro, acao, quem) values (b.id, 'Rascunho excluído', quem);
    return jsonb_build_object('id', b.id);

  /* ----- conferência; aprovar cria o título A pagar na mesma gravação ----- */
  elsif p_acao = 'reembolso_conferir' then
    if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção conferem os reembolsos.'; end if;
    select * into b from public.reembolsos where id = v_id for update;
    if b.id is null or b.enviado_em is null then raise exception 'Reembolso não encontrado.'; end if;
    if d ? 'desde' and (d->>'desde')::timestamptz <> b.desde then raise exception 'Este reembolso mudou enquanto a tela estava aberta. Confira de novo.'; end if;
    if b.dono = eu.user_id then raise exception 'Ninguém pode conferir um reembolso lançado por si mesmo.'; end if;
    if b.situacao <> 'conferencia' then raise exception 'Este reembolso não está aguardando conferência.'; end if;
    if v_dec = 'aprovar' then
      v_venc := nullif(d->>'vencimento', '')::date; v_forma := d->>'forma'; v_cat := d->>'categoria';
      if v_venc is null then raise exception 'Informe até quando pagar.'; end if;
      if v_venc < v_dia::date then raise exception 'A data para pagar não pode ser anterior a hoje.'; end if;
      if v_forma is null or v_forma not in ('PIX','Transferência','Dinheiro') then raise exception 'Escolha a forma de pagamento.'; end if;
      if v_cat is null or v_cat not in ('Mão de obra direta','Material aplicado','Ferramenta e consumo','Locação e terceiro','Veículos','EPI','Estrutura') then raise exception 'Escolha a categoria do título.'; end if;
      -- numeração TIT- do ERP: trava o contador e nunca repete um número já usado
      insert into public.config(chave, valor) values ('seq', '{}') on conflict (chave) do nothing;
      select greatest(coalesce((valor->>'TIT')::int, 0), (select coalesce(max(substring(t.id from '^TIT-([0-9]+)$')::int), 0) from public.titulos t))
        into v_n from public.config where chave = 'seq' for update;
      loop
        v_n := v_n + 1; v_tit := 'TIT-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');
        insert into public.titulos(id, dados) values (v_tit, jsonb_build_object('id', v_tit, 'tipo', 'A pagar',
          'descricao', 'Reembolso ' || b.id || ' · ' || b.descricao, 'parte', b.nome, 'valor', b.valor, 'vencimento', v_venc, 'competencia', to_char(b.data, 'YYYY-MM'),
          'forma', v_forma, 'categoria', v_cat, 'documento', '', 'obra', coalesce(b.obra, ''), 'proposta', '', 'compra', '', 'obs', '',
          'status', 'Em aberto', 'origem', 'reembolso', 'reembolso', b.id, 'criado', v_dia::date, 'por', eu.nome)) on conflict (id) do nothing;
        exit when found;
      end loop;
      update public.config set valor = jsonb_set(valor, '{TIT}', to_jsonb(v_n)) where chave = 'seq';
      insert into public.logs(id, dados) values (v_tit, jsonb_build_array(jsonb_build_object('quem', quem, 'quando', to_char(v_dia, 'YYYY-MM-DD HH24:MI'),
        'acao', 'Título criado pela aprovação do reembolso ' || b.id || ' de ' || b.nome)))
        on conflict (id) do update set dados = public.logs.dados || excluded.dados;
      update public.reembolsos set situacao = 'aprovado', desde = now(), motivo = '', titulo = v_tit, conferido_nome = eu.nome, conferido_em = now() where id = b.id;
      insert into public.cartao_eventos(registro, acao, quem) values (b.id, 'Conferido e aprovado; título ' || v_tit || ' criado para pagar até ' || to_char(v_venc, 'DD/MM/YYYY'), quem);
      return jsonb_build_object('id', b.id, 'titulo', v_tit);
    elsif v_dec in ('devolver','reprovar') then
      if v_motivo = '' then raise exception 'Informe o motivo.'; end if;
      update public.reembolsos set situacao = case v_dec when 'devolver' then 'devolvido' else 'reprovado' end, desde = now(), motivo = v_motivo,
        conferido_nome = eu.nome, conferido_em = now() where id = b.id;
      insert into public.cartao_eventos(registro, acao, motivo, quem) values (b.id, case v_dec when 'devolver' then 'Devolvido para correção' else 'Reprovado na conferência' end, v_motivo, quem);
      return jsonb_build_object('id', b.id);
    end if;
    raise exception 'Decisão inválida.';
  end if;
  raise exception 'Ação desconhecida.';
end $$;

/* ---------- duplicidade: mesma data e mesmo valor em gasto no cartão ou reembolso já enviado e não reprovado ----------
   Quem lança só enxerga os próprios; por isso o banco responde. Do que a pessoa não pode ver, não sai número nem nome. */
create function private.cartao_achar_duplicados(p_itens jsonb, p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with p as (
    select (n - 1)::int i, nullif(x->>'valor', '')::numeric valor, nullif(x->>'data', '')::date data
    from jsonb_array_elements(case when jsonb_typeof(p_itens) = 'array' and jsonb_array_length(p_itens) <= 40 then p_itens else '[]' end) with ordinality t(x, n)
    where (select private.perfil_atual()) is not null
  ), l as (
    select g.id, g.dono, g.enviado_em, g.valor, g.data from public.gastos_cartao g where g.enviado_em is not null and g.situacao <> 'reprovado'
    union all
    select b.id, b.dono, b.enviado_em, (y->>'valor')::numeric, (y->>'data')::date from public.reembolsos b, jsonb_array_elements(b.itens) y
      where b.enviado_em is not null and b.situacao <> 'reprovado'
  )
  select coalesce(jsonb_agg(distinct jsonb_build_object('i', p.i, 'tipo', left(l.id, 2), 'id', case when private.cartao_ve_gasto(l.dono, l.enviado_em) then l.id end)), '[]')
  from p join l on l.valor = p.valor and l.data = p.data and l.id <> coalesce(p_id, '')
$$;
create function public.cartao_duplicados(p_itens jsonb, p_id text) returns jsonb
language sql stable set search_path = '' as $$ select private.cartao_achar_duplicados(p_itens, p_id) $$;
revoke all on function private.cartao_achar_duplicados(jsonb, text), public.cartao_duplicados(jsonb, text) from public, anon;
grant execute on function private.cartao_achar_duplicados(jsonb, text), public.cartao_duplicados(jsonb, text) to authenticated;
