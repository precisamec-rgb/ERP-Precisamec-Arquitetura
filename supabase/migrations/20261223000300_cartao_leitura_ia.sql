-- Leitura do comprovante por IA: o que a foto mostra, para comparar com o que foi digitado.
-- Quem grava é só a função ler-comprovante do servidor. O navegador do Financeiro e da Direção só lê.
create table public.cartao_leituras (
  id text primary key references public.gastos_cartao(id) on delete cascade,  -- número do gasto
  caminhos text[] not null,                           -- comprovantes lidos; se mudarem, a leitura não vale mais
  situacao text not null default 'lendo' check (situacao in ('lendo','pronta','falhou')),
  valor numeric(12,2),                                -- vazio = não deu para ler
  data date,
  estabelecimento text,
  erro text not null default '',
  modelo text not null default '',
  desde timestamptz not null default now()
);
alter table public.cartao_leituras enable row level security;
create policy cartao_leituras_ler on public.cartao_leituras for select to authenticated using ((select private.perfil_atual()) in ('financeiro','diretoria'));
revoke all on public.cartao_leituras from public, anon, authenticated;
grant select on public.cartao_leituras to authenticated;
grant select, insert, update on public.cartao_leituras to service_role;
alter publication supabase_realtime add table public.cartao_leituras;

-- Reserva a leitura: devolve true só para uma chamada, para a mesma foto não ser paga duas vezes.
create function public.cartao_leitura_reservar(p_gasto text, p_caminhos text[], p_de_novo boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.cartao_leituras as l (id, caminhos) values (p_gasto, p_caminhos)
  on conflict (id) do update set caminhos = excluded.caminhos, situacao = 'lendo', valor = null, data = null, estabelecimento = null, erro = '', modelo = '', desde = now()
    where l.caminhos <> excluded.caminhos
      or (l.situacao = 'falhou' and p_de_novo)
      or (l.situacao = 'lendo' and l.desde < now() - interval '3 minutes');
  return found;
end $$;
revoke all on function public.cartao_leitura_reservar(text, text[], boolean) from public, anon, authenticated;
grant execute on function public.cartao_leitura_reservar(text, text[], boolean) to service_role;
