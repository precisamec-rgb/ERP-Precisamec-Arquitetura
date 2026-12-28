-- Perfil Recursos Humanos (rh): acesso só ao módulo Recursos Humanos, incluindo os salários.
-- Administrativo e Direção continuam como estavam.
alter table public.perfis drop constraint perfis_perfil_check;
alter table public.perfis add constraint perfis_perfil_check
  check (perfil in ('diretoria','comercial','administrativo','financeiro','almoxarife','encarregado','supervisor','rh'));

alter policy salarios_ler on public.salarios using ((select private.perfil_atual()) in ('diretoria','administrativo','rh'));
alter policy salarios_incluir on public.salarios with check ((select private.perfil_atual()) in ('diretoria','administrativo','rh'));
alter policy salarios_excluir on public.salarios using ((select private.perfil_atual()) in ('diretoria','administrativo','rh'));

-- nome do perfil no histórico do reembolso
do $mig$
declare
  f text := pg_get_functiondef('private.reembolso_executar(text,jsonb)'::regprocedure);
  de text := $a$when 'almoxarife' then 'Almoxarifado' else$a$;
begin
  if (length(f) - length(replace(f, de, ''))) <> length(de) then raise exception 'Trecho não encontrado: %', de; end if;
  execute replace(f, de, $a$when 'almoxarife' then 'Almoxarifado' when 'rh' then 'Recursos Humanos' else$a$);
end $mig$;
