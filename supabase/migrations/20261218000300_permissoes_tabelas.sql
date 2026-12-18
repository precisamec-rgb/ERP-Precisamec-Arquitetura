-- Permissões de tabela (a segurança fina continua nas políticas RLS)
do $$
declare t text;
begin
  foreach t in array string_to_array('perfis,config,usuarios,solicitacoes_compra,contratacoes,colaboradores,propostas,estoque,requisicoes,epis,ferramentas,valores,empresas,clientes,funil,listas_reposicao,recebimentos,cartao,folhas,dbv,custos,horas,fiscais,ocorrencias,desvios,titulos,ordens_compra,compras,obras,pendencias,anexos,aprovacoes,cargos,escalas,logs', ',') loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
