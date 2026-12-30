#!/usr/bin/env python3
"""Atualiza no index.html o bloco da tela Objetos de custo (os ganchos no núcleo já estão lá). Pode rodar de novo a cada mudança nesta pasta.

Uso: python3 objetos-custo/aplicar_no_html.py [arquivo.html]
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(AQUI), 'index.html')
h = open(HTML, encoding='utf-8').read()
if 'zzObjCampo(`tObj`' not in h:
    sys.exit('Os ganchos do título (campo tObj) não estão neste index.html; pegue o index.html da main e rode de novo.')
ler = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read().strip()
bloco = '<style id="objetos-custo">\n%s\n</style>\n<script id="objetos-custo-js">\n%s\n</script>\n' % (ler('objetos-custo.css'), ler('objetos-custo.js'))
h = re.sub(r'<style id="objetos-custo">.*?</style>\n<script id="objetos-custo-js">.*?</script>\n', '', h, flags=re.S)
ALVO = '<script id="manter-formulario">'
if h.count(ALVO) != 1:
    sys.exit('Ponto de entrada não encontrado')
h = h.replace(ALVO, bloco + ALVO)
open(HTML, 'w', encoding='utf-8').write(h)
print('Objetos de custo aplicado em', HTML)
