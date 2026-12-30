/* MAO-DE-OBRA: custo da equipe própria em cada obra, pela Programação semanal (dias alocados x salário e encargos).
   A conta é feita no banco (função custo_mao_obra, migração 20261229000300), porque salário não pode ir para o navegador
   de quem não o vê. Aqui só se lê e se soma ao custo da obra NA TELA:
   obra.custoReal continua sendo só títulos e custos lançados, porque a coleção obras é lida por todos os perfis.
   Sem Supabase (cópia de teste), lê as linhas de sessionStorage erp-mao-obra.
   CARTÃO: os gastos do cartão corporativo já aprovados também entram aqui (função custo_cartao, migração 20261230000200), com o
   objeto de custo. Todos os perfis veem o total por obra, objeto e mês; Financeiro e Direção, cada gasto. Também só na tela. */
(function () {
  var K = 'erp-mao-obra', VE = ['diretoria', 'administrativo', 'rh', 'financeiro'], VALIDADE = 30000, KC = 'erp-custo-cartao', cart = [];
  var linhas = [], assinatura = '[]', dono = null, lidoEm = 0, lendo = false, pronto = false, erro = '';
  function A() { return window.__zzPrgApi; }
  function eu() { var a = A(); return a && a.T(); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function moeda(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(v) { return (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }); }
  function cent(v) { return Math.round((Number(v) || 0) * 100) / 100; }
  function mesTxt(m) { var a = String(m).split('-'); return a[1] + '/' + a[0]; }
  function ve() { var u = eu(); return !!u && VE.indexOf(u.perfil) >= 0; }

  async function buscar(func, chave, ordem) {
    var sb = window.ERP_SUPABASE_CLIENTE;
    if (!sb) { try { return JSON.parse(sessionStorage.getItem(chave) || '[]'); } catch (e) { return []; } }
    for (var out = [], de = 0; ; de += 1000) {
      var c = sb.rpc(func); ordem.forEach(function (o) { c = c.order(o); }); var r = await c.range(de, de + 999);
      if (r.error) throw new Error(r.error.message);
      out = out.concat(r.data); if (r.data.length < 1000) return out;
    }
  }
  async function carregar() {
    var u = eu() && eu().u; if (!u || lendo) return;
    lendo = true; var antes = assinatura + pronto + erro;
    try {
      var rs = await Promise.all([ve() ? buscar('custo_mao_obra', K, ['obra', 'mes', 'col']) : [], buscar('custo_cartao', KC, ['obra', 'mes', 'objeto', 'gasto'])]);
      if (eu() && eu().u === u) { linhas = rs[0]; cart = rs[1]; assinatura = JSON.stringify(rs); pronto = true; erro = ''; }
    }
    catch (e) { erro = 'Não foi possível ler o custo da mão de obra e do cartão.'; }
    lendo = false; lidoEm = Date.now();
    if (eu() && eu().u === u && antes !== assinatura + pronto + erro) repintar();
  }
  function limpar(u) { dono = u; linhas = []; cart = []; assinatura = '[]'; pronto = false; erro = ''; lidoEm = 0; }
  function garantir() {
    var u = eu() && eu().u; if (u !== dono) limpar(u);
    if (u && Date.now() - lidoEm > VALIDADE) carregar();
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#logoutBtn')) limpar(null); }, true);
  /* Chegou número novo: atualiza a obra aberta sem fechar a aba, ou a tela de trás */
  function repintar() {
    var c = document.getElementById('moCusto');
    if (c) {
      var o = (window.__ERP.w.obras || []).find(function (x) { return x.id === c.dataset.obra; }); if (!o) return;
      c.innerHTML = custoTxt(o, Number(c.dataset.n) || 0);
      var m = document.getElementById('moMargem'), s = document.getElementById('moSec');
      if (m) m.innerHTML = margemTxt(o); if (s) s.innerHTML = secao(o);
      var oc = document.getElementById('ocBloco'); if (oc) oc.innerHTML = window.zzObjObra(o, A().obraCustos(o.id));
    } else if (['painel', 'obras', 'com_obras', 'fin_obras', 'objetos_custo'].indexOf(A().tela()) >= 0 && !document.querySelector('#modalRoot .modal,.zz-obra-pop')) A().F();
  }

  function da(id) { return linhas.filter(function (l) { return l.obra === id; }); }
  function totais(id) { return da(id).filter(function (l) { return !l.col; }); }
  function mao(id) { garantir(); return ve() ? cent(totais(id).reduce(function (t, l) { return t + (Number(l.valor) || 0); }, 0)) : 0; }
  window.zzMoValor = mao;
  window.zzMoLinhas = function () { garantir(); return ve() ? linhas.filter(function (l) { return !l.col; }) : []; };
  window.zzCcMudou = function () { lidoEm = 0; }; /* chamada pela conferência: a próxima tela lê de novo */
  /* Gastos do cartão aprovados: {gasto, obra, objeto, mes, descricao, valor, qtd} */
  window.zzCcLinhas = function () { garantir(); return cart; };
  function cartao(id) { return window.zzCcLinhas().filter(function (g) { return g.obra === id; }); }
  function noCartao(id) { return cent(cartao(id).reduce(function (t, g) { return t + (Number(g.valor) || 0); }, 0)); }
  /* Custo realizado da obra: títulos e custos lançados + gastos no cartão + mão de obra própria */
  window.zzMoCusto = function (o) { return cent((Number(o.custoReal) || 0) + noCartao(o.id) + mao(o.id)); };
  /* Para o gráfico da obra: um lançamento por mês */
  window.zzMoItens = function (id) { garantir(); return (ve() ? totais(id) : []).concat(cartao(id)).map(function (l) { return { data: l.mes + '-01', valor: Number(l.valor) || 0 }; }); };

  function custoTxt(o, n) {
    var m = mao(o.id), c = noCartao(o.id), t = window.zzMoCusto(o), x = [];
    if (n) x.push(n + (n > 1 ? ' lançamentos' : ' lançamento'));
    if (c) x.push(moeda(c) + ' no cartão');
    if (m) x.push(moeda(m) + ' de mão de obra');
    if (!ve()) x.push('sem a mão de obra própria');
    if (erro) x.push(ve() ? 'mão de obra e cartão indisponíveis' : 'cartão indisponível');
    return (t ? moeda(t) : '—') + (x.length ? ' <span class="xs muted">(' + x.join(' + ').replace(' + sem', ', sem').replace(' + mão de obra e', ', mão de obra e').replace(' + cartão ind', ', cartão ind') + ')</span>' : '');
  }
  function margemTxt(o) {
    var c = window.zzMoCusto(o), n = c && o.receita > 0 ? (1 - c / o.receita) * 100 : null;
    return '<span style="color:' + (n == null ? 'var(--muted2)' : n < 20 ? 'var(--danger)' : 'var(--green)') + '">' + (n == null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%') + '</span>';
  }
  window.zzMoInd = function (o, n) {
    return '<div><label>Custo realizado</label><div class="val" id="moCusto" data-obra="' + esc(o.id) + '" data-n="' + n + '">' + custoTxt(o, n) + '</div></div><div><label>Margem de lucro</label><div class="val" id="moMargem">' + margemTxt(o) + '</div></div>';
  };

  function secao(o) {
    garantir(); if (!ve()) return '';
    var h = '<h4>Mão de obra própria</h4>', ls = da(o.id), ts = totais(o.id).sort(function (a, b) { return a.mes < b.mes ? 1 : -1; });
    if (!pronto) return h + '<div class="empty" style="padding:16px">' + (erro ? esc(erro) + ' Feche e abra a obra para tentar de novo.' : 'Carregando…') + '</div>';
    if (!ts.length) return h + '<div class="empty" style="padding:16px">Nenhum dia programado até hoje. O custo vem da Programação semanal.</div>';
    var nomes = {}; (window.__ERP.w.colaboradores || []).forEach(function (c) { nomes[c.id] = c.nome; });
    var pes = ls.filter(function (l) { return l.col; }), porPessoa = pes.some(function (l) { return l.valor != null; });
    var sem = pes.filter(function (l) { return l.sem_salario; }).map(function (l) { return nomes[l.col] || l.col; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    return h + (sem.length ? '<div class="note w" style="margin-bottom:8px">Sem salário informado, por isso com custo zero: ' + esc(sem.join(', ')) + '.</div>' : '') +
      '<div class="tw"><table class="t mo-t" style="min-width:0"><thead><tr><th>Mês e colaborador</th><th class="mo-n">Dias</th><th class="mo-n">Custo</th></tr></thead><tbody>' + ts.map(function (t) {
        return '<tr class="mo-mes"><td>' + mesTxt(t.mes) + '</td><td class="mo-n">' + num(t.dias) + '</td><td class="mo-n">' + moeda(t.valor) + '</td></tr>' +
          pes.filter(function (l) { return l.mes === t.mes; }).sort(function (a, b) { return String(nomes[a.col] || a.col).localeCompare(String(nomes[b.col] || b.col), 'pt-BR'); }).map(function (l) {
            return '<tr><td>' + esc(nomes[l.col] || l.col) + '</td><td class="mo-n">' + num(l.dias) + '</td><td class="mo-n">' + (l.valor == null ? '' : l.sem_salario && !Number(l.valor) ? '—' : moeda(l.valor)) + '</td></tr>';
          }).join('');
      }).join('') + '<tr class="mo-tot"><td>Total</td><td class="mo-n">' + num(ts.reduce(function (s, t) { return s + Number(t.dias); }, 0)) + '</td><td class="mo-n">' + moeda(mao(o.id)) + '</td></tr></tbody></table></div>' +
      '<div class="mo-s">Dias da Programação semanal até hoje × custo do dia (salário, encargos e ticket alimentação, dividido pelos dias úteis do mês). Cada pessoa conta no máximo 5 dias por semana, e o dia em duas obras é dividido.' + (porPessoa ? '' : ' O valor por pessoa aparece só para quem vê salário.') + '</div>';
  }
  window.zzMoSec = function (o) { garantir(); return ve() ? '<div class="sec" id="moSec">' + secao(o) + '</div>' : ''; };
})();
