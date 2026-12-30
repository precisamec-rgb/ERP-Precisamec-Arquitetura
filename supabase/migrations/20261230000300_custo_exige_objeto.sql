-- Nenhum custo sem objeto de custo (regra do usuário, 30/12/2026). Aplicar DEPOIS de classificar o que já existe.
alter table public.titulos add constraint titulo_a_pagar_exige_objeto
  check (dados->>'tipo' is distinct from 'A pagar' or coalesce(dados->>'objeto', '') <> '');
alter table public.gastos_cartao add constraint gasto_aprovado_exige_objeto
  check (situacao not in ('aprovado','em_relatorio','encerrado') or coalesce(objeto, '') <> '');
