/* OBJETOS-CUSTO: para onde vai cada gasto. Tela do Financeiro com cadastro e análise.
   Dados: w.objetosCusto {id:'OBJ-001', nome, tipo:'Geral'|'Veículo', descricao, fim:{data, por} se finalizado}
          titulo.objeto = 'OBJ-001' ou 'VEI-010' (só quando o título não tem obra)
   Obras e veículos da frota já são objetos: a tela lê os cadastros deles e não faz cópia.
   A soma usa a mesma regra do custo da obra (zzTitCusto): título a pagar, não cancelado, a partir do mês da competência ou já pago. */
(function () {
  var F = { de: '', ate: '', tipo: '', busca: '' }, SEM = '-';
  function A() { return window.__zzPrgApi; }
  function db() { return window.__ERP.w; }
  function el(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function moeda(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, t) { return t ? (100 * v / t).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—'; }
  function soma(l) { return Math.round(l.reduce(function (s, x) { return s + x.valor; }, 0) * 100) / 100; }
  function qtd(l) { var v = {}; l.forEach(function (x) { v[x.id] = 1; }); return Object.keys(v).length; }
  function p2(n) { return String(n).padStart(2, '0'); }
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function mesMenos(n) { var d = new Date(); d = new Date(d.getFullYear(), d.getMonth() - n, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); }
  function mes(m) { return m ? m.slice(5, 7) + '/' + m.slice(0, 4) : 'Sem mês'; }
  function pode() { return A().tem('financeiro'); }
  function lista() { return db().objetosCusto || (db().objetosCusto = []); }
  function manual(id) { return lista().find(function (o) { return o.id === id; }); }

  /* ---------- objetos ---------- */
  function deObra(o) { return { id: o.id, nome: o.id + ' · ' + (o.cliente || ''), sub: o.escopo || '', tipo: 'Obra', fim: /Encerrada|Cancelada/.test(o.status || '') }; }
  function deVei(v) { return { id: v.id, nome: v.nome + (v.placa ? ' · ' + v.placa : ''), sub: 'Veículo da frota', tipo: 'Veículo', fim: !!v.baixa }; }
  function deMan(o) { return { id: o.id, nome: o.nome, sub: o.descricao || '', tipo: o.tipo || 'Geral', fim: !!o.fim, manual: true }; }
  function gerais() {
    return lista().map(deMan).concat((db().veiculos || []).map(deVei)).sort(function (a, b) { return (a.tipo === b.tipo ? 0 : a.tipo === 'Geral' ? -1 : 1) || a.nome.localeCompare(b.nome, 'pt-BR'); });
  }
  function achar(id) {
    if (!id || id === SEM) return { id: SEM, nome: 'Sem objeto de custo', sub: 'Títulos a pagar sem obra e sem objeto', tipo: '' };
    var o = (db().obras || []).find(function (x) { return x.id === id; });
    return o ? deObra(o) : gerais().find(function (x) { return x.id === id; }) || { id: id, nome: id, sub: 'Cadastro não encontrado', tipo: '' };
  }

  /* ---------- usados pelo formulário e pela lista de títulos ---------- */
  window.zzObjNome = function (id) { return id ? achar(id).nome : ''; };
  window.zzObjLer = function (v) { var geral = /^(OBJ|VEI)-/.test(v || ''); return { obra: geral ? '' : v || '', objeto: geral ? v : '' }; };
  window.zzObjOpcoes = function (atual) {
    return gerais().filter(function (o) { return !o.fim || o.id === atual; }).map(function (o) {
      return '<option value="' + esc(o.id) + '"' + (o.id === atual ? ' selected' : '') + '>' + (o.tipo === 'Veículo' ? 'Veículo · ' : '') + esc(o.nome) + '</option>';
    }).join('');
  };

  /* ---------- lançamentos ---------- */
  function lancs() {
    var out = [];
    (db().titulos || []).filter(A().titCusto).forEach(function (t) {
      A().titObras(t).forEach(function (p) {
        out.push({ id: t.id, t: t, obj: p.obra || t.objeto || SEM, valor: Number(p.valor) || 0, mes: String(t.competencia || t.vencimento || '').slice(0, 7), cat: t.categoria || 'Sem categoria' });
      });
    });
    return out.filter(function (x) { return (!F.de || x.mes >= F.de) && (!F.ate || x.mes <= F.ate); });
  }
  function periodo() { return F.de && F.ate ? 'de ' + mes(F.de) + ' a ' + mes(F.ate) : F.de ? 'desde ' + mes(F.de) : F.ate ? 'até ' + mes(F.ate) : 'em todo o período'; }
  function padrao() { F = { de: mesMenos(11), ate: mesMenos(0), tipo: '', busca: '' }; }

  /* ---------- tela ---------- */
  window.zzObjTela = function () {
    if (!F.pronto) { padrao(); F.pronto = true; }
    var a = A(), ls = lancs(), por = {};
    ls.forEach(function (x) { (por[x.obj] = por[x.obj] || []).push(x); });
    var q = sem(F.busca).split(/\s+/).filter(Boolean);
    var linhas = gerais().concat((db().obras || []).map(deObra));
    Object.keys(por).forEach(function (id) { if (!linhas.some(function (o) { return o.id === id; })) linhas.push(achar(id)); });
    linhas = linhas.map(function (o) { var l = por[o.id] || []; return Object.assign({ n: qtd(l), v: soma(l) }, o); }).filter(function (o) {
      if (F.tipo && o.tipo !== F.tipo) return false;
      if (!o.n && (o.fim || o.tipo === 'Obra' && F.tipo !== 'Obra' && !q.length) && !(o.fim && o.manual)) return false;
      var t = sem([o.id, o.nome, o.sub, o.tipo].join(' ')); return q.every(function (x) { return t.indexOf(x) >= 0; });
    }).sort(function (x, y) { return y.v - x.v || (x.fim ? 1 : 0) - (y.fim ? 1 : 0) || x.nome.localeCompare(y.nome, 'pt-BR'); });
    var total = soma(ls), obras = soma(ls.filter(function (x) { return achar(x.obj).tipo === 'Obra'; })), semObj = por[SEM] || [], vis = soma(linhas.map(function (o) { return { valor: o.v }; }));
    var op = function (v, t) { return '<option value="' + v + '"' + (F.tipo === v ? ' selected' : '') + '>' + t + '</option>'; };
    return a.L('Objetos de custo', 'Para onde vai cada gasto: obras, veículos e estrutura', pode() ? '<button class="btn btn-primary" data-oc-novo="1">+ Novo objeto de custo</button>' : '') +
      '<div class="kpis">' + a.I('Custo no período', moeda(total), periodo()) + a.I('Em obras', moeda(obras), pct(obras, total) + ' do custo') + a.I('Fora das obras', moeda(total - obras - soma(semObj)), 'veículos e estrutura') +
      a.I('Sem objeto', moeda(soma(semObj)), semObj.length ? qtd(semObj) + (qtd(semObj) === 1 ? ' título a classificar' : ' títulos a classificar') : 'tudo classificado') + '</div>' +
      '<div class="card" style="margin-bottom:12px"><div class="fbar oc-filtros"><div class="field"><label for="ocDe">Competência de</label><input type="month" id="ocDe" value="' + esc(F.de) + '"></div>' +
      '<div class="field"><label for="ocAte">Competência até</label><input type="month" id="ocAte" value="' + esc(F.ate) + '"></div>' +
      '<div class="field"><label for="ocTipo">Tipo</label><select id="ocTipo">' + op('', 'Todos') + op('Geral', 'Geral') + op('Obra', 'Obra') + op('Veículo', 'Veículo') + '</select></div>' +
      '<div class="field oc-busca"><label for="ocBusca">Busca</label><input id="ocBusca" value="' + esc(F.busca) + '" placeholder="nome, obra, cliente ou placa" autocomplete="off"></div></div></div>' +
      '<div class="card">' + (linhas.length ? '<div class="tw"><table class="t oc-t"><thead><tr><th>Objeto de custo</th><th>Tipo</th><th class="oc-n">Títulos</th><th class="oc-n">Valor</th><th class="oc-n">% do custo</th></tr></thead><tbody>' +
        linhas.map(function (o) {
          return '<tr data-oc-ver="' + esc(o.id) + '" tabindex="0"' + (o.id === SEM ? ' class="oc-sem"' : '') + '><td class="main" data-l="Objeto"><b>' + esc(o.nome) + '</b>' + (o.fim ? ' <span class="prg-selo">Finalizado</span>' : '') + (o.sub ? '<div class="oc-sub">' + esc(o.sub) + '</div>' : '') + '</td><td data-l="Tipo">' + esc(o.tipo || '—') +
            '</td><td class="oc-n" data-l="Títulos">' + o.n + '</td><td class="oc-n" data-l="Valor">' + moeda(o.v) + '</td><td class="oc-n" data-l="% do custo">' + pct(o.v, total) + '</td></tr>';
        }).join('') + '<tr class="oc-tot"><td data-l="Total">Total da lista</td><td></td><td></td><td class="oc-n" data-l="Valor">' + moeda(vis) + '</td><td class="oc-n" data-l="% do custo">' + pct(vis, total) + '</td></tr></tbody></table></div>'
        : '<div class="empty"><b>Nenhum objeto de custo</b>Nada encontrado com estes filtros.</div>') +
      '<div class="oc-sub" style="padding:10px 12px">Soma os títulos a pagar pela competência. Obras sem gasto no período aparecem ao escolher o tipo Obra.</div></div>';
  };

  /* ---------- análise de um objeto ---------- */
  function grupo(titulo, ls, chave, rot, ordem) {
    var g = {}, t = soma(ls); ls.forEach(function (x) { (g[x[chave]] = g[x[chave]] || []).push(x); });
    return '<div class="sec"><h4>' + titulo + '</h4><div class="tw"><table class="t oc-t"><tbody>' + Object.keys(g).sort(ordem || function (a, b) { return soma(g[b]) - soma(g[a]); }).map(function (k) {
      return '<tr><td data-l="' + titulo + '">' + esc(rot ? rot(k) : k) + '</td><td class="oc-n" data-l="Valor">' + moeda(soma(g[k])) + '</td><td class="oc-n" data-l="%">' + pct(soma(g[k]), t) + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
  }
  function abrir(id) {
    var o = achar(id), ls = lancs().filter(function (x) { return x.obj === o.id; }).sort(function (a, b) { return a.mes < b.mes ? 1 : a.mes > b.mes ? -1 : b.valor - a.valor; }), m = manual(id);
    A().V({
      title: o.nome, kick: 'Objeto de custo' + (o.tipo ? ' · ' + o.tipo : ''), sub: moeda(soma(ls)) + ' em ' + qtd(ls) + (qtd(ls) === 1 ? ' título' : ' títulos') + ', ' + periodo(), wide: 'xw',
      body: (o.sub ? '<p class="oc-sub" style="margin:0 0 12px">' + esc(o.sub) + '</p>' : '') + (m && m.fim ? '<div class="note i">Finalizado em ' + esc(m.fim.data.split('-').reverse().join('/')) + ' por ' + esc(m.fim.por) + '. Não aparece para novos títulos.</div>' : '') +
        (ls.length ? '<div class="oc-duas">' + grupo('Por categoria', ls, 'cat') + grupo('Por mês', ls, 'mes', mes, function (a, b) { return a < b ? 1 : -1; }) + '</div>' +
          '<div class="sec"><h4>Títulos</h4><div class="tw"><table class="t oc-t"><thead><tr><th>Título</th><th>Descrição</th><th>Fornecedor</th><th>Competência</th><th class="oc-n">Valor</th></tr></thead><tbody>' + ls.map(function (x) {
            return '<tr data-oc-tit="' + esc(x.id) + '" tabindex="0"><td class="main" data-l="Título">' + esc(x.id) + '</td><td data-l="Descrição">' + esc(x.t.descricao) + '<div class="oc-sub">' + esc(x.cat) + '</div></td><td data-l="Fornecedor">' + esc(x.t.parte) + '</td><td data-l="Competência">' + mes(x.mes) + '</td><td class="oc-n" data-l="Valor">' + moeda(x.valor) + '</td></tr>';
          }).join('') + '</tbody></table></div></div>' : '<div class="empty"><b>Nenhum gasto no período</b>Escolha este objeto no campo Objeto de custo / Obra do título.</div>') +
        (m ? '<div class="sec"><h4>Histórico</h4>' + A().Me(id) + '</div>' : ''),
      foot: '<button class="btn btn-light" data-close="1">Fechar</button>' + (o.tipo === 'Obra' ? '<button class="btn btn-light" data-oc-obra="' + esc(id) + '">Abrir obra</button>' : '') +
        (m && pode() ? '<button class="btn btn-light" data-oc-fim="' + esc(id) + '">' + (m.fim ? 'Reativar' : 'Finalizar') + '</button><button class="btn btn-primary" data-oc-ed="' + esc(id) + '">Editar</button>' : '')
    });
  }

  /* ---------- cadastro ---------- */
  function editar(id) {
    if (!pode()) return A().N('O cadastro é do Financeiro ou da Direção.');
    var o = id ? manual(id) : null, d = o || { nome: '', tipo: 'Geral', descricao: '' }; if (id && !o) return;
    A().V({
      title: o ? 'Editar objeto de custo' : 'Novo objeto de custo', kick: o ? 'Objeto de custo · ' + o.id : 'Financeiro · objetos de custo', sub: 'Aparece no campo Objeto de custo / Obra do título',
      body: '<form id="ocForm" onsubmit="return false"><div class="fg"><div class="field"><label for="ocNome">Nome <span class="req">*</span></label><input id="ocNome" maxlength="80" value="' + esc(d.nome) + '" placeholder="Ex.: Amarok" autocomplete="off"></div>' +
        '<div class="field"><label for="ocTp">Tipo <span class="req">*</span></label><select id="ocTp">' + ['Geral', 'Veículo'].map(function (t) { return '<option' + (d.tipo === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
        '<div class="field full"><label for="ocDesc">O que entra aqui</label><textarea id="ocDesc" rows="2">' + esc(d.descricao) + '</textarea></div></div></form>' +
        '<div class="note i" style="margin-top:8px">Obras e veículos da frota já aparecem sozinhos. Um objeto do tipo Veículo não entra no cadastro da frota.</div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="ocSalvar">' + (o ? 'Salvar alterações' : 'Criar objeto de custo') + '</button>',
      after: function () {
        el('ocSalvar').onclick = function () {
          var n = { nome: el('ocNome').value.trim().replace(/\s+/g, ' '), tipo: el('ocTp').value, descricao: el('ocDesc').value.trim() };
          if (!n.nome) return A().N('Informe o nome do objeto de custo.');
          var igual = gerais().find(function (x) { return x.id !== id && (sem(x.nome) === sem(n.nome) || sem(x.nome.split(' · ')[0]) === sem(n.nome) && !x.manual); });
          if (igual) return A().N('Já existe <b>' + esc(igual.nome) + '</b>' + (igual.fim ? ', finalizado.' + (igual.manual ? ' Abra e use Reativar.' : '') : '.'));
          var alvo = id ? manual(id) : null;
          if (id && !alvo) return A().N('Este objeto não existe mais.');
          if (alvo) Object.assign(alvo, n);
          else {
            var w = db(), k = lista().reduce(function (m, x) { return Math.max(m, +String(x.id).replace(/\D/g, '') || 0); }, Number(w.seq.OBJ) || 0) + 1;
            w.seq.OBJ = k; alvo = Object.assign({ id: 'OBJ-' + String(k).padStart(3, '0') }, n); lista().push(alvo);
          }
          A().j(alvo.id, (id ? 'Objeto de custo alterado: ' : 'Objeto de custo criado: ') + alvo.nome + ' (' + alvo.tipo + ')');
          A().D(); A().H(true); A().F(); A().N('<b>' + esc(alvo.nome) + '</b> salvo.');
        };
      }
    });
  }
  function finalizar(id) {
    var o = manual(id); if (!o || !pode()) return;
    if (o.fim) delete o.fim; else o.fim = { data: hoje(), por: A().T().nome };
    A().j(id, o.fim ? 'Objeto de custo finalizado' : 'Objeto de custo reativado');
    A().D(); A().F(); abrir(id); A().N('<b>' + esc(o.nome) + '</b> ' + (o.fim ? 'finalizado. Os títulos já lançados continuam nele.' : 'reativado.'));
  }

  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, x;
    if (q('[data-oc-novo]')) editar('');
    else if ((x = q('[data-oc-ed]'))) editar(x.dataset.ocEd);
    else if ((x = q('[data-oc-fim]'))) finalizar(x.dataset.ocFim);
    else if ((x = q('[data-oc-ver]'))) abrir(x.dataset.ocVer);
    else if ((x = q('[data-oc-tit]'))) A().tit(x.dataset.ocTit);
    else if ((x = q('[data-oc-obra]'))) A().ac(x.dataset.ocObra);
  });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Enter' || !e.target.matches) return; if (e.target.matches('[data-oc-ver]')) abrir(e.target.dataset.ocVer); else if (e.target.matches('[data-oc-tit]')) A().tit(e.target.dataset.ocTit); });
  document.addEventListener('change', function (e) {
    var k = { ocDe: 'de', ocAte: 'ate', ocTipo: 'tipo' }[e.target.id]; if (!k) return;
    F[k] = e.target.value; A().F();
  });
  var espera;
  document.addEventListener('input', function (e) {
    if (e.target.id !== 'ocBusca') return;
    F.busca = e.target.value; clearTimeout(espera);
    espera = setTimeout(function () { if (!el('ocBusca')) return; A().F(); var c = el('ocBusca'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, 250);
  });
})();
