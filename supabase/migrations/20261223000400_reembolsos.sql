-- Reembolso: qualquer pessoa com acesso lança uma compra que pagou do próprio bolso, o Financeiro confere e,
-- ao aprovar, nasce o título A pagar para a pessoa. Mesmo modelo dos gastos no cartão: o navegador só LÊ a tabela
-- e tudo o que grava passa por public.reembolso_acao(). Histórico, numeração e comprovantes são os mesmos do cartão.

create table public.reembolsos (
  id text primary key,
  chave uuid not null unique,                         -- evita gravar duas vezes o mesmo envio
  dono uuid not null references auth.users(id),
  usuario text not null,
  nome text not null,
  perfil text not null,
  valor numeric(12,2) check (valor is null or valor > 0),
  descricao text not null default '',                 -- o que foi comprado
  justificativa text not null default '',
  data date,
  estabelecimento text not null default '',
  categoria text not null default '',
  obra text,
  sem_obra boolean not null default false,
  pix text not null default '',                       -- opcional; fica só aqui, não vai para o título
  comprovantes jsonb not null default '[]',           -- [{id,nome,tipo,tamanho,caminho}]
  situacao text not null default 'rascunho' check (situacao in ('rascunho','conferencia','devolvido','reprovado','aprovado')),
  desde timestamptz not null default now(),
  motivo text not null default '',
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  conferido_nome text,
  conferido_em timestamptz,
  titulo text unique,                                 -- TIT- criado na aprovação; pagamento segue pela tela Títulos
  check ((situacao = 'aprovado') = (titulo is not null))
);
create index reembolsos_dono on public.reembolsos(dono);
insert into private.cartao_numeros values ('RB', 0);

/* ---------- quem pode ver: o dono; o Financeiro depois de enviado; a Direção, tudo ---------- */
alter table public.reembolsos enable row level security;
create policy reembolsos_ler on public.reembolsos for select to authenticated using (private.cartao_ve_gasto(dono, enviado_em));
revoke all on public.reembolsos from public, anon, authenticated;
grant select on public.reembolsos to authenticated, service_role;
alter publication supabase_realtime add table public.reembolsos;

create or replace function private.cartao_ve_registro(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when private.eh_diretoria() then true
    when p_id like 'GC-%' then exists (select 1 from public.gastos_cartao g where g.id = p_id and private.cartao_ve_gasto(g.dono, g.enviado_em))
    when p_id like 'RB-%' then exists (select 1 from public.reembolsos b where b.id = p_id and private.cartao_ve_gasto(b.dono, b.enviado_em))
    else coalesce(private.perfil_atual() = 'financeiro', false) end
$$;
create or replace function private.cartao_ve_arquivo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.perfil_atual() is not null and split_part(p_nome, '/', 1) = (select auth.uid())::text)
    or exists (select 1 from public.gastos_cartao g
      where g.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)) and private.cartao_ve_gasto(g.dono, g.enviado_em))
    or exists (select 1 from public.reembolsos b
      where b.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)) and private.cartao_ve_gasto(b.dono, b.enviado_em))
$$;
create or replace function private.cartao_apaga_arquivo(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.perfil_atual() is not null and split_part(p_nome, '/', 1) = (select auth.uid())::text
    and not exists (select 1 from public.gastos_cartao g
      where g.enviado_em is not null and g.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)))
    and not exists (select 1 from public.reembolsos b
      where b.enviado_em is not null and b.comprovantes @> jsonb_build_array(jsonb_build_object('caminho', p_nome)))
$$;
-- todos os perfis incluem comprovante, sempre na própria pasta
alter policy comprovantes_cartao_incluir on storage.objects
  with check (bucket_id = 'comprovantes-cartao' and split_part(name, '/', 1) = (select auth.uid())::text and (select private.perfil_atual()) is not null);

/* ---------- ações ---------- */
create function private.reembolso_executar(p_acao text, d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  eu public.perfis; quem text; b public.reembolsos;
  v_id text := nullif(d->>'id', ''); v_motivo text := left(btrim(coalesce(d->>'motivo', '')), 2000); v_dec text := d->>'decisao';
  v_falta text[] := '{}'; v_novo boolean := false; v_enviar boolean := coalesce((d->>'enviar')::boolean, false);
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

    b.valor := nullif(d->>'valor', '')::numeric; if b.valor <= 0 then b.valor := null; end if;
    b.descricao := left(btrim(coalesce(d->>'descricao', '')), 300);
    b.justificativa := left(btrim(coalesce(d->>'justificativa', '')), 2000);
    b.data := nullif(d->>'data', '')::date;
    b.estabelecimento := left(btrim(coalesce(d->>'estabelecimento', '')), 200);
    b.categoria := coalesce(d->>'categoria', '');
    b.sem_obra := coalesce((d->>'sem_obra')::boolean, false);
    b.obra := case when b.sem_obra then null else nullif(d->>'obra', '') end;
    b.pix := left(btrim(coalesce(d->>'pix', '')), 120);
    b.comprovantes := coalesce(d->'comprovantes', '[]');
    if b.data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da compra não pode ser futura.'; end if;
    if b.categoria not in ('','Combustível','Alimentação','Hospedagem','Material','Ferramenta','Manutenção de veículo','Pedágio/Estacionamento','Outros') then raise exception 'Categoria inválida.'; end if;
    if b.obra is not null and not exists (select 1 from public.obras o where o.id = b.obra) then raise exception 'Obra não encontrada.'; end if;
    if jsonb_typeof(b.comprovantes) <> 'array' or jsonb_array_length(b.comprovantes) > 20 then raise exception 'Comprovantes inválidos.'; end if;
    if exists (select 1 from jsonb_array_elements(b.comprovantes) x where split_part(coalesce(x->>'caminho', ''), '/', 1) <> eu.user_id::text
        or not exists (select 1 from storage.objects o where o.bucket_id = 'comprovantes-cartao' and o.name = x->>'caminho')) then
      raise exception 'Um dos comprovantes não chegou ao banco. Tente salvar de novo.'; end if;

    if v_enviar then
      if jsonb_array_length(b.comprovantes) = 0 then v_falta := v_falta || 'comprovante'::text; end if;
      if b.valor is null then v_falta := v_falta || 'valor'::text; end if;
      if b.data is null then v_falta := v_falta || 'data da compra'::text; end if;
      if b.descricao = '' then v_falta := v_falta || 'o que foi comprado'::text; end if;
      if b.estabelecimento = '' then v_falta := v_falta || 'estabelecimento'::text; end if;
      if b.categoria = '' then v_falta := v_falta || 'categoria'::text; end if;
      if b.obra is null and not b.sem_obra then v_falta := v_falta || 'obra'::text; end if;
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
      categoria = b.categoria, obra = b.obra, sem_obra = b.sem_obra, pix = b.pix, comprovantes = b.comprovantes,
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
create function public.reembolso_acao(p_acao text, p_dados jsonb) returns jsonb
language sql set search_path = '' as $$ select private.reembolso_executar(p_acao, p_dados) $$;
revoke all on function private.reembolso_executar(text, jsonb), public.reembolso_acao(text, jsonb) from public, anon;
grant execute on function private.reembolso_executar(text, jsonb), public.reembolso_acao(text, jsonb) to authenticated;

/* ---------- a leitura do comprovante por IA vale também para o reembolso (RB-) ---------- */
alter table public.cartao_leituras drop constraint cartao_leituras_id_fkey;
