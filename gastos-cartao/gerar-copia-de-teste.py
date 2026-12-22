#!/usr/bin/env python3
"""Gera uma cópia do sistema desligada do Supabase, com dados fictícios de Gastos no Cartão.
Uso: python3 gastos-cartao/gerar-copia-de-teste.py saida.html
"""
import os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
s = open(os.path.join(os.path.dirname(AQUI), 'index.html'), encoding='utf-8').read()
s, n = re.subn(r'window\.ERP_SUPABASE=\{url:"[^"]*",chave:"[^"]*"\};', 'window.ERP_SUPABASE={};', s)
if n != 1: sys.exit('Não achei a configuração do Supabase.')
alvo = '<script id="gastos-cartao-dados">'
if s.count(alvo) != 1: sys.exit('Rode antes gastos-cartao/aplicar_no_html.py.')
s = s.replace(alvo, '<script>' + open(os.path.join(AQUI, 'exemplo.js'), encoding='utf-8').read() + '</script>\n' + alvo)
open(sys.argv[1], 'w', encoding='utf-8').write(s)
