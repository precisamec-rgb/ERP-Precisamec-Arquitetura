# ERP Precisamec

Sistema de gestão da Precisamec Reparação Industrial e da Precisa Silos e Armazéns.

## O que é

Um único arquivo HTML (`index.html`) com o sistema completo: Direção, Comercial (com Suprimentos), Administrativo, Recursos Humanos, Financeiro, Almoxarifado, Encarregado e Supervisão.

- Feito em React, tudo dentro do próprio arquivo.
- Os dados ficam no banco do **Supabase** (login real, sincronização entre computadores e tempo real). O navegador guarda uma cópia de reserva.

## Como abrir

Baixe o `index.html` e abra no Chrome ou no Edge, com dois cliques.

## Versões

Cada mudança no sistema fica registrada no histórico do Git. Assim, não é mais preciso numerar o nome do arquivo.
O primeiro envio corresponde a `ERP_Precisamec_Sistema (43).html`.

## Endereço das telas e F5

- Cada tela tem endereço próprio (`#/tela`, por exemplo `#/fin_painel`). Voltar e avançar do navegador funcionam entre telas.
- Com a sessão válida, o F5 volta para a mesma tela e reabre o formulário que estava aberto, com o que já tinha sido digitado (fica só na aba, em `sessionStorage`).

## Preço da proposta

- Preço = custo × (1 + margem) ÷ (1 − imposto). A margem é um percentual do custo e o imposto incide sobre o valor total da nota. O faturamento direto entra no total sem margem e sem imposto.
- A proposta nessa conta tem `regraPreco: "custo"`. Sem a marca vale a conta anterior, custo ÷ (1 − margem − imposto), para o preço de proposta enviada ou aceita não mudar enquanto ela não volta para elaboração.
- Toda proposta *Em elaboração* passa para a conta nova quando é aberta para editar, inclusive a que já foi enviada e voltou para ajuste ou revisão; o preço só é gravado ao salvar.
- No resumo dessa conta, a linha do imposto mostra a alíquota (por exemplo, 19,0% do total da NF), e não o peso do imposto no valor total da proposta.
- Com faturamento direto, o resumo é uma soma de cima para baixo: custo sem o faturamento direto, lucro e imposto fecham em "Valor da nossa nota"; o faturamento direto entra uma vez só e o "Valor da proposta" é o total geral (`zzResFd`, comentário RESUMO-FAT-DIRETO).
- As faixas de alçada (12%, 20% e 30%) usam a margem na conta de cada proposta. O Homem-Hora usa a mesma conta no valor da hora normal.

## Proposta sem sinal

- No aceite há três opções: cliente paga o sinal, cliente não aceitou o sinal (adicional de 20% sobre o investimento) e proposta sem sinal (sem adicional). Cliente cadastrado como *Sem sinal* já vem com a terceira escolhida.
- Aceite já gravado com sinal: o Comercial ou a Direção usa *Seguir sem sinal*. O título do sinal é cancelado, a obra é criada e nenhum recebimento é registrado. Com a NF do sinal já registrada, o título precisa ser cancelado antes.

## Precificação alterada depois da proposta

- A proposta guarda em `basePrec` os salários e as premissas de *Custos e precificação* que usou e calcula com eles. Mudar a precificação não muda proposta nenhuma sozinha.
- Com a proposta *Em elaboração*, o bloco com valor alterado (Equipe, Campo, Admissão e estrutura, e os equivalentes no Homem-Hora) mostra o antes, o depois e o botão *Atualizar valores conforme precificação*. O preço acompanha a margem e só é gravado ao salvar.
- Proposta gravada antes desse campo: os valores anteriores (salário, hotel, refeições, km, admissão e estrutura) são achados pela memória de cálculo. No Homem-Hora, salário digitado à mão não é trocado.

## Transporte por dia de trabalho

- Transporte (bloco Campo) = km ida e volta × veículos × valor do km × dias de trabalho. Os dias são os úteis do período ou o número digitado em *Dias de transporte*. A *Viagem por veículo* continua cobrada uma vez.
- A proposta nessa conta tem `campo.transpDia`. Sem a marca vale a conta anterior (uma vez só), para o preço de proposta já enviada ou aceita não mudar; a que está *Em elaboração* passa para a nova ao ser aberta para editar, e o preço só é gravado ao salvar.

## Valor adicional na obra em andamento

- *+ Valor adicional* na obra e no detalhe da proposta (Comercial e Direção), enquanto a obra não está Encerrada nem Cancelada. Margem e imposto são opcionais e vêm desmarcados; marcados, usam a conta da proposta de origem (ver *Preço da proposta*).
- Fica em `propostas.dados.adicionais` (ou em `obras.dados.adicionais`, se a obra não tem proposta). Soma no preço da proposta, no PDF (bloco "Adicional" em Serviços e preços) e em `obra.receita`; serviços, itens, sinal, desconto e margem originais não mudam.
- *Editar* ajusta o adicional já lançado: a diferença vai para o preço da proposta, a receita e a cobrança ainda pendente, com o antes e o depois no histórico. Reduzir abaixo do já faturado é recusado.
- Cancelar pede motivo, mantém o registro e é recusado se a receita ficar abaixo do que já foi faturado.

## Títulos e custo da obra (Financeiro)

- O *Painel* do Financeiro é só para consulta: não tem *+ Novo título*. O *Fluxograma* fica na tela *Títulos* (A pagar e A receber, comentário `FLUXO-TITULOS`); mudou situação, origem ou baixa de título, atualize o desenho.
- Tela *Títulos* (`titulos`): todos os títulos, de todos os meses, com filtros, exportação CSV e *+ Novo título*. A tela *Custos* foi excluída; `#/custos` abre *Títulos*.
- O custo realizado da obra vem dos títulos A pagar com aquela obra (`zzTitCusto`): conta a partir do mês da competência, ou já se estiver Pago; Cancelado não conta. Lançamentos antigos da coleção `custos`, se houver, continuam somando.
- *+ Lançar custo*, na obra, abre o Novo título com a obra preenchida. *Já pago* (Financeiro e Direção) exige comprovante e cria o título como Pago.
- Compra: a OC gerada cria o título A pagar (`zzOcTitNovo`, `origem: 'oc'`) com fornecedor, valor, obra e categoria. O Financeiro informa vencimento e forma e lança em *Títulos*; o lançamento cria a aprovação do tipo `Pagamento` e a Direção decide em *Aprovações* (aprovado = Em aberto; reprovado = volta para Aguardando lançamento). A tela *Pagamentos* foi excluída; `#/banco` abre *Títulos*.
- Uma OC tem um só título. Com SC de obras diferentes, cada obra recebe no custo a parte das suas SC (`zzTitObras`). Cancelar o título devolve a OC para Não lançado e encerra a aprovação pendente.

## Recursos Humanos

Módulo com Colaboradores, Recrutamento e Escalas, para Direção, Administrativo e o perfil **Recursos Humanos** (`rh`). A tela Colaboradores só trata de RH; a obra de cada pessoa fica na Programação semanal e no Alocar colaborador da obra.

- **Férias:** ficam em `colaborador.ferias`. O período aquisitivo é calculado pela admissão. O alerta aparece 90 dias antes do limite para tirar (`AVISO`, no script `recursos-humanos-js`). Quem está de férias passa sozinho para "Férias / Afastado" e volta no fim.
- **Salário:** tabela `salarios` (migração `20261223000200_salarios.sql`, que precisa estar aplicada **antes** de publicar o HTML). Só Direção, Recursos Humanos e Administrativo leem e gravam. O valor nunca vai para `colaboradores` nem para o histórico, que os outros perfis recebem.
- **Ficha em abas:** Cadastro, Férias, Atestados, Salário e Histórico. O rodapé salva só o Cadastro; as outras abas gravam na hora.
- **Atestados:** tabela e bucket privado `atestados` (migração `20261228000200_atestados.sql`, que precisa estar aplicada **antes** de publicar o HTML). O documento (foto ou PDF) é obrigatório. Quem pode ver está em `private.pode_atestado()`, no banco, e em `podeAte()`, no HTML. Por ser dado de saúde, não vai para `colaboradores`, `anexos` nem para o histórico.
- **Perfil `rh`:** vê só este módulo e o *Reembolso*, que é de todos. Não abre a proposta pela SR nem vê o percentual do preço em Escalas. Precisa da migração `20261228000100_perfil_rh.sql` e da Edge Function `gerenciar-usuario` atualizada **antes** de publicar o HTML.

## Comentários da obra

- *Comentários*, na obra, substitui o antigo botão *Observações*: comentários com autor e hora, resposta e marcação de usuário com `@`. Quem é marcado recebe um número no sino; clicar abre o comentário.
- Exclui quem escreveu ou a Direção; se já tem resposta, fica "Comentário excluído". A exclusão vai para o histórico da obra.
- Tabela `comentarios` (migração `20261224000200_comentarios_obra.sql`, que precisa estar aplicada **antes** de publicar o HTML), um registro por comentário. O texto antigo de `obra.obsObra` continua guardado e aparece na obra.

## Programação semanal (Administrativo)

- Uma programação por semana, de domingo a sábado: em cada obra, os colaboradores, os veículos e os dias.
- *Colaboradores x Obra* mostra e altera a mesma semana: a programação é a única fonte de "em que obra a pessoa está". O campo `obra` do colaborador é a obra de hoje, copiada da programação da semana atual; semana ainda não programada segue esse campo.
- O mesmo colaborador pode ficar em várias obras na semana: em *Colaboradores x Obra* (lista e ficha) a coluna abre uma lista com marcação, e a pessoa aparece em cada obra marcada na programação e no PDF.
- *Alocar colaborador*, na obra, grava o período da pessoa em `obra.alocacoes` (padrão: início e fim da obra). As semanas já programadas recebem a pessoa na hora; as ainda não programadas são montadas com o período. Os dias da semana são da obra, não de cada pessoa.
- *Lançar avanço*, na obra, muda só o avanço físico, com as mesmas regras do *Editar obra* (medição ou NF; 100% = Concluída).
- *Veículos* é o cadastro da frota (nome, placa, ano, situação) e mostra a obra de cada um na semana.
- *Emitir PDF* gera o arquivo no próprio navegador (biblioteca jsPDF, embutida no HTML) para compartilhar no WhatsApp. Se a semana mudar depois de emitida, a próxima emissão sai como versão 2, 3…
- Tabelas: `programacoes` e `veiculos` (migração `20261221000100_programacao_semanal.sql`, que precisa estar aplicada **antes** de publicar o HTML).

## Gastos cartão corporativo (Encarregado, Supervisão, Financeiro e Direção)

- A tela de gastos (`gastos_cartao`, `sup_gastos_cartao`, `fin_gastos_cartao`) é a mesma em todos os módulos. A conferência e os relatórios ficam em *Financeiro > Conferência cartão* (`fin_conf_cartao`).
- Fluxo: Encarregado, Supervisão, Financeiro ou Direção lança com o comprovante → Financeiro confere → Financeiro monta o relatório → Direção decide em *Aprovações*. Na conferência há um só botão, *Reprovar* (motivo obrigatório): o gasto volta a quem lançou para corrigir e reenviar (situação `devolvido`, rótulo "Reprovado"); a situação `reprovado`, definitiva, não é mais gerada pelas telas. Numeração `GC-0001` (gastos) e `RGC-0001` (relatórios), gerada no banco.
- *Financeiro > Cadastro de cartões* (`fin_cartoes`): Financeiro e Direção cadastram (só os 4 últimos dígitos) e alocam a um colaborador do cadastro ou a quem tem acesso, ou deixam disponível; guarda o histórico de entregas. `responsavel`/`usuario` guardam o login ou o id `COL-`. A pessoa só lança compras das datas em que o cartão estava com ela.
- Leitura do comprovante por IA (PR 115): retirada em 2026-12-24, porque depende de crédito pago da API. A Edge Function `ler-comprovante` só responde 410 e a tabela `cartao_leituras` ficou guardada, sem uso. Para voltar, recupere o código do PR 115 no histórico.
- Código em `gastos-cartao/`: `gastos-cartao-dados.js` é o único que grava e lê; `gastos-cartao.js` tem as telas. Depois de mudar um arquivo, rode `python3 gastos-cartao/aplicar_no_html.py` para atualizar o `index.html`.
- Banco: migrações `20261222000100_gastos_cartao.sql` , `20261222000200_cartoes_direcao.sql` e `20261223000100_cartao_financeiro_lanca.sql`, que precisam estar aplicadas **antes** de publicar o HTML. O navegador só lê essas tabelas; toda gravação passa por `cartao_acao()`, que confere perfil, dono e situação e escreve o histórico. Comprovantes no bucket privado `comprovantes-cartao`.
- Cópia de teste com dados fictícios, fora do banco: `python3 gastos-cartao/gerar-copia-de-teste.py saida.html`.

## Reembolso (todos os perfis)

- *Reembolso* (`reembolso`, no módulo Financeiro, liberada a todos os perfis; quem não é do Financeiro vê o módulo só com esta tela): a pessoa lança o que pagou do próprio bolso, com foto, arquivo ou imagem colada. Cada um vê só os próprios; a Direção vê os de todos. Numeração `RB-0001`, gerada no banco.
- *Financeiro > Conferência reembolso* (`fin_conf_reembolso`): Financeiro e Direção aprovam ou reprovam; ninguém confere o próprio. Ao aprovar, informam até quando pagar, a forma e a categoria, e o título A pagar nasce na mesma gravação, `Em aberto`, com `origem: 'reembolso'` e `reembolso: 'RB-…'`. A situação "Pago" vem do título.
- Mesmo código dos gastos no cartão (`gastos-cartao/`), mesmos comprovantes e histórico. Banco: migração `20261223000400_reembolsos.sql` (tabela `reembolsos`, função `reembolso_acao()`) e `20261224000100_reembolso_itens.sql`, que precisam estar aplicadas **antes** de publicar o HTML.
- Cada solicitação aceita várias compras (`itens`, até 40), cada uma com seus comprovantes, valor, data, descrição, estabelecimento e categoria. Obra, chave Pix (obrigatória) e justificativa valem para a solicitação toda. As colunas antigas da tabela são o resumo, calculado no banco; o título sai com o total.
- Duplicidade (cartão e reembolso): mesma data e mesmo valor geram alerta para quem lança, para o Financeiro e no relatório da Direção. Não bloqueia. `cartao_duplicados()` responde a quem lança sem revelar número nem nome do lançamento de outra pessoa.

## Abrir e baixar anexos

- *Abrir* mostra o arquivo por cima da tela e nunca baixa; baixar é só pelo botão *Baixar*. Todo anexo passa por `zzVerArq` (comentário ABRIR-ANEXO), que usa a mesma janela dos comprovantes (`ampliar`, em `gastos-cartao/gastos-cartao.js`).
- O PDF usa o leitor do navegador. No celular, ou se o navegador estiver configurado para baixar PDF, as folhas são desenhadas pelo PDF.js 4.10.38 (Apache 2.0), carregado da pasta `pdfjs/` só nessa hora.
- Word, Excel e DWG não abrem no navegador: aparece um aviso com o botão *Baixar*.

## Supabase (banco de dados e login)

Projeto: `yibgdhdixezxqvbmaurp`. Tudo o que foi criado no banco está em `supabase/migrations/`.

- **Tabelas:** uma por coleção do ERP (`propostas`, `obras`, `clientes`, `solicitacoes_compra`, `ordens_compra`, `titulos` etc.), com `id` do registro e o registro inteiro em `dados` (jsonb). `logs` guarda o log de cada processo; `config` guarda contadores da numeração, premissas e atividades.
- **Login:** Supabase Auth, com **usuário e senha** (ex.: `andriw.oliveira`). Internamente o usuário vira o e-mail `usuario@usuarios.precisamec.com.br`, que nunca recebe mensagens; quem digitar um e-mail completo também entra. A tabela `perfis` liga cada login ao perfil do ERP (diretoria, comercial, administrativo, financeiro, almoxarife, encarregado, supervisor, rh).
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

### Acessos

- A Direção já tem acesso (criado em 18/12/2026). Os dados que estavam no HTML (cadastros, propostas, obras e anexos) já foram migrados para o banco.
- Novos acessos são criados pela tela *Usuários* da Direção (login = usuário, sem espaços).

## Proposta Homem-Hora (HH)

*Nova proposta* pergunta o tipo: **Preço Fechado** ou **Homem-Hora**. No HH, o salário informado para cada função vira valor por hora: (salário + encargos + despesas) ÷ horas do mês, com a margem sobre o custo e o imposto sobre o total da nota. A proposta não tem quantidade de pessoas nem valor total: a lista, a margem e a alçada usam o preço médio de uma hora normal, e a receita da obra é a soma do que foi medido. A tela *Apontamento HH* recebe as horas do dia (e pergunta a unidade só quando o cliente tem mais de uma), e *Fechar o mês* gera uma medição por unidade atendida, que segue para nota fiscal e cobrança.

- Código em `homem-hora/`. Depois de mudar, rode `python3 homem-hora/aplicar_no_html.py`.
- As horas ficam na tabela `horas_hh` (`supabase/migrations/20261224000300_horas_hh.sql`), que precisa existir no banco **antes** de publicar o HTML.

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

## Descrição do cargo (proposta e recrutamento)

Cada linha da equipe tem *Descrição na proposta e no RH* (`equipe[].descricao`; no Homem-Hora, `hh.itens[].nome`). Vazia, vale o nome do cargo no cadastro. Sai no quadro Equipe e no histograma do PDF e vai para a SR (`itens[].descricao`), onde o RH pode ajustar. `cargo` e `funcao` continuam sendo o cargo do cadastro, usados no cálculo, no salário e no cadastro do colaborador contratado.

## Cargos finalizados

Em *Custos e precificação*, o cargo não é mais excluído: *Finalizar* grava `baixa` (`data`, `motivo`, `por`, `quando`) e `ativo: false` em `cargos`. Ele sai das listas de escolha (proposta, Homem-Hora, recrutamento e colaborador), mas continua no cadastro, e as propostas que já o usam mantêm o custo. *Reativar*, em *Cargos finalizados*, desfaz.

## Cliente / fornecedor no título

O campo *Cliente / fornecedor* do título (`tParte`) busca enquanto se digita, por nome, fantasia ou CNPJ. Os clientes vêm do cadastro; os fornecedores, dos títulos a pagar e das compras, porque não há cadastro próprio de fornecedor. O título continua guardando só o nome (`parte`), e um nome fora da lista é aceito.

Quando o cliente tem mais de uma unidade com CNPJ no cadastro, o título mostra *Filial do cliente* (opcional, sem as baixadas) e grava `unidade` (`cliente`, `id`, `rotulo`, `cnpj`). Se a obra ou a proposta já tem filial, ela vem sugerida. A solicitação de NF começa pela filial do título.

A busca de *Cliente / fornecedor* também encontra as filiais dos clientes, por nome, cidade ou CNPJ, em *A pagar* e em *A receber*. Escolher a filial preenche o cliente e a filial. Fornecedor não tem cadastro, então não tem filiais na lista.

## Reabrir título

Título *Pago*, *Recebido* ou *Cancelado* tem o botão *Reabrir título* (Financeiro e Direção), com justificativa obrigatória. Pago e Recebido voltam para *Em aberto*; Cancelado volta para a etapa em que estava, e o de compra passa de novo pelo lançamento e pela aprovação. A reabertura fica em `titulos[].reaberturas` (`de`, `para`, `data`, `hora`, `por`, `motivo`, `pagamento`) e no histórico. O que a baixa ou o cancelamento tinha feito sozinho é desfeito junto: recebimento na proposta, obra encerrada pelo sistema, sinal e medição. Não reabre se o valor já foi cobrado em outro título. Código: bloco `TITULO-REABRIR` do `index.html`.

A obra fica no topo do formulário do título. Escolher a obra preenche o cliente e a filial dela, em *A receber* e em *A pagar*. Em *A pagar* o campo pode ser trocado pelo fornecedor, e o fornecedor já digitado não é apagado. A lista de obras desse campo mostra, nesta ordem, empresa, filial, proposta, escopo e valor (a receita, com os adicionais), com o código da obra no canto. A busca encontra por qualquer um deles. As listas de obra das outras telas não mostram isso.

Todo título precisa de uma obra **ou** de um objeto de custo. A regra vale ao salvar e ao lançar. A compra sem obra (estoque) recebe o objeto quando o Financeiro lança, e o reembolso pedido sem obra recebe na aprovação (migração `20261229000400_titulo_obra_ou_objeto.sql`, aplicar **antes** do merge). Exceção: o sinal, cobrado antes de a obra existir; ela é vinculada quando o sinal é recebido.

## Orçamentos do material

Ao salvar um orçamento sem fornecedor, valor ou arquivo, a janela marca em vermelho o que falta e avisa que nada foi salvo. Depois de salvo, o quadro na proposta mostra fornecedor, valor e o nome do arquivo, que abre no clique. O orçamento só vai para o banco quando a proposta é salva, e a tela avisa enquanto isso não acontece. Código: `ORCAMENTO-FALTA` no `index.html`.

## Pedido de cotação por WhatsApp

Na proposta, bloco *Materiais, locação e terceiros* (e na janela da proposta já enviada), *Pedir cotação por WhatsApp* abre a lista de itens para marcar e monta o texto para o fornecedor, com copiar e abrir no WhatsApp. O texto não leva custo, margem, valor da proposta nem nome do cliente, e nada é gravado. A unidade vem do fim da descrição do item, como em *Chapa inox (kg)*. Código: bloco `COTACAO-WHATSAPP` do `index.html`.

## Tabelas longas no PDF da proposta

Recursos, equipe e demais tabelas continuam na folha seguinte com o cabeçalho repetido. O corte é só entre linhas: a observação do item fica com o item e o título da seção fica com a primeira linha. Código: `PDF-TABELA-CONTINUA` no `index.html`.
