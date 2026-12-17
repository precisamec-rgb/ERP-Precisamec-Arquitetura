# ERP Precisamec

Sistema de gestão da Precisamec Reparação Industrial e da Precisa Silos e Armazéns.

## O que é

Um único arquivo HTML (`index.html`) com o sistema completo: Direção, Comercial (com Suprimentos), Administrativo, Financeiro, Almoxarifado, Encarregado e Supervisão.

- Feito em React, tudo dentro do próprio arquivo.
- Os dados ficam no navegador de quem usa (localStorage e IndexedDB). Ainda não existe servidor nem sincronização entre computadores.
- Para fazer backup ou restaurar, use o painel "Dados do sistema".

## Como abrir

Baixe o `index.html` e abra no Chrome ou no Edge, com dois cliques.

## Versões

Cada mudança no sistema fica registrada no histórico do Git. Assim, não é mais preciso numerar o nome do arquivo.
O primeiro envio corresponde a `ERP_Precisamec_Sistema (43).html`.

## Próximos passos

- Ajustes de layout (em andamento)
- Banco de dados e login real com Supabase

## Publicação na Vercel

O sistema é um site estático: não precisa de build.

Na Vercel, importe este repositório e deixe as opções assim:
- **Framework Preset:** Other
- **Build Command:** vazio
- **Output Directory:** vazio (a raiz do repositório)

O `vercel.json` faz o navegador sempre buscar a versão mais nova do `index.html` e impede que o Google indexe o site. O `robots.txt` reforça isso.

Atenção: cada pessoa que abre o site tem os próprios dados, guardados no navegador dela. Ainda não há banco de dados compartilhado (próxima fase: Supabase).
