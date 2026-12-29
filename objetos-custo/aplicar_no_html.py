#!/usr/bin/env python3
"""Coloca a tela Objetos de custo no index.html. Pode rodar de novo a cada mudança nesta pasta.

Uso: python3 objetos-custo/aplicar_no_html.py [arquivo.html]
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
GANCHOS = [
    # menu e tela
    ('telas:[`fin_painel`,`titulos`,', 'telas:[`fin_painel`,`titulos`,`objetos_custo`,'),
    ('titulos:{nome:`Títulos`,mod:`financeiro`},', 'titulos:{nome:`Títulos`,mod:`financeiro`},objetos_custo:{nome:`Objetos de custo`,mod:`financeiro`},'),
    ('function Ne(e){return({', 'function Ne(e){return({objetos_custo:()=>M.clipboard(18),'),
    ('R.veiculos=()=>window.zzVeiTela();', 'R.veiculos=()=>window.zzVeiTela(),R.objetos_custo=()=>window.zzObjTela();'),
    ('window.__zzPrgApi={ac,', 'window.__zzPrgApi={titObras:zzTitObras,titCusto:zzTitCusto,tem:zzTem,ac,'),
    # dados
    ('programacoes.veiculos.comentarios.horasHH`', 'programacoes.veiculos.comentarios.horasHH.objetosCusto`'),
    ("horasHH: 'horas_hh'\n", "horasHH: 'horas_hh', objetosCusto: 'objetos_custo'\n"),
    # formulário do título: o mesmo campo escolhe obra ou objeto
    ('<label for="tObraBtn">Centro de custo / Obra</label>', '<label for="tObraBtn">Objeto de custo / Obra</label>'),
    ('<option value="">— sem obra —</option>`+r.map(', '<option value="">— sem obra e sem objeto —</option>`+zzObjOpcoes(t.obra?``:t.objeto)+r.map('),
    ('obra:document.getElementById(`tObra`).value,proposta:document.getElementById(`tProp`)', '...zzObjLer(document.getElementById(`tObra`).value),proposta:document.getElementById(`tProp`)'),
    # detalhe do título
    ('<div><label>Obra</label><div class="val">`+(zzTitObras(t).length>1?', '<div><label>`+(!t.obra&&t.objeto?`Objeto de custo`:`Obra`)+`</label><div class="val">`+(!t.obra&&t.objeto?l(zzObjNome(t.objeto)):zzTitObras(t).length>1?'),
    # lista de títulos: coluna, filtro, busca e CSV
    ('cel(`Obra`,zzTitObras(e).map(', 'cel(`Obra / objeto`,!e.obra&&e.objeto?l(zzObjNome(e.objeto)):zzTitObras(e).map('),
    ('`tit-cod`)+cel(`Vencimento`', '!e.obra&&e.objeto?`tit-obj`:`tit-cod`)+cel(`Vencimento`'),
    ('<th>Cliente / fornecedor</th><th>Obra</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Anexo</th>', '<th>Cliente / fornecedor</th><th>Obra / objeto</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Anexo</th>'),
    ('sel(`ftObra`,`Centro de custo / Obra`,`obra`,`Todas`,[[`-`,`Sem obra`]].concat(', 'sel(`ftObra`,`Objeto de custo / Obra`,`obra`,`Todos`,[[`-`,`Sem obra e sem objeto`]].concat([...new Set(w.titulos.filter(e=>!e.obra).map(e=>e.objeto).filter(Boolean))].map(e=>[e,zzObjNome(e)]).sort((e,t)=>e[1].localeCompare(t[1],`pt-BR`)),'),
    ('if(V.obra&&!zzTitObras(e).some(e=>V.obra===`-`?!e.obra:e.obra===V.obra))return!1;', 'if(V.obra&&!(!e.obra&&e.objeto?e.objeto===V.obra:zzTitObras(e).some(e=>V.obra===`-`?!e.obra:e.obra===V.obra)))return!1;'),
    ('sem([e.id,e.descricao,e.documento,e.parte,e.obs,e.obra,', 'sem([e.id,e.descricao,e.documento,e.parte,e.obs,e.obra,zzObjNome(e.objeto),'),
    ('`Anexos`,`ProximaAcao`,`Categoria`,`Documento`]', '`Anexos`,`ProximaAcao`,`Categoria`,`Documento`,`ObjetoDeCusto`]'),
    ('e.categoria||``,e.documento||``]}),r=', 'e.categoria||``,e.documento||``,e.obra?``:zzObjNome(e.objeto)]}),r='),
    # listas com busca por digitação
    ("var FILTROS=['ftTipo',", "var FILTROS=['ocTipo','ftTipo',"),
]
h = open(HTML, encoding='utf-8').read()
for antes, depois in GANCHOS:
    if depois in h:
        continue
    if h.count(antes) != 1:
        sys.exit('Gancho não encontrado uma única vez (%d): %s' % (h.count(antes), antes[:90]))
    h = h.replace(antes, depois)
ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
bloco = '<style id="objetos-custo">\n%s\n</style>\n<script id="objetos-custo-js">\n%s\n</script>\n' % (ler('objetos-custo.css'), ler('objetos-custo.js'))
h = re.sub(r'<style id="objetos-custo">.*?</style>\n<script id="objetos-custo-js">.*?</script>\n', '', h, flags=re.S)
ALVO = '<script id="manter-formulario">'
if h.count(ALVO) != 1:
    sys.exit('Ponto de entrada não encontrado')
h = h.replace(ALVO, bloco + ALVO)
open(HTML, 'w', encoding='utf-8').write(h)
CAM = os.path.join(os.path.dirname(AQUI), 'supabase', 'erp-supabase.js')
c = open(CAM, encoding='utf-8').read()
if 'objetosCusto' not in c:
    open(CAM, 'w', encoding='utf-8').write(c.replace("horasHH: 'horas_hh'\n", "horasHH: 'horas_hh', objetosCusto: 'objetos_custo'\n"))
print('Objetos de custo aplicado em', HTML)
