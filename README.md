# ERP Precisamec

Sistema de gestão da Precisamec Reparação Industrial e da Precisa Silos e Armazéns.

## O que é

Um único arquivo HTML (`index.html`) com o sistema completo: Direção, Comercial (com Suprimentos), Administrativo, Financeiro, Almoxarifado, Encarregado e Supervisão.

- Feito em React, tudo dentro do próprio arquivo.
- Os dados ficam no banco do **Supabase** (login real, sincronização entre computadores e tempo real). O navegador guarda uma cópia de reserva.
- Para fazer backup ou restaurar, use o painel "Dados do sistema".

## Como abrir

Baixe o `index.html` e abra no Chrome ou no Edge, com dois cliques.

## Versões

Cada mudança no sistema fica registrada no histórico do Git. Assim, não é mais preciso numerar o nome do arquivo.
O primeiro envio corresponde a `ERP_Precisamec_Sistema (43).html`.

## Supabase (banco de dados e login)

Projeto: `yibgdhdixezxqvbmaurp`. Tudo o que foi criado no banco está em `supabase/migrations/`.

- **Tabelas:** uma por coleção do ERP (`propostas`, `obras`, `clientes`, `solicitacoes_compra`, `ordens_compra`, `titulos` etc.), com `id` do registro e o registro inteiro em `dados` (jsonb). `logs` guarda o log de cada processo; `config` guarda contadores da numeração, premissas e atividades.
- **Login:** Supabase Auth (e-mail e senha). A tabela `perfis` liga cada login ao perfil do ERP (diretoria, comercial, administrativo, financeiro, almoxarife, encarregado, supervisor).
- **Segurança (RLS):** só usuário logado com perfil ativo lê ou grava. Só a Direção altera `perfis`.
- **Cadastro de acessos:** a tela *Usuários* da Direção chama a Edge Function `gerenciar-usuario` (`supabase/functions/`), que cria o login com a chave secreta guardada só no servidor.
- **Anexos:** bucket privado `anexos` no Storage.
- **Numeração:** continua igual (PRO-, SC-, REQ-…). Os contadores no banco nunca diminuem, e um número criado ao mesmo tempo por dois usuários gera um aviso, sem sobrescrever nada.

### Como o HTML recebe a configuração

O site não tem build, então o navegador não lê o `.env`. O comando abaixo lê o `.env` e grava a URL e a chave **publicável** dentro do `index.html`, junto com a biblioteca `@supabase/supabase-js` e a camada `supabase/erp-supabase.js`:

```
npm install
npm run aplicar-supabase
```

Use o mesmo comando para ligar ao Supabase uma versão nova do HTML (por exemplo, depois de um ajuste de layout). O `.env` fica fora do Git; veja `.env.example`.

Sem essa configuração, o HTML funciona como antes, só no navegador e com os acessos de demonstração.

### Primeiro acesso

1. No painel do Supabase, em *Authentication → Users → Add user*, crie o login da Direção (e-mail e senha, com *Auto Confirm User*).
2. Cadastre o perfil desse login como `diretoria` na tabela `perfis`.
3. Entre no ERP com esse e-mail. Como o banco está vazio, o sistema pergunta se quer **migrar os dados** deste navegador. Confirme uma única vez.
4. Os demais acessos são criados pela tela *Usuários* da Direção (o login é o e-mail).

## Próximos passos

- Ajustes de layout (em andamento)
- Tirar do HTML os anexos de exemplo embutidos (~16 MB), agora que podem ficar no Storage
- Permissões por módulo também no banco (hoje o banco exige login e perfil ativo; o que cada perfil vê continua controlado pelas telas)

## Publicação na Vercel

O sistema é um site estático: não precisa de build.

Na Vercel, importe este repositório e deixe as opções assim:
- **Framework Preset:** Other
- **Build Command:** vazio
- **Output Directory:** vazio (a raiz do repositório)

O `vercel.json` faz o navegador sempre buscar a versão mais nova do `index.html` e impede que o Google indexe o site. O `robots.txt` reforça isso.

Com o Supabase ligado, todos os computadores veem os mesmos dados. A Vercel não precisa de variáveis de ambiente: a configuração pública já vai dentro do `index.html`.
