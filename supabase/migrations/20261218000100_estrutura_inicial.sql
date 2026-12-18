-- ERP Precisamec · Estrutura inicial no Supabase
-- Uma tabela por coleção do ERP. Cada registro é guardado inteiro (jsonb), igual ao HTML.
-- Segurança: só usuário logado e com perfil ativo na tabela perfis lê e grava.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Perfis de acesso: liga o login (auth.users) ao perfil do ERP
create table public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usuario text not null unique,
  nome text not null,
  perfil text not null check (perfil in ('diretoria','comercial','administrativo','financeiro','almoxarife','encarregado','supervisor')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
comment on table public.perfis is 'Liga cada login do Supabase Auth a um usuário e perfil do ERP.';

create or replace function private.perfil_atual() returns text
language sql stable security definer set search_path = '' as $$
  select p.perfil from public.perfis p where p.user_id = (select auth.uid()) and p.ativo
$$;
create or replace function private.eh_diretoria() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.perfil = 'diretoria' from public.perfis p where p.user_id = (select auth.uid()) and p.ativo), false)
$$;
revoke all on function private.perfil_atual(), private.eh_diretoria() from public, anon;
grant execute on function private.perfil_atual(), private.eh_diretoria() to authenticated;

alter table public.perfis enable row level security;
create policy perfis_ler on public.perfis for select to authenticated
  using (user_id = (select auth.uid()) or (select private.eh_diretoria()));
create policy perfis_incluir on public.perfis for insert to authenticated with check ((select private.eh_diretoria()));
create policy perfis_alterar on public.perfis for update to authenticated using ((select private.eh_diretoria())) with check ((select private.eh_diretoria()));
create policy perfis_excluir on public.perfis for delete to authenticated using ((select private.eh_diretoria()));

-- Carimbo de alteração
create or replace function private.carimbar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := (select auth.uid());
  return new;
end $$;

-- Configurações e contadores (seq, premissas, atividades etc.)
create table public.config (
  chave text primary key,
  valor jsonb,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);

-- Uma tabela por coleção do ERP (id do registro + registro inteiro em jsonb)
do $$
declare t text;
begin
  foreach t in array string_to_array('usuarios,solicitacoes_compra,contratacoes,colaboradores,propostas,estoque,requisicoes,epis,ferramentas,valores,empresas,clientes,funil,listas_reposicao,recebimentos,cartao,folhas,dbv,custos,horas,fiscais,ocorrencias,desvios,titulos,ordens_compra,compras,obras,pendencias,anexos,aprovacoes,cargos,escalas,logs', ',') loop
    execute format('create table public.%I (
      id text primary key,
      dados jsonb not null,
      criado_em timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      atualizado_por uuid default auth.uid()
    )', t);
  end loop;
  foreach t in array string_to_array('config,usuarios,solicitacoes_compra,contratacoes,colaboradores,propostas,estoque,requisicoes,epis,ferramentas,valores,empresas,clientes,funil,listas_reposicao,recebimentos,cartao,folhas,dbv,custos,horas,fiscais,ocorrencias,desvios,titulos,ordens_compra,compras,obras,pendencias,anexos,aprovacoes,cargos,escalas,logs', ',') loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select private.perfil_atual()) is not null)
      with check ((select private.perfil_atual()) is not null)', t || '_acesso', t);
    execute format('create trigger %I before insert or update on public.%I
      for each row execute function private.carimbar()', t || '_carimbo', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

-- Contadores de numeração: nunca diminuem (mescla pelo maior valor)
create or replace function public.mesclar_contador(p_chave text, p_valor jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare atual jsonb; novo jsonb; k text;
begin
  if (select private.perfil_atual()) is null then raise exception 'sem acesso'; end if;
  select valor into atual from public.config where chave = p_chave for update;
  if atual is null then
    novo := p_valor;
  elsif jsonb_typeof(p_valor) = 'number' and jsonb_typeof(atual) = 'number' then
    novo := to_jsonb(greatest(atual::numeric, p_valor::numeric));
  elsif jsonb_typeof(p_valor) = 'object' and jsonb_typeof(atual) = 'object' then
    novo := atual;
    for k in select jsonb_object_keys(p_valor) loop
      if jsonb_typeof(p_valor->k) = 'number' and jsonb_typeof(atual->k) = 'number' then
        novo := jsonb_set(novo, array[k], to_jsonb(greatest((atual->>k)::numeric, (p_valor->>k)::numeric)));
      else
        novo := jsonb_set(novo, array[k], p_valor->k);
      end if;
    end loop;
  else
    novo := p_valor;
  end if;
  insert into public.config(chave, valor) values (p_chave, novo)
    on conflict (chave) do update set valor = excluded.valor;
  return novo;
end $$;
revoke all on function public.mesclar_contador(text, jsonb) from public, anon;
grant execute on function public.mesclar_contador(text, jsonb) to authenticated;

