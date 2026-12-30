#!/usr/bin/env python3
"""Coloca as telas Gastos cartão corporativo e Reembolso no index.html. Pode rodar de novo a cada mudança nos arquivos desta pasta.

Uso: python3 gastos-cartao/aplicar_no_html.py [arquivo.html]  (sempre a partir do index.html da main)
Muda pontos pequenos do código do ERP (menu, Aprovações) e embute os arquivos desta pasta + pdf-lib.
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
INICIO, FIM = '<!-- GASTOS-CARTAO:INICIO -->', '<!-- GASTOS-CARTAO:FIM -->'
# (antes, depois) ou (antes, depois, marca): com a marca no HTML o ponto já foi aplicado, mesmo que outra tela tenha entrado no meio
GANCHOS = [
    # telas no menu de cada módulo
    # a tela antiga "Cartão corporativo" saiu do menu; o endereço dela volta ao início
    ('`horas`,`fechamento`].includes(e)', '`horas`,`fechamento`,`cartao`].includes(e)'),
    ('`ocorrencias`]}', '`ocorrencias`,`gastos_cartao`]}'),
    ('`interfaces`]}', '`interfaces`,`sup_gastos_cartao`]}', '`sup_gastos_cartao`]}'),
    ('cartao:{nome:`Cartão corporativo`,mod:`financeiro`},', 'cartao:{nome:`Cartão corporativo`,mod:`financeiro`},fin_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`financeiro`},gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`encarregado`},sup_gastos_cartao:{nome:`Gastos cartão corporativo`,mod:`supervisao`},'),
    ('function Ne(e){return({', 'function Ne(e){return({gastos_cartao:()=>M.card(18),sup_gastos_cartao:()=>M.card(18),fin_gastos_cartao:()=>M.card(18),', 'sup_gastos_cartao:()=>M.card(18),fin_gastos_cartao:()=>M.card(18),'),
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
    # Reembolso: tela do Financeiro que todos os perfis veem; para quem não é do Financeiro o módulo aparece só com ela. Antes era um módulo próprio
    ('telas:[`suprimentos`]},{id:`reembolso`,nome:`Reembolso`,icon:`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`,telas:[`reembolso`]}].sort(', 'telas:[`suprimentos`]}].sort('),
    (',zzRee=Object.keys(f).forEach(e=>f[e].mods.push(`reembolso`)),_={inicio:{nome:`Início`,mod:``},reembolso:{nome:`Reembolso`,mod:`reembolso`},fin_conf_reembolso:{nome:`Conferência reembolso`,mod:`financeiro`},', ',_={inicio:{nome:`Início`,mod:``},reembolso:{nome:`Reembolso`,mod:`financeiro`},fin_conf_reembolso:{nome:`Conferência reembolso`,mod:`financeiro`},'),
    ('`fin_obras`,`fin_conf_reembolso`,`fin_cartoes`,', '`fin_obras`,`fin_conf_reembolso`,`reembolso`,`fin_cartoes`,'),
    ('innerHTML=g.filter(t=>e.includes(t.id)).map(', 'innerHTML=g.filter(t=>e.includes(t.id)||t.telas.includes(`reembolso`)).map('),
    ('r=e.telas.slice().sort(', 'r=e.telas.filter(t=>t===`reembolso`||f[T.perfil].mods.includes(e.id)).sort('),
    ('f[T.perfil]&&(f[T.perfil].mods||[]).includes(_[e].mod))', 'f[T.perfil]&&(e===`reembolso`||(f[T.perfil].mods||[]).includes(_[e].mod)))'),
    ('fin_conf_cartao:()=>M.card(18),', 'fin_conf_cartao:()=>M.card(18),reembolso:()=>M.card(18),fin_conf_reembolso:()=>M.card(18),'),
    ('R.fin_conf_cartao=()=>zzGcTelaFin(),', 'R.fin_conf_cartao=()=>zzGcTelaFin(),R.reembolso=()=>zzGcTelaReembolso(),R.fin_conf_reembolso=()=>zzGcTelaConfReembolso(),'),
    # tit abre o título; reeTitulo cria o título do reembolso só na cópia de teste (no sistema oficial quem cria é o banco)
    ('colCriar:zzColCriar,', 'colCriar:zzColCriar,tit:Ui,reeTitulo:e=>{let r=O(`TIT`,`TIT`);return w.titulos.unshift(Object.assign({id:r,tipo:`A pagar`,documento:``,proposta:``,compra:``,obs:``,status:`Em aberto`,origem:`reembolso`,criado:s,por:T.nome},e)),j(r,`Título criado pela aprovação do reembolso `+e.reembolso+` de `+e.parte),D(),r},'),
    # título do reembolso: mostra o vínculo e não deixa mudar o valor aprovado
    ('t.compra?`Compra `+(zzTitOc(t)?', 't.reembolso?`Reembolso <button type="button" class="btn btn-light btn-sm" data-gc-ver="`+l(t.reembolso)+`">`+l(t.reembolso)+`</button>`:``,t.compra?`Compra `+(zzTitOc(t)?'),
    ('t.origem===`avanco`?` readonly title="O valor vem do avanço da obra"`', 't.origem===`reembolso`?` readonly title="O valor vem do reembolso aprovado"`:t.origem===`avanco`?` readonly title="O valor vem do avanço da obra"`'),
    # contador de pendências no menu (e no sino da Direção)
    ('t=w.aprovacoes.filter(e=>e.status===`Pendente`).length;document.getElementById(`nav`)', 't=w.aprovacoes.filter(e=>e.status===`Pendente`).length+zzGcConta(`aprovacoes`);document.getElementById(`nav`)'),
    ('let n=e===`aprovacoes`&&t?`<span class="n">`+t+`</span>`:``;', 'let q=e===`aprovacoes`?t:e===`colaboradores`?zzRhConta():zzGcConta(e),n=q?`<span class="n">`+q+`</span>`:``;', ':zzGcConta(e),n=q?'),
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
    for antes, depois, *marca in GANCHOS:
        if (marca or [depois])[0] in s: continue
        if s.count(antes) != 1: sys.exit('Ponto não encontrado no HTML (%d): %s' % (s.count(antes), antes[:90]))
        s = s.replace(antes, depois)
    ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
    for n in ('pdf-lib.min.js', 'gastos-cartao-dados.js', 'gastos-cartao.js', 'gastos-cartao.css'):
        if re.search(r'</(script|style)', ler(n), re.I): sys.exit(n + ' quebraria o HTML.')
    bloco = '\n'.join([INICIO, '<style id="gastos-cartao">', ler('gastos-cartao.css'), '</style>',
        '<script type="text/plain" id="pdf-lib">/* pdf-lib 1.17.1 (MIT): só é carregada quando há comprovante em PDF no relatório */', ler('pdf-lib.min.js'), '</script>',
        '<script id="gastos-cartao-dados">', ler('gastos-cartao-dados.js'), '</script>', '<script id="gastos-cartao-js">', ler('gastos-cartao.js'), '</script>', FIM]) + '\n'
    atual = re.search(re.escape(INICIO) + '.*?' + re.escape(FIM) + '\n', s, flags=re.S)
    if atual: s = s[:atual.start()] + bloco + s[atual.end():]
    else:
        alvo = '<script id="manter-formulario">'
        if s.count(alvo) != 1: sys.exit('Não achei o ponto de inclusão.')
        s = s.replace(alvo, bloco + alvo)
    open(HTML, 'w', encoding='utf-8').write(s)
    print('Gastos no Cartão aplicado em', HTML)
if __name__ == '__main__': main()
