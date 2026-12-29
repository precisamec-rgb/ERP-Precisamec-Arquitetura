-- Todo título precisa de obra ou objeto de custo. O reembolso pedido "Sem obra / uso geral" passa a receber
-- o objeto de custo na aprovação, e o título já nasce com ele.
do $mig$
declare
  f text := pg_get_functiondef('private.reembolso_executar(text,jsonb)'::regprocedure);
  de text; para text;
begin
  de := $a$v_cat text; v_dia timestamp$a$; para := $a$v_cat text; v_obj text; v_dia timestamp$a$;
  if (length(f) - length(replace(f, de, ''))) <> length(de) then raise exception 'Trecho não encontrado: %', de; end if;
  f := replace(f, de, para);

  de := $a$then raise exception 'Escolha a categoria do título.'; end if;$a$;
  para := de || $a$
      if b.obra is null then
        v_obj := nullif(d->>'objeto', '');
        if v_obj is null then raise exception 'Escolha o objeto de custo do título. Se o campo não aparece, atualize a página (F5).'; end if;
        if not exists (select 1 from public.objetos_custo o where o.id = v_obj) and not exists (select 1 from public.veiculos v where v.id = v_obj) then
          raise exception 'Objeto de custo não encontrado.'; end if;
      end if;$a$;
  if (length(f) - length(replace(f, de, ''))) <> length(de) then raise exception 'Trecho não encontrado: %', de; end if;
  f := replace(f, de, para);

  de := $a$'obra', coalesce(b.obra, ''), 'proposta'$a$; para := $a$'obra', coalesce(b.obra, ''), 'objeto', coalesce(v_obj, ''), 'proposta'$a$;
  if (length(f) - length(replace(f, de, ''))) <> length(de) then raise exception 'Trecho não encontrado: %', de; end if;
  execute replace(f, de, para);
end $mig$;
