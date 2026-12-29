#!/usr/bin/env python3
"""Soma a mão de obra própria ao custo da obra no index.html. Pode rodar de novo a cada mudança nesta pasta.

Uso: python3 mao-de-obra/aplicar_no_html.py [arquivo.html]
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
GANCHOS = [
    # listas dos indicadores do Painel
    ('n=a.reduce((e,t)=>e+(Number(t.custoReal)||0),0);return{itens:a,ir:`obras`', 'n=a.reduce((e,t)=>e+zzMoCusto(t),0);return{itens:a,ir:`obras`'),
    ('[`Custo real`,e=>i(e.custoReal),`r`],[`Margem`,e=>Number(e.receita)?o((1-(Number(e.custoReal)||0)/Number(e.receita))*100):`—`,`r`]', '[`Custo real`,e=>i(zzMoCusto(e)),`r`],[`Margem`,e=>Number(e.receita)?o((1-zzMoCusto(e)/Number(e.receita))*100):`—`,`r`]'),
    ('String(a.filter(e=>!Number(e.custoReal)).length)', 'String(a.filter(e=>!zzMoCusto(e)).length)'),
    # Painel
    ('n=e.reduce((e,t)=>e+t.custoReal,0),r=t?(1-n/t)*100:0', 'n=e.reduce((e,t)=>e+zzMoCusto(t),0),r=t?(1-n/t)*100:0'),
    ('e.slice(0,5).map(e=>{let t=e.custoReal&&e.receita>0?(1-e.custoReal/e.receita)*100:null,', 'e.slice(0,5).map(e=>{let q=zzMoCusto(e),t=q&&e.receita>0?(1-q/e.receita)*100:null,'),
    # lista de obras
    ('{t:`Custo real.`,f:e=>e.custoReal?i(e.custoReal):`—`},{t:`Margem de lucro`,f:e=>{if(!e.custoReal||!(e.receita>0))return`<span class="muted">—</span>`;let t=(1-e.custoReal/e.receita)*100;', '{t:`Custo real.`,f:e=>zzMoCusto(e)?i(zzMoCusto(e)):`—`},{t:`Margem de lucro`,f:e=>{let q=zzMoCusto(e);if(!q||!(e.receita>0))return`<span class="muted">—</span>`;let t=(1-q/e.receita)*100;'),
    # janela da obra
    ('let n=t.custoReal&&t.receita>0?(1-t.custoReal/t.receita)*100:null,r=t.proposta?', 'let r=t.proposta?'),
    ('<div><label>Custo realizado</label><div class="val">`+(t.custoReal?i(t.custoReal):`—`)+(s.length?` <span class="xs muted">(`+s.length+` lançamento`+(s.length>1?`s`:``)+`)</span>`:``)+`</div></div><div><label>Margem de lucro</label><div class="val" style="color:`+(n==null?`var(--muted2)`:n<20?`var(--danger)`:`var(--green)`)+`">`+(n==null?`—`:o(n))+`</div></div></div>`+zzObAbas(', '`+zzMoInd(t,s.length)+`</div>`+zzObAbas('),
    ('zzCustoGraf(t,r,s,f)', 'zzCustoGraf(t,r,s.concat(zzMoItens(t.id)),f)'),
    ('`<div class="empty" style="padding:16px">Nenhum custo lançado.</div>`)+`</div>`],[`anexos`', '`<div class="empty" style="padding:16px">Nenhum custo lançado.</div>`)+`</div>`+zzMoSec(t)],[`anexos`'),
]
h = open(HTML, encoding='utf-8').read()
for antes, depois in GANCHOS:
    if h.count(depois) == 1 and (antes not in h or antes in depois):
        continue
    if h.count(antes) != 1:
        sys.exit('Gancho não encontrado uma única vez (%d): %s' % (h.count(antes), antes[:90]))
    h = h.replace(antes, depois)
ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
bloco = '<style id="mao-de-obra">\n%s\n</style>\n<script id="mao-de-obra-js">\n%s\n</script>\n' % (ler('mao-de-obra.css'), ler('mao-de-obra.js'))
h = re.sub(r'<style id="mao-de-obra">.*?</style>\n<script id="mao-de-obra-js">.*?</script>\n', '', h, flags=re.S)
ALVO = '<script id="manter-formulario">'
if h.count(ALVO) != 1:
    sys.exit('Ponto de entrada não encontrado')
open(HTML, 'w', encoding='utf-8').write(h.replace(ALVO, bloco + ALVO))
print('Mão de obra aplicada em', HTML)
