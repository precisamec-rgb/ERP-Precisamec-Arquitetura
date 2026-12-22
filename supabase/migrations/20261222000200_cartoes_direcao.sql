-- 1) A Direção tem todos os acessos do cartão: lança, confere, monta relatórios, cadastra e aloca.
--    Continua valendo que ninguém confere nem aprova gasto lançado por si mesmo.
-- 2) O cartão pode ficar com qualquer colaborador do cadastro (id COL-...), não só com quem tem login.
-- Troca só os trechos abaixo da função criada em 20261222000100; para se algum não for encontrado.
do $mig$
declare
  f text := pg_get_functiondef('private.cartao_executar(text,jsonb)'::regprocedure);
  t text[] := array[
    $a$if eu.perfil not in ('encarregado','supervisor') then raise exception 'Só Encarregado e Supervisão lançam gastos no cartão.'; end if;$a$,
    $a$if eu.perfil not in ('encarregado','supervisor','diretoria') then raise exception 'Só Encarregado, Supervisão e Direção lançam gastos no cartão.'; end if;$a$,
    $a$if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro confere os gastos.'; end if;$a$,
    $a$if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção conferem os gastos.'; end if;$a$,
    $a$if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro monta relatórios.'; end if;$a$,
    $a$if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção montam relatórios.'; end if;$a$,
    $a$if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro exclui rascunhos de relatório.'; end if;$a$,
    $a$if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção excluem rascunhos de relatório.'; end if;$a$,
    $a$'Conferido e aprovado pelo Financeiro'$a$,
    $a$'Conferido e aprovado'$a$,
    $a$'Reprovado pelo Financeiro'$a$,
    $a$'Reprovado na conferência'$a$,
    $a$if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro cadastra cartões.'; end if;$a$,
    $a$if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção cadastram cartões.'; end if;$a$,
    $a$if eu.perfil <> 'financeiro' then raise exception 'Só o Financeiro aloca cartões.'; end if;$a$,
    $a$if eu.perfil not in ('financeiro','diretoria') then raise exception 'Só o Financeiro e a Direção alocam cartões.'; end if;$a$,
    $a$select nome into v_txt from public.perfis where usuario = v_para and ativo;$a$,
    $a$if v_para like 'COL-%' then select nullif(btrim(dados->>'nome'), '') into v_txt from public.colaboradores where id = v_para;
      else select nome into v_txt from public.perfis where usuario = v_para and ativo; end if;$a$,
    $a$'Escolha uma pessoa com acesso ativo ao sistema.'$a$,
    $a$'Escolha um colaborador do cadastro ou uma pessoa com acesso ativo.'$a$,
    $a$'Devolvido ao Financeiro em '$a$,
    $a$'Devolvido, cartão disponível em '$a$];
begin
  for i in 1..array_length(t, 1) by 2 loop
    if (length(f) - length(replace(f, t[i], ''))) <> length(t[i]) then raise exception 'Trecho não encontrado: %', t[i]; end if;
    f := replace(f, t[i], t[i + 1]);
  end loop;
  execute f;
end $mig$;

-- comprovante: a Direção também inclui, na própria pasta
alter policy comprovantes_cartao_incluir on storage.objects
  with check (bucket_id = 'comprovantes-cartao' and split_part(name, '/', 1) = (select auth.uid())::text and (select private.perfil_atual()) in ('encarregado','supervisor','diretoria'));
