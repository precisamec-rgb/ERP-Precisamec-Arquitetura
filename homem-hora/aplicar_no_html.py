#!/usr/bin/env python3
"""Coloca a proposta Homem-Hora e o apontamento de horas no index.html. Pode rodar de novo a cada mudança nesta pasta.

Uso: python3 homem-hora/aplicar_no_html.py [arquivo.html]
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
INI, FIM = '/*HOMEM-HORA:INICIO*/', '/*HOMEM-HORA:FIM*/'
ALVO_JS = '/*LANCAR-AVANCO:'
ALVO_CSS = '<style id="valor-adicional">'
SRV = '`<section class="pg-sec"><h2 class="pg-h"><span>Serviços`+(o?'
GANCHOS = [
    # menu e tela
    ('telas:[`propostas`,`com_obras`,', 'telas:[`propostas`,`com_obras`,`hh_com`,'),
    ('telas:[`folha`,`enc_horas`,', 'telas:[`folha`,`enc_horas`,`hh_enc`,'),
    ('telas:[`equipes`,`desvios`,`interfaces`,', 'telas:[`equipes`,`desvios`,`interfaces`,`hh_sup`,'),
    ('telas:[`programacao`,`veiculos`]', 'telas:[`hh_adm`,`programacao`,`veiculos`]'),
    ('horas:{nome:`Horas por obra`,mod:`administrativo`},', 'horas:{nome:`Horas por obra`,mod:`administrativo`},hh_adm:{nome:`Apontamento HH`,mod:`administrativo`},hh_com:{nome:`Apontamento HH`,mod:`comercial`},hh_enc:{nome:`Apontamento HH`,mod:`encarregado`},hh_sup:{nome:`Apontamento HH`,mod:`supervisao`},'),
    ('function Ne(e){return({', 'function Ne(e){return({hh_adm:()=>M.clock(18),hh_com:()=>M.clock(18),hh_enc:()=>M.clock(18),hh_sup:()=>M.clock(18),'),
    ('R.adm_custos=function(){', 'R.hh_adm=R.hh_com=R.hh_enc=R.hh_sup=()=>zzHhTela(),R.adm_custos=function(){'),
    # dados
    ('anexos.programacoes.veiculos.comentarios`', 'anexos.programacoes.veiculos.comentarios.horasHH`'),
    ("programacoes: 'programacoes', veiculos: 'veiculos', comentarios: 'comentarios'\n", "programacoes: 'programacoes', veiculos: 'veiculos', comentarios: 'comentarios', horasHH: 'horas_hh'\n"),
    # nova proposta: escolha do tipo
    ('if(t.closest(`[data-nova-prop]`)){ya();return}', 'if(t.closest(`[data-nova-prop]`)){zzTipoProp();return}'),
    ('function ya(){Sa(),G={', 'function ya(tp){Sa(),G={'),
    ('camposMaestro:{},demoMaestro:!1},lo()}let ba=[', 'camposMaestro:{},demoMaestro:!1},tp===`hh`&&zzHhNovo(),lo()}let ba=['),
    ('let ba=[`empresa`,`servicos`,', 'let ba=[`empresa`,`hhfun`,`hhesc`,`servicos`,'),
    ('let n={empresa:$a,periodo:Ma,', 'let n={hhfun:zzHhFun,hhesc:zzHhEsc,empresa:$a,periodo:Ma,'),
    ('+wa(`servicos`,`2 · Serviços da proposta`', '+(zzHh(G)?zzHhBlocos():wa(`servicos`,`2 · Serviços da proposta`'),
    (',!!xa.resumo,co())+wa(`pagamento`,', ',!!xa.resumo,co()))+wa(`pagamento`,'),
    ('wa(`pagamento`,`9 · Pagamento`', 'wa(`pagamento`,(zzHh(G)?7:9)+` · Pagamento`'),
    ('wa(`clausulas`,`10 · Cl', 'wa(`clausulas`,(zzHh(G)?8:10)+` · Cl'),
    ('wa(`info`,`11 · Inf', 'wa(`info`,(zzHh(G)?9:11)+` · Inf'),
    ('kick:`Comercial · precificação`,', 'kick:zzHh(G)?`Comercial · Homem-Hora`:`Comercial · precificação`,'),
    # o km não é estimado na proposta HH: os campos de transporte e viagem são só do Preço Fechado
    ('<div class="fg"><div class="field"><label>Transporte — km ida e volta', '`+(zzHh(G)?zzHhCampoExtra():`<div class="fg"><div class="field"><label>Transporte — km ida e volta'),
    ('Informe os km da viagem para ver o cálculo.`)+`</div>`}', 'Informe os km da viagem para ver o cálculo.`)+`</div>`)}'),
    ('function zzY(){zzPrecoMargem();', 'function zzY(){if(zzHh(G))return zzHhY();zzPrecoMargem();'),
    ('return zzBpCom(e.basePrec,()=>Cs(e));let t=e.inicio,', 'return zzBpCom(e.basePrec,()=>Cs(e));if(zzHh(e))return zzHhCs(e);let t=e.inicio,'),
    # salvar, abrir e pré-visualizar
    ('let r=e===`rascunho`;if(!r&&!(G.servicos', 'let r=e===`rascunho`;if(zzHh(G)&&!r){let e=zzHhFalta();if(e){xa[e[0]]||yo(e[0]);N(e[1]);return}}if(!r&&!(G.servicos'),
    ('Object.assign(e,{clienteDados:Mn(G.clienteId)||e.clienteDados||null,', 'Object.assign(e,zzHh(G)?{tipoProposta:`hh`,hh:JSON.parse(JSON.stringify(G.hh))}:{},{clienteDados:Mn(G.clienteId)||e.clienteDados||null,'),
    ('w.propostas.unshift(d),G.id=u,', 'zzHh(G)&&(d.tipoProposta=`hh`,d.clausulasVersao=G.clausulasVersao||`v1`,d.clausulasAlterada=ge(d.clausulas,d.clausulasVersao),d.hh=JSON.parse(JSON.stringify(G.hh))),w.propostas.unshift(d),G.id=u,'),
    ('!G.equipe.length&&G.linhas.length&&(G.precificacaoAnterior=!0),lo()', '!G.equipe.length&&G.linhas.length&&(G.precificacaoAnterior=!0),zzHhCarrega(t),lo()'),
    ('n=re();return{id:t,empresaEmiteId:', 'n=re();return{tipoProposta:G.tipoProposta||``,hh:G.hh?JSON.parse(JSON.stringify(G.hh)):null,id:t,empresaEmiteId:'),
    # proposta nova enviada direto para aprovação já está salva: não perguntar se quer descartar
    (':(D(),H(),Je(`propostas`),Zo(u)', ':(G.sujo=!1,D(),H(),Je(`propostas`),Zo(u)'),
    # PDF, lista e detalhe da proposta
    ('function gr(e,t,n,r){let o=e===`comercial`', 'function gr(e,t,n,r){t=zzHhEqNome(t,e);let o=e===`comercial`'),
    ('+se+zzHistPar(t)+', '+se+(zzHh(t)?``:zzHistPar(t))+'),
    ('`<span class="pid-rev">`+zzRevTx(e)+`</span>`:``)+`</td>', '`<span class="pid-rev">`+zzRevTx(e)+`</span>`:``)+(zzHh(e)?`<span class="pid-hh">Homem-Hora</span>`:``)+`</td>'),
    ('</div></div></div><div class="sec"><h4>Composição de custo (interna)`', '</div></div></div>`+zzHhDetalhe(t)+`<div class="sec"><h4>Composição de custo (interna)`'),
    # HH não tem quantidade de pessoas nem valor total: preço médio por hora no lugar do preço da proposta
    ('+(e.hospedagem===`casa`?`<div class="fg"><div class="field"><label>Quantidade de casas', '+(e.hospedagem===`casa`&&!zzHh(G)?`<div class="fg"><div class="field"><label>Quantidade de casas'),
    ('function Ia(){let e=G.estrutura', 'function Ia(b){if(zzHh(G)&&!b)return zzHhAdm();let e=G.estrutura'),
    ('function Kn(e){return e&&', 'function Kn(e){return zzHh(e)?zzHhCusto1(e):e&&'),
    ('function mgR(e){let b=mgBase(e);return b.baseMr>0?B(b.lucro/b.baseMr*100):0}', 'function mgR(e){let b=mgBase(e);return zzHhMg(e,B(zzLucroPc(e,b.lucro,b.baseCusto,b.baseMr)))}'),
    ('f=bd+AD.baseMr?(d+AD.lucro)/(bd+AD.baseMr)*100:0,', 'f=zzHhMg(t,rc?zzLucroPc(t,B(d+AD.lucro),B(n-qz+AD.baseCusto),0):bd+AD.baseMr?(d+AD.lucro)/(bd+AD.baseMr)*100:0),'),
    ('h=m?m.map(e=>`<tr><td>`+l(e.bloco)+`</td><td>`+l(e.desc)+`', 'h=m?m.map(e=>`<tr><td>`+l(e.bloco)+`</td><td>`+l(e.desc===`Alimentação mensal`?`Ticket alimentação`:e.desc)+`'),
    ('function pr(e){return B(fr(e)', 'function pr(e){return zzHh(e)?zzHhPreco1(e):B(fr(e)'),
    ('function zzErBase(e){', 'function zzErBase(e){if(zzHh(e)){let v=zzHhPreco1(e);return[{tipo:`Serviço`,desc:`Hora normal (média das funções)`,qtd:1,unit:v,valor:v,investimento:!1}]}'),
    ('u=e=>B(e.reduce((e,t)=>e+mr(t),0)),f=s.length?', 'u=e=>B(e.reduce((e,t)=>e+(zzHh(t)?0:mr(t)),0)),f=s.length?'),
    ('<td class="c-din num">`+i(mr(e))+`</td>', '<td class="c-din num">`+zzPrecoTx(e)+`</td>'),
    ('<label>Valor da proposta</label><div class="val big">`+i(ir(t))+`', '<label>Valor da proposta</label><div class="val big">`+(zzHh(t)?zzPrecoTx(t):i(ir(t)))+`'),
    ('let n=ir(t),r=t.sinalRecebido&&', 'let n=zzTotalCobrar(t),r=t.sinalRecebido&&'),
    ('let t=ir(e),n=e.sinalRecebido&&', 'let t=zzTotalCobrar(e),n=e.sinalRecebido&&'),
    ('+ae+ce+(o?y:``)', '+ae+ce+(o&&!zzHh(t)?y:``)'),
    ('m=(t.memoriaPrec&&t.memoriaPrec.length?', 'm=(t.memoriaPrec&&t.memoriaPrec.length&&!(zzHh(t)&&!t.hh.porHora)?'),
    ('`prop`)+`<div class="sec"><div class="summary"><div class="sum-row head"><span>De que o preço se compõe</span>', '`prop`)+`<div class="sec"><div class="summary"><div class="sum-row head"><span>De que o preço se compõe`+(zzHh(t)?` (média de uma hora normal)`:``)+`</span>'),
    ('· preço `+i(ir(t)),motivo:e,', '· preço `+(zzHh(t)?zzPrecoTx(t):i(ir(t))),motivo:e,'),
    ('· preço `+i(ir(e)),motivo:`Revisão', '· preço `+(zzHh(e)?zzPrecoTx(e):i(ir(e))),motivo:`Revisão'),
    ('· preço `+i(ir(t)),motivo:(t.condicoes', '· preço `+(zzHh(t)?zzPrecoTx(t):i(ir(t))),motivo:(t.condicoes'),
    (':`Preço da proposta`)+`</span><span>`+i(B((t.semSinal', ':zzHh(t)?`Preço médio por hora`:`Preço da proposta`)+`</span><span>`+i(B((t.semSinal'),
    ('+(_divP!==0?`', '+(_divP!==0&&!zzHh(t)?`'),
    ('`+a.pessoas+` pessoa(s)) · custo `', '`+(zzHh(G)?G.hh.itens.length+` função(ões)`:a.pessoas+` pessoa(s)`)+`) · custo `'),
    ('receita:B(r),custoPrev:B(i),custoReal:0', 'receita:zzHh(e)?0:B(r),custoPrev:zzHh(e)?0:B(i),custoReal:0'),
    ('function D(){(w.contratacoes', 'function D(){zzHhSync();(w.contratacoes'),
    ('if(r<=0){N(`A receita precisa ser maior que zero.`)', 'if(r<=0&&!zzHhObra(t)){N(`A receita precisa ser maior que zero.`)'),
    ('let t=e.custoReal?(1-e.custoReal/e.receita)*100:null,n=(1-e.custoPrev/e.receita)*100;', 'let t=e.custoReal&&e.receita>0?(1-e.custoReal/e.receita)*100:null,n=e.receita>0?(1-e.custoPrev/e.receita)*100:0;'),
    ('f:e=>{if(!e.custoReal)return`<span class="muted">—</span>`;let t=(1-e.custoReal/e.receita)', 'f:e=>{if(!e.custoReal||!(e.receita>0))return`<span class="muted">—</span>`;let t=(1-e.custoReal/e.receita)'),
    ('let n=t.custoReal?(1-t.custoReal/t.receita)*100:null,', 'let n=t.custoReal&&t.receita>0?(1-t.custoReal/t.receita)*100:null,'),
    ('{t:`Avanço físico`,k:`c-av`,f:e=>{let t=it(e)', '{t:`Avanço físico`,k:`c-av`,f:e=>{if(zzHhObra(e)&&it(e)<100)return`<span class="muted">por hora</span>`;let t=it(e)'),
    ('<label>Avanço físico</label><div class="val">`+zzPct(it(t))+`', '<label>Avanço físico</label><div class="val">`+(zzHhObra(t)&&it(t)<100?`por hora`:zzPct(it(t)))+`'),
    ('+(window.zzCustoGraf?', '+(window.zzCustoGraf&&!zzHhObra(t)?'),
    # informações adicionais longas dividem entre as folhas do PDF, em vez de deixar meia folha em branco
    ('ee+`<div class="pg-info">`+l(t.infoAdicionais).replace(/\\n/g,`<br>`)+`</div></section>`', 'ee+`<div class="pg-info pg-info-d">`+l(t.infoAdicionais).split(`\\n`).map(e=>`<div>`+(e.trim()?e:`<br>`)+`</div>`).join(``)+`</div></section>`'),
    (".pg-srv-l,.pg-claus-b';", ".pg-srv-l,.pg-claus-b,.pg-info-d';"),
    # obra: a cobrança vem das horas, não do avanço
    ('function zzFatPlano(o,receita,av,sit){', 'function zzFatPlano(o,receita,av,sit){if(zzHhObra(o))return zzHhPlano(o,receita,av,sit);'),
    ('||rec<(Number(o.receita)||0)-.01)return``;', '||rec<zzHhAlvo(o)-.01)return``;'),
    ('function zzAvancoPode(o){return ', 'function zzAvancoPode(o){return!zzHhObra(o)&&'),
    ('function zzAdPode(o){return ', 'function zzAdPode(o){return!zzHhObra(o)&&'),
    ('function zzFatResumo(o){', 'function zzFatResumo(o){if(zzHhObra(o))return zzHhResumoObra(o);'),
    ('||n[0];return(zzMedPode()?', '||n[0];return(zzHhObra(o)?`<button class="btn btn-light" data-hhir="`+l(o.id)+`">Apontamento de horas</button>`:``)+(zzMedPode()?'),
    ('function dt(e){let t=(w.obras||[]).find(t=>t.id===e);if(!t)return;', 'function dt(e){let t=(w.obras||[]).find(t=>t.id===e);if(!t)return;if(zzHhObra(t))return zzHhBoletim(t);'),
    ('<div class="xs muted">avanço `+zzPct(m.avanco)+`</div>', '<div class="xs muted">`+l(zzMedRot(m))+`</div>'),
    ('Medição `+t.n+` · avanço `+zzPct(t.avanco)+`</td>', 'Medição `+t.n+` · `+l(zzMedRot(t))+`</td>'),
    ('sub:o.cliente+` · avanço `+zzPct(m.avanco)+` · `+i(m.valor)', 'sub:o.cliente+` · `+zzMedRot(m)+` · `+i(m.valor)'),
    # título e NF da medição por horas
    ('+`Avanço `+zzPct(av)+` · `+String(o.escopo||o.id).slice(0,140)', '+(m&&m.hh?zzMedRot(m):`Avanço `+zzPct(av))+` · `+String(o.escopo||o.id).slice(0,140)'),
    ('m&&(t.medicao=m.id),w.titulos.unshift(t)', 'm&&(t.medicao=m.id,m.hh&&(t.hh={mes:m.hh.mes,filial:m.hh.filialNome,min:m.hh.min})),w.titulos.unshift(t)'),
    ('uni=unis.find(e=>doc&&', 'hh=tit&&tit.hh||null,uni=hh?unis.find(e=>norm(e.rotulo)===norm(hh.filial))||null:unis.find(e=>doc&&'),
    ('+(p?` referente orçamento `+p.id:', '+(hh?` em `+hh.filial+`, `+zzHhMin(hh.min)+` de homem-hora em `+zzHhMesNome(hh.mes)+`,`:``)+(p?` referente orçamento `+p.id:'),
    ('(sin?`<input type="hidden" id="nf_avanco" value="0">`', '(sin||hh?`<input type="hidden" id="nf_avanco" value="0">`'),
    ('return{sinal:sin,emissora:', 'return{sinal:sin,hh:hh?zzHhMesNome(hh.mes)+` · `+hh.filial+` · `+zzHhMin(hh.min):``,emissora:'),
    (':[`Avanço físico`,av]]]]', ':d.hh?[`Período`,d.hh]:[`Avanço físico`,av]]]]'),
    ('.innerHTML=`Contrato `+i(contrato)+', '.innerHTML=hh?`Medição por hora: `+l(hh.filial)+` · `+zzHhMesNome(hh.mes)+` · `+zzHhMin(hh.min)+`.`+(uni?``:` <b>Escolha a unidade ou confira o CNPJ: a filial não foi encontrada no cadastro do cliente.</b>`):`Contrato `+i(contrato)+'),
]
def main():
    s = open(HTML, encoding='utf-8').read()
    for antes, depois in GANCHOS:
        if depois in s: continue
        if s.count(antes) != 1: sys.exit('Ponto não encontrado no HTML (%d): %s' % (s.count(antes), antes[:90]))
        s = s.replace(antes, depois)
    if '(zzHh(t)?zzHhPdf(t,o):' not in s:  # serviços e resumo de preços do PDF
        if s.count(SRV) != 1: sys.exit('Bloco de serviços do PDF não encontrado.')
        a = s.index(SRV); b = s.index(':``)+ae+ce', a) + 4
        s = s[:a] + '(zzHh(t)?zzHhPdf(t,o):' + s[a:b] + ')' + s[b:]
    ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
    js, css = ler('homem-hora.js'), ler('homem-hora.css')
    if re.search(r'</(script|style)', css, re.I) or re.search(r'</script', js, re.I): sys.exit('Conteúdo quebraria o HTML.')
    s = re.sub(re.escape(INI) + '.*?' + re.escape(FIM) + '\n', '', s, flags=re.S)
    s = re.sub(r'<style id="homem-hora">.*?</style>\n', '', s, flags=re.S)
    for alvo in (ALVO_JS, ALVO_CSS):
        if s.count(alvo) != 1: sys.exit('Ponto de inclusão não encontrado: ' + alvo)
    s = s.replace(ALVO_JS, INI + '\n' + js + '\n' + FIM + '\n' + ALVO_JS)
    s = s.replace(ALVO_CSS, '<style id="homem-hora">\n' + css + '\n</style>\n' + ALVO_CSS)
    open(HTML, 'w', encoding='utf-8').write(s)
    print('Homem-Hora aplicado em', HTML)
if __name__ == '__main__': main()
