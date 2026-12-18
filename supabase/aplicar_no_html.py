#!/usr/bin/env python3
"""Liga o index.html ao Supabase.

Uso:  npm run aplicar-supabase      (ou: python3 supabase/aplicar_no_html.py [arquivo.html])

O que faz (pode rodar quantas vezes quiser; refaz o bloco sem duplicar):
1. Lê NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY do .env
   (ou das variáveis de ambiente).
2. Coloca dois "ganchos" pequenos no código do ERP:
   - uma ponte (window.__ERP) para a camada do Supabase acessar os dados e as telas;
   - um aviso dentro da função de salvar (D) para enviar as alterações ao banco.
3. Embute no fim do HTML a biblioteca @supabase/supabase-js (versão para navegador),
   a configuração e o arquivo supabase/erp-supabase.js.

Também serve para aplicar a integração numa versão nova do HTML (por exemplo,
depois de um ajuste de layout): basta rodar de novo sobre o arquivo novo.
"""
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, 'index.html')
LIB = os.path.join(RAIZ, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js')
CAMADA = os.path.join(RAIZ, 'supabase', 'erp-supabase.js')

INICIO = '<!-- ERP-SUPABASE:INICIO -->'
FIM = '<!-- ERP-SUPABASE:FIM -->'

# Ganchos no código do ERP (texto exato, antes -> depois)
PONTE_ANTES = 'let w=null,T=null,we=`painel`,E=`comercial`;'
PONTE = (
    '/*ERP-SUPABASE:PONTE*/window.__ERP={get w(){return w},'
    'carregar:e=>{w=Ee(e),typeof Nc==`function`&&Nc(),h(),Fi(),ht()},'
    'posSync:()=>{h(),ht(),D()},'
    'salvar:()=>D(),salvarLocal:()=>D(),render:()=>Je(we),'
    'log:(e,t)=>j(e,t),atividade:(e,t)=>A(e,t),N:e=>N(e),fecharModal:()=>H(),'
    'entrar:(e,t)=>{let r=m.find(t=>t.u===e)||t;T=r,document.getElementById(`login`).classList.add(`hidden`),'
    'document.getElementById(`app`).classList.remove(`hidden`),Je(typeof zzTelaInicial==`function`?zzTelaInicial(r):r.perfil===`diretoria`?`painel`:dc(r.perfil))}};'
    '/*ERP-SUPABASE:FIM-PONTE*/'
)
SALVAR_ANTES = 'function D(){Oe();'
SALVAR_DEPOIS = 'function D(){Oe();/*ERP-SUPABASE*/window.ERP_NUVEM&&window.ERP_NUVEM.salvou();'

# Clientes de exemplo: o ERP recoloca os clientes-semente a cada carga. Depois que a Direção
# mandou apagar os dados de exemplo (config dadosExemploRemovidos = true), isso para.
EXEMPLO_ANTES = 'JSON.parse(JSON.stringify(b)).forEach(n=>{let r=t[n.id];'
EXEMPLO_DEPOIS = '/*ERP-SUPABASE*/(e.dadosExemploRemovidos?[]:JSON.parse(JSON.stringify(b))).forEach(n=>{let r=t[n.id];'

# Anexos (IndexedDB do navegador): também gravam/leem/apagam no Storage do Supabase
ANEXOS = [
    ('function yc(e){',
     'function yc(e){/*ERP-SUPABASE*/return ycLocal(e).then(t=>(window.ERP_NUVEM&&window.ERP_NUVEM.anexoSalvo(e),t))}function ycLocal(e){'),
    ('function bc(e){',
     'function bc(e){/*ERP-SUPABASE*/return window.ERP_NUVEM&&window.ERP_NUVEM.ativo()?window.ERP_NUVEM.lerAnexo(e,bcLocal,ycLocal):bcLocal(e)}function bcLocal(e){'),
    ('function xc(e){',
     'function xc(e){/*ERP-SUPABASE*/window.ERP_NUVEM&&window.ERP_NUVEM.anexoRemovido(e);'),
]


def ler_env():
    vals = {}
    caminho = os.path.join(RAIZ, '.env')
    if os.path.exists(caminho):
        for linha in open(caminho, encoding='utf-8'):
            linha = linha.strip()
            if linha and not linha.startswith('#') and '=' in linha:
                k, v = linha.split('=', 1)
                vals[k.strip()] = v.strip().strip('"').strip("'")
    for k in ('NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'):
        if os.environ.get(k):
            vals[k] = os.environ[k]
    return vals.get('NEXT_PUBLIC_SUPABASE_URL', ''), vals.get('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '')


def main():
    url, chave = ler_env()
    if not url or not chave:
        sys.exit('Faltam NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY no .env')
    if chave.startswith('sb_secret') or 'service_role' in chave:
        sys.exit('Use a chave PUBLICÁVEL (sb_publishable_...), nunca a secreta.')
    if not os.path.exists(LIB):
        sys.exit('Rode "npm install" antes (falta @supabase/supabase-js).')

    s = open(HTML, encoding='utf-8').read()

    # 1) ganchos (idempotente)
    if '/*ERP-SUPABASE:PONTE*/' not in s:
        if s.count(PONTE_ANTES) != 1:
            sys.exit('Não achei o ponto da ponte no HTML (a estrutura do ERP mudou?).')
        s = s.replace(PONTE_ANTES, PONTE_ANTES + PONTE)
    else:
        s = re.sub(r'/\*ERP-SUPABASE:PONTE\*/.*?/\*ERP-SUPABASE:FIM-PONTE\*/', lambda _: PONTE, s, count=1, flags=re.S)
    if SALVAR_DEPOIS not in s:
        if s.count(SALVAR_ANTES) != 1:
            sys.exit('Não achei a função de salvar no HTML (a estrutura do ERP mudou?).')
        s = s.replace(SALVAR_ANTES, SALVAR_DEPOIS)

    if EXEMPLO_DEPOIS not in s:
        if s.count(EXEMPLO_ANTES) != 1:
            sys.exit('Não achei a carga dos clientes de exemplo no HTML (a estrutura do ERP mudou?).')
        s = s.replace(EXEMPLO_ANTES, EXEMPLO_DEPOIS)

    for antes, depois in ANEXOS:
        if depois in s:
            continue
        if s.count(antes) != 1:
            sys.exit('Não achei a função de anexos "' + antes + '" no HTML (a estrutura do ERP mudou?).')
        s = s.replace(antes, depois)

    # 2) bloco no fim do HTML
    lib = open(LIB, encoding='utf-8').read()
    camada = open(CAMADA, encoding='utf-8').read()
    for nome, txt in (('supabase-js', lib), ('erp-supabase.js', camada)):
        if '</script' in txt.lower():
            sys.exit('O arquivo ' + nome + ' contém "</script" e quebraria o HTML.')
    cfg = 'window.ERP_SUPABASE={url:%s,chave:%s};' % (repr_js(url), repr_js(chave))
    bloco = (INICIO + '\n'
             '<script>/* @supabase/supabase-js (biblioteca oficial, versão para navegador) */\n' + lib + '\n</script>\n'
             '<script>/* Configuração pública do Supabase (gerada a partir do .env) */\n' + cfg + '\n</script>\n'
             '<script>\n' + camada + '\n</script>\n' + FIM)
    s = re.sub(re.escape(INICIO) + r'.*?' + re.escape(FIM), '', s, flags=re.S)
    pos = s.lower().rfind('</body>')
    if pos < 0:
        sys.exit('HTML sem </body>.')
    s = s[:pos] + bloco + '\n' + s[pos:]

    open(HTML, 'w', encoding='utf-8').write(s)
    print('Supabase aplicado em', HTML)


def repr_js(v):
    import json
    return json.dumps(v)


if __name__ == '__main__':
    main()
