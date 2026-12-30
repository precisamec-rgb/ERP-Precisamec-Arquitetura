-- Cadastro de cartões: finalizar, reativar e excluir.
--   Finalizar: o cartão sai de uso e fica na lista de finalizados, com todo o histórico. Se estava com alguém, a devolução é registrada na mesma data.
--   Excluir: só para cartão que nunca teve gasto lançado (nem rascunho). Leva junto os períodos de alocação; os eventos ficam.
-- Acrescenta as ações à função criada em 20261222000100; para se algum trecho não for encontrado.
alter table public.cartoes_credito
  add column finalizado_em date,
  add column finalizado_motivo text not null default '',
  add column finalizado_nome text,
  add constraint cartoes_credito_finalizado check (finalizado_em is null or (not ativo and responsavel is null));

do $mig$
declare
  f text := pg_get_functiondef('private.cartao_executar(text,jsonb)'::regprocedure);
  t text[] := array[
    $a$      if not c.ativo and v_txt is not null then raise exception 'Este cartão ainda está com alguém.$a$,
    $a$      if exists (select 1 from public.cartoes_credito where id = v_id and finalizado_em is not null) then raise exception 'Este cartão está finalizado. Reative antes de editar.'; end if;
      if not c.ativo and v_txt is not null then raise exception 'Este cartão ainda está com alguém.$a$,
    $a$  /* ----- Financeiro: alocação (usuario vazio = devolvido ao Financeiro) ----- */$a$,
    $a$  /* ----- Financeiro: finalizar, reativar e excluir cartão ----- */
  elsif p_acao in ('cartao_finalizar','cartao_reativar','cartao_excluir') then
    if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção finalizam, reativam ou excluem cartões.'; end if;
    select * into c from public.cartoes_credito where id = v_id for update;
    if c.id is null then raise exception 'Cartão não encontrado.'; end if;
    if p_acao = 'cartao_finalizar' then
      if c.finalizado_em is not null then raise exception 'Este cartão já está finalizado.'; end if;
      if d ? 'de' and coalesce(d->>'de', '') <> coalesce(c.responsavel, '') then raise exception 'Este cartão mudou de mão enquanto a tela estava aberta. Confira de novo.'; end if;
      v_dia := nullif(d->>'data', '')::date; v_motivo := left(v_motivo, 500);
      if v_dia is null or v_dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data, que não pode ser futura.'; end if;
      if exists (select 1 from public.cartao_alocacoes where cartao = c.id and coalesce(fim, inicio) > v_dia) then raise exception 'A data é anterior à última movimentação deste cartão.'; end if;
      if exists (select 1 from public.gastos_cartao where cartao = c.id and data > v_dia) then raise exception 'Há gasto lançado neste cartão depois desta data.'; end if;
      update public.cartao_alocacoes set fim = v_dia, recebido_nome = eu.nome where cartao = c.id and fim is null returning nome into v_txt;
      update public.cartoes_credito set ativo = false, responsavel = null, finalizado_em = v_dia, finalizado_motivo = v_motivo, finalizado_nome = eu.nome, atualizado_em = now() where id = c.id;
      insert into public.cartao_eventos(registro, acao, motivo, quem) values (c.id, 'Cartão finalizado em ' || to_char(v_dia, 'DD/MM/YYYY') || coalesce(', devolvido por ' || v_txt, ''), v_motivo, quem);
    elsif p_acao = 'cartao_reativar' then
      if c.finalizado_em is null then raise exception 'Este cartão não está finalizado.'; end if;
      update public.cartoes_credito set ativo = true, finalizado_em = null, finalizado_motivo = '', finalizado_nome = null, atualizado_em = now() where id = c.id;
      insert into public.cartao_eventos(registro, acao, quem) values (c.id, 'Cartão reativado', quem);
    else
      if exists (select 1 from public.gastos_cartao where cartao = c.id) then raise exception 'Este cartão já tem gasto lançado e não pode ser excluído. Use Finalizar para guardar o histórico.'; end if;
      delete from public.cartao_alocacoes where cartao = c.id;
      delete from public.cartoes_credito where id = c.id;
      insert into public.cartao_eventos(registro, acao, quem) values (c.id, 'Cartão excluído: ' || c.apelido || ' •••• ' || c.final, quem);
    end if;
    return jsonb_build_object('id', c.id);

  /* ----- Financeiro: alocação (usuario vazio = devolvido ao Financeiro) ----- */$a$];
begin
  for i in 1..array_length(t, 1) by 2 loop
    if (length(f) - length(replace(f, t[i], ''))) <> length(t[i]) then raise exception 'Trecho não encontrado: %', t[i]; end if;
    f := replace(f, t[i], t[i + 1]);
  end loop;
  execute f;
end $mig$;
