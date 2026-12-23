#!/usr/bin/env python3
"""Coloca a tela Gastos no Cartão no index.html. Pode rodar de novo a cada mudança nos arquivos desta pasta.

Uso: python3 gastos-cartao/aplicar_no_html.py [arquivo.html]  (sempre a partir do index.html da main)
Muda pontos pequenos do código do ERP (menu, Aprovações) e embute os arquivos desta pasta + pdf-lib.
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
INICIO, FIM = '<!-- GASTOS-CARTAO:INICIO -->', '<!-- GASTOS-CARTAO:FIM -->'
GANCHOS = [
    # telas no menu de cada módulo
    # a tela antiga "Cartão corporativo" saiu do menu; o endereço dela volta ao início
    ('`horas`,`fechamento`].includes(e)', '`horas`,`fechamento`,`cartao`].includes(e)'),
    ('telas:[`folha`,`enc_horas`,`fiscalizacao`,`ocorrencias`]}', 'telas:[`folha`,`enc_horas`,`fiscalizacao`,`ocorrencias`,`gastos_cartao`]}'),
    ('telas:[`equipes`,`desvios`,`interfaces`]}', 'telas:[`equipes`,`desvios`,`interfaces`,`sup_gastos_cartao`]}'),
    ('cartao:{nome:`Cartão corporativo`,mod:`financeiro`},', 'cartao:{nome:`Cartão corporativo`,mod:`financeiro`},fin_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`financeiro`},gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`encarregado`},sup_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`supervisao`},'),
    ('function Ne(e){return({', 'function Ne(e){return({gastos_cartao:()=>M.card(18),sup_gastos_cartao:()=>M.card(18),fin_gastos_cartao:()=>M.card(18),'),
    # tela Cadastro de cartões (cadastro e alocação)
    ('sup_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`supervisao`},', 'sup_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`supervisao`},fin_cartoes:{nome:`Cadastro de cartões`,mod:`financeiro`},'),
    ('fin_gastos_cartao:()=>M.card(18),', 'fin_gastos_cartao:()=>M.card(18),fin_cartoes:()=>M.card(18),'),
    ('R.gastos_cartao=()=>zzGcTelaMeus(', 'R.fin_cartoes=()=>zzGcTelaCartoes(),R.gastos_cartao=()=>zzGcTelaMeus('),
    # a tela de gastos é igual em todos os módulos; conferência e relatórios ficam em tela própria do Financeiro
    ('`fin_cartoes`,`fin_gastos_cartao`]}', '`fin_cartoes`,`fin_conf_cartao`,`fin_gastos_cartao`]}'),
    ('fin_cartoes:{nome:`Cadastro de cartões`,mod:`financeiro`},', 'fin_cartoes:{nome:`Cadastro de cartões`,mod:`financeiro`},fin_conf_cartao:{nome:`Conferência cartão`,mod:`financeiro`},'),
    ('fin_cartoes:()=>M.card(18),', 'fin_cartoes:()=>M.card(18),fin_conf_cartao:()=>M.card(18),'),
    ('R.fin_gastos_cartao=()=>zzGcTelaFin(),', 'R.fin_gastos_cartao=()=>zzGcTelaMeus(),R.fin_conf_cartao=()=>zzGcTelaFin(),'),
    ('R.gastos_cartao=()=>zzGcTelaMeus(`encarregado`),R.sup_gastos_cartao=()=>zzGcTelaMeus(`supervisor`),', 'R.gastos_cartao=()=>zzGcTelaMeus(),R.sup_gastos_cartao=()=>zzGcTelaMeus(),'),
    # contador de pendências no menu (e no sino da Direção)
    ('t=w.aprovacoes.filter(e=>e.status===`Pendente`).length;document.getElementById(`nav`)', 't=w.aprovacoes.filter(e=>e.status===`Pendente`).length+zzGcConta(`aprovacoes`);document.getElementById(`nav`)'),
    ('let n=e===`aprovacoes`&&t?`<span class="n">`+t+`</span>`:``;', 'let q=e===`aprovacoes`?t:e===`colaboradores`?zzRhConta():zzGcConta(e),n=q?`<span class="n">`+q+`</span>`:``;'),
    # Aprovações da Direção: relatórios entram na mesma lista
    ('R.aprovacoes=function(){let e=w.aprovacoes,', 'R.aprovacoes=function(){let e=zzGcAprov(w.aprovacoes),'),
    ('/Proposta/i.test(e.tipo||``):St!==`Pagamento`||', '/Proposta/i.test(e.tipo||``):St===`Cartao`?!!e._gc:St!==`Pagamento`||'),
    ('OC · Pagamentos<span class="cnt-n">`+u+`</span></button></div>', 'OC · Pagamentos<span class="cnt-n">`+u+`</span></button><button type="button" class="erp-seg-btn`+(St===`Cartao`?` active`:``)+`" data-ap-tipo="Cartao">Gastos cartão corporativo<span class="cnt-n">`+a.filter(e=>e._gc).length+`</span></button></div>'),
    ('b=f.length?f.map(e=>{let t=At(e),', 'b=f.length?f.map(e=>{if(e._gc)return zzGcCard(e);let t=At(e),'),
    # filtros com digitação
    ("'scTipoSel','scSitSel']", "'scTipoSel','scSitSel','gcFUsuario','gcFCartao','gcFObra','gcFCat','gcFSit']"),
]
def main():
    s = open(HTML, encoding='utf-8').read()
    for antes, depois in GANCHOS:
        if depois in s: continue
        if s.count(antes) != 1: sys.exit('Ponto não encontrado no HTML (%d): %s' % (s.count(antes), antes[:90]))
        s = s.replace(antes, depois)
    ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
    for n in ('pdf-lib.min.js', 'gastos-cartao-dados.js', 'gastos-cartao.js', 'gastos-cartao.css'):
        if re.search(r'</(script|style)', ler(n), re.I): sys.exit(n + ' quebraria o HTML.')
    bloco = '\n'.join([INICIO, '<style id="gastos-cartao">', ler('gastos-cartao.css'), '</style>',
        '<script type="text/plain" id="pdf-lib">/* pdf-lib 1.17.1 (MIT): só é carregada quando há comprovante em PDF no relatório */', ler('pdf-lib.min.js'), '</script>',
        '<script id="gastos-cartao-dados">', ler('gastos-cartao-dados.js'), '</script>', '<script id="gastos-cartao-js">', ler('gastos-cartao.js'), '</script>', FIM]) + '\n'
    s = re.sub(re.escape(INICIO) + '.*?' + re.escape(FIM) + '\n', '', s, flags=re.S)
    alvo = '<script id="manter-formulario">'
    if s.count(alvo) != 1: sys.exit('Não achei o ponto de inclusão.')
    open(HTML, 'w', encoding='utf-8').write(s.replace(alvo, bloco + alvo))
    print('Gastos no Cartão aplicado em', HTML)
if __name__ == '__main__': main()
