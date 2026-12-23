-- "Novo gasto" para todos que têm a tela Cartão corporativo: o Financeiro também lança.
-- Continua valendo que ninguém confere nem aprova gasto lançado por si mesmo.
do $mig$
declare
  f text := pg_get_functiondef('private.cartao_executar(text,jsonb)'::regprocedure);
  de text := $a$if eu.perfil not in ('encarregado','supervisor','diretoria') then raise exception 'Só Encarregado, Supervisão e Direção lançam gastos no cartão.'; end if;$a$;
  para text := $a$if eu.perfil not in ('encarregado','supervisor','financeiro','diretoria') then raise exception 'Só Encarregado, Supervisão, Financeiro e Direção lançam gastos no cartão.'; end if;$a$;
begin
  if (length(f) - length(replace(f, de, ''))) <> length(de) then raise exception 'Trecho não encontrado: %', de; end if;
  execute replace(f, de, para);
end $mig$;

-- comprovante: o Financeiro também inclui, na própria pasta
alter policy comprovantes_cartao_incluir on storage.objects
  with check (bucket_id = 'comprovantes-cartao' and split_part(name, '/', 1) = (select auth.uid())::text and (select private.perfil_atual()) in ('encarregado','supervisor','financeiro','diretoria'));
