/* OBJETOS-CUSTO: a natureza de cada gasto (material, combustível, salário...). A obra é outro vínculo, à parte.
   Regra do usuário (30/12/2026): todo título a pagar e todo gasto do cartão tem um objeto de custo; a obra reúne vários
   objetos; cada veículo é um objeto; a tela mostra só objetos, sem linhas de obra.
   Dados: w.objetosCusto {id:'OBJ-204', codigo:204, grupo:'nome do grupo', nome, descricao, naoLancar, tipo:'Veículo' se for veículo fora da frota,
                          categorias:['Combustível'] categorias do cartão e do reembolso que já sugerem este objeto (quem confere confirma ou troca),
                          semCusto:true se não soma no custo geral (fatura do cartão e mão de obra própria),
                          maoObra:true no objeto que recebe os dias da Programação semanal na obra, fim:{data, por} se finalizado}
          w.veiculos[].codCusto  código do veículo da frota (401, 402...); o id do objeto é o próprio VEI-
          titulo.objeto, gastos_cartao.objeto = 'OBJ-204' ou 'VEI-010'
   O grupo sai do código: 204 é do grupo 200.
   A soma usa zzTitCusto (título a pagar, não cancelado, a partir do mês da competência ou já pago) mais os gastos do cartão
   já aprovados pelo Financeiro (zzCcLinhas, em mao-de-obra/). A fatura não soma, para a compra não contar duas vezes. */
(function () {
  var F = {}, SEM = '-';
  function A() { return window.__zzPrgApi; }
  function db() { return window.__ERP.w; }
  function el(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function moeda(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, t) { return t ? (100 * v / t).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—'; }
  function cent(v) { return Math.round(v * 100) / 100; }
  function soma(l) { return cent(l.reduce(function (s, x) { return s + x.valor; }, 0)); }
  function qtd(l) { var v = {}; l.forEach(function (x) { v[x.id] = 1; }); return Object.keys(v).length; }
  function lanc(n) { return n + (n === 1 ? ' lançamento' : ' lançamentos'); }
  function p2(n) { return String(n).padStart(2, '0'); }
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function mesMenos(n) { var d = new Date(); d = new Date(d.getFullYear(), d.getMonth() - n, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); }
  function mes(m) { return m ? m.slice(5, 7) + '/' + m.slice(0, 4) : 'Sem mês'; }
  function pode() { return A().tem('financeiro'); }
  function lista() { return db().objetosCusto || (db().objetosCusto = []); }
  function manual(id) { return lista().find(function (o) { return o.id === id; }); }

  /* ---------- objetos ---------- */
  /* nome do grupo vem do próprio cadastro: {200:'...', 400:'...'} */
  function GRUPOS() { var g = { 400: 'Manutenção de veículos' }; lista().forEach(function (o) { if (o.codigo && o.grupo) g[Math.floor(o.codigo / 100) * 100] = o.grupo; }); return g; }
  function rotulo(cod, nome) { return (cod ? cod + ' · ' : '') + nome; }
  function deVei(v) { return { id: v.id, cod: v.codCusto || 0, nome: rotulo(v.codCusto, v.nome + (v.placa ? ' · ' + v.placa : '')), curto: v.nome, sub: 'Peças, pneus, óleo, lavagem e oficina deste veículo', nao: 'Combustível, pedágio, rastreador, seguro e IPVA têm objeto próprio', grupo: 400, vei: true, fim: !!v.baixa }; }
  function deMan(o) { return { id: o.id, cod: o.codigo || 0, nome: rotulo(o.codigo, o.nome), curto: o.nome, sub: o.descricao || '', nao: o.naoLancar || '', grupo: o.codigo ? Math.floor(o.codigo / 100) * 100 : 0, vei: o.tipo === 'Veículo', fim: !!o.fim, manual: true, neutro: !!o.semCusto, mo: !!o.maoObra }; }
  function todos() {
    return lista().map(deMan).concat((db().veiculos || []).map(deVei)).sort(function (a, b) { return (a.cod || 1e9) - (b.cod || 1e9) || a.nome.localeCompare(b.nome, 'pt-BR'); });
  }
  function achar(id) {
    if (!id || id === SEM) return { id: SEM, nome: 'Sem objeto de custo', sub: 'Lançamentos a classificar', nao: '', grupo: 0 };
    var o = manual(id), v = !o && (db().veiculos || []).find(function (x) { return x.id === id; });
    return o ? deMan(o) : v ? deVei(v) : { id: id, nome: id, sub: 'Cadastro não encontrado', nao: '', grupo: 0 };
  }
  function livre(g) { var u = {}; todos().forEach(function (o) { u[o.cod] = 1; }); for (var c = g + 1; c < g + 100; c++) if (!u[c]) return c; return 0; }

  /* ---------- usados pelos títulos, pelo cartão, pelo reembolso e pelos veículos ---------- */
  window.zzObjNome = function (id) { return id ? achar(id).nome : ''; };
  window.zzObjNeutro = function (id) { var o = id && manual(id); return !!(o && o.semCusto); };
  window.zzObjCodVei = function () { return livre(400); };
  window.zzObjSugere = function (cat) { var o = cat && lista().find(function (x) { return !x.fim && (x.categorias || []).indexOf(cat) >= 0; }); return o ? o.id : ''; };
  window.zzObjOpcoes = function (atual) {
    return todos().filter(function (o) { return !o.fim && !o.mo || o.id === atual; }).map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === atual ? ' selected' : '') + '>' + esc(o.nome) + '</option>'; }).join('');
  };
  /* pergunta o objeto antes de criar um custo (ex.: emitir OC) */
  window.zzObjPedir = function (o, feito) {
    A().ur({ title: 'Objeto de custo', kick: o.kick, wide: ' ',
      body: '<p style="margin:0 0 12px">' + o.texto + '</p><div class="fg"><div class="field full"><label for="ocPedBtn">Objeto de custo <span class="req">*</span></label>' + window.zzObjCampo('ocPed', '') + '</div></div>',
      foot: '<button class="btn btn-light" data-subclose="1">Cancelar</button><button class="btn btn-primary" id="ocPedOk">' + o.botao + '</button>',
      after: function () { el('ocPedOk').onclick = function () { var v = el('ocPed').value; if (!v) { el('ocPedBtn').classList.add('zz-falta'); return A().N('Escolha o objeto de custo.'); } A().dr(); feito(v); }; } });
  };
  function objMao() { return lista().find(function (o) { return o.maoObra; }); }
  /* botão com busca + lista escondida, igual ao campo da obra */
  window.zzObjCampo = function (id, atual) {
    return '<button type="button" id="' + id + 'Btn" class="zz-obra-btn" data-obrabusca="1" aria-haspopup="listbox"><span>' + esc(atual ? achar(atual).nome : 'Escolha o objeto de custo') + '</span></button><select id="' + id + '" class="zz-sel-oculto" tabindex="-1" data-oc-sel="1"><option value="">Escolha o objeto de custo</option>' + window.zzObjOpcoes(atual) + '</select><div class="oc-sub" id="' + id + 'Dica">' + dica(atual) + '</div>';
  };
  function dica(id) { if (!id) return ''; var o = achar(id); return (o.sub ? '<b>Entra aqui:</b> ' + esc(o.sub) + '.' : '') + (o.nao && o.nao !== '-' ? ' ' + (/^(nunca|não|se) /i.test(o.nao) ? '' : '<b>Não entra:</b> ') + esc(o.nao) + '.' : ''); }
  document.addEventListener('change', function (e) {
    var s = e.target; if (!s.dataset || !s.dataset.ocSel) return;
    var b = el(s.id + 'Btn'), d = el(s.id + 'Dica'); if (b) { b.firstChild.textContent = s.selectedOptions[0] ? s.selectedOptions[0].textContent : ''; if (s.value) b.classList.remove('zz-falta'); } if (d) d.innerHTML = dica(s.value);
  });

  /* ---------- lançamentos ---------- */
  function cartao() { return window.zzCcLinhas ? window.zzCcLinhas() : []; }
  function lancs() {
    var out = [];
    (db().titulos || []).filter(function (t) { return A().titCusto(t, true); }).forEach(function (t) {
      A().titObras(t).forEach(function (p) {
        out.push({ id: t.id, tit: t.id, desc: t.descricao, forn: t.parte, obra: p.obra || '', obj: t.objeto || SEM, neutro: window.zzObjNeutro(t.objeto), valor: Number(p.valor) || 0, mes: String(t.competencia || t.vencimento || '').slice(0, 7) });
      });
    });
    cartao().forEach(function (g, i) { out.push({ id: g.gasto || 'cartao' + i, gasto: g.gasto, desc: g.descricao, forn: 'Cartão corporativo', obra: g.obra || '', obj: g.objeto || SEM, valor: Number(g.valor) || 0, mes: g.mes }); });
    var mo = objMao();
    if (mo && window.zzMoLinhas) window.zzMoLinhas().forEach(function (l, i) { if (Number(l.valor)) out.push({ id: 'mo' + i, mo: true, desc: 'Dias da Programação semanal', forn: 'Equipe própria', obra: l.obra, obj: mo.id, neutro: true, valor: Number(l.valor), mes: l.mes }); });
    return out.filter(function (x) { return (!F.de || x.mes >= F.de) && (!F.ate || x.mes <= F.ate); });
  }
  function periodo() { return F.de && F.ate ? 'de ' + mes(F.de) + ' a ' + mes(F.ate) : F.de ? 'desde ' + mes(F.de) : F.ate ? 'até ' + mes(F.ate) : 'em todo o período'; }

  /* ---------- tela ---------- */
  window.zzObjTela = function () {
    if (!F.pronto) F = { de: mesMenos(11), ate: mesMenos(0), grupo: '', mostra: '', busca: '', pronto: true };
    var a = A(), ls = lancs(), por = {}, grp = {};
    ls.forEach(function (x) { (por[x.obj] = por[x.obj] || []).push(x); });
    var linhas = todos();
    Object.keys(por).forEach(function (id) { if (!linhas.some(function (o) { return o.id === id; })) linhas.push(achar(id)); });
    var q = sem(F.busca).split(/\s+/).filter(Boolean);
    linhas = linhas.map(function (o) { var l = por[o.id] || []; return Object.assign({ n: qtd(l), v: soma(l) }, o); }).filter(function (o) {
      if (F.grupo && o.grupo !== Number(F.grupo)) return false;
      if (F.mostra === 'fim' ? !o.fim : F.mostra === 'gasto' ? !o.n : o.fim && !o.n) return false;
      var t = sem([o.id, o.nome, o.sub, GRUPOS()[o.grupo]].join(' ')); return q.every(function (x) { return t.indexOf(x) >= 0; });
    });
    linhas.forEach(function (o) { (grp[o.grupo] = grp[o.grupo] || []).push(o); });
    var custo = ls.filter(function (x) { return !x.neutro; }), total = soma(custo), semObj = por[SEM] || [], fat = ls.filter(function (x) { return x.neutro && !x.mo; }), usados = Object.keys(por).filter(function (id) { return id !== SEM && !achar(id).neutro; }).length;
    var pg = {}; custo.forEach(function (x) { if (x.obj === SEM) return; var g = achar(x.obj).grupo; pg[g] = (pg[g] || 0) + x.valor; });
    var maior = Object.keys(pg).sort(function (x, y) { return pg[y] - pg[x]; })[0], cc = soma(custo.filter(function (x) { return x.gasto; }));
    var op = function (k, v, t) { return '<option value="' + v + '"' + (String(F[k]) === String(v) ? ' selected' : '') + '>' + t + '</option>'; };
    var gs = Object.keys(grp).map(Number).sort(function (x, y) { return x - y; }); /* 0 = sem objeto ou sem código: vem primeiro */
    return a.L('Objetos de custo', 'A natureza de cada gasto. A obra aparece dentro de cada objeto', pode() ? '<button class="btn btn-primary" data-oc-novo="1">+ Novo objeto de custo</button>' : '') +
      '<div class="kpis">' + a.I('Custo no período', moeda(total), periodo()) + a.I('Maior grupo', maior ? moeda(pg[maior]) : '—', maior ? (GRUPOS()[maior] || 'Sem grupo') + ', ' + pct(pg[maior], total) + ' do custo' : 'nenhum gasto') +
      a.I('No cartão corporativo', moeda(cc), 'gastos já aprovados') + (semObj.length ? a.I('Sem objeto', moeda(soma(semObj)), lanc(qtd(semObj)) + ' a classificar') : a.I('Objetos com gasto', usados, 'todo custo tem objeto')) + '</div>' +
      '<div class="card" style="margin-bottom:12px"><div class="fbar oc-filtros"><div class="field"><label for="ocDe">Competência de</label><input type="month" id="ocDe" value="' + esc(F.de) + '"></div>' +
      '<div class="field"><label for="ocAte">Competência até</label><input type="month" id="ocAte" value="' + esc(F.ate) + '"></div>' +
      '<div class="field"><label for="ocGrupo">Grupo</label><select id="ocGrupo">' + op('grupo', '', 'Todos') + Object.keys(GRUPOS()).map(function (g) { return op('grupo', g, g + ' · ' + GRUPOS()[g]); }).join('') + '</select></div>' +
      '<div class="field"><label for="ocMostra">Mostrar</label><select id="ocMostra">' + op('mostra', '', 'Todos em uso') + op('mostra', 'gasto', 'Só com gasto no período') + op('mostra', 'fim', 'Finalizados') + '</select></div>' +
      '<div class="field oc-busca"><label for="ocBusca">Busca</label><input id="ocBusca" value="' + esc(F.busca) + '" placeholder="código, nome, placa ou o que entra" autocomplete="off"></div></div></div>' +
      '<div class="card">' + (linhas.length ? '<div class="tw"><table class="t oc-t"><thead><tr><th>Objeto de custo</th><th class="oc-n">Lançamentos</th><th class="oc-n">Valor</th><th class="oc-n">% do custo</th></tr></thead><tbody>' +
        gs.map(function (g) {
          var l = grp[g], v = cent(l.reduce(function (s, o) { return s + (o.neutro ? 0 : o.v); }, 0));
          return '<tr class="oc-grupo"><td data-l="Grupo">' + (g ? g + ' · ' + esc(GRUPOS()[g] || 'Outros') : 'Sem grupo') + '</td><td></td><td class="oc-n" data-l="Valor">' + moeda(v) + '</td><td class="oc-n" data-l="% do custo">' + pct(v, total) + '</td></tr>' + l.map(function (o) {
            return '<tr data-oc-ver="' + esc(o.id) + '" tabindex="0"' + (o.id === SEM ? ' class="oc-sem"' : o.n ? '' : ' class="oc-zero"') + '><td class="main" data-l="Objeto"><b>' + esc(o.nome) + '</b>' + (o.fim ? ' <span class="prg-selo">Finalizado</span>' : '') + (o.neutro ? ' <span class="prg-selo">Não soma no custo</span>' : '') + (o.sub && !o.vei ? '<div class="oc-sub">' + esc(o.sub) + '</div>' : '') +
              '</td><td class="oc-n" data-l="Lançamentos">' + (o.n || '—') + '</td><td class="oc-n" data-l="Valor">' + (o.n ? moeda(o.v) : '—') + '</td><td class="oc-n" data-l="% do custo">' + (o.n && !o.neutro ? pct(o.v, total) : '—') + '</td></tr>';
          }).join('');
        }).join('') + '</tbody></table></div>'
        : '<div class="empty"><b>Nenhum objeto de custo</b>Nada encontrado com estes filtros.</div>') +
      '<div class="oc-sub" style="padding:10px 12px">Soma os títulos a pagar pela competência e os gastos do cartão corporativo pela data da compra, depois de aprovados.' + (fat.length ? ' Faturas do cartão no período: ' + moeda(soma(fat)) + ', fora do total.' : '') + '</div></div>';
  };

  /* ---------- análise de um objeto ---------- */
  function grupo(titulo, ls, chave, rot, ordem) {
    var g = {}, t = soma(ls); ls.forEach(function (x) { (g[x[chave]] = g[x[chave]] || []).push(x); });
    return '<div class="sec"><h4>' + titulo + '</h4><div class="tw"><table class="t oc-t"><tbody>' + Object.keys(g).sort(ordem || function (a, b) { return soma(g[b]) - soma(g[a]); }).map(function (k) {
      return '<tr><td data-l="' + titulo + '">' + esc(rot ? rot(k) : k) + '</td><td class="oc-n" data-l="Valor">' + moeda(soma(g[k])) + '</td><td class="oc-n" data-l="%">' + pct(soma(g[k]), t) + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
  }
  function nomeObra(id) { var o = (db().obras || []).find(function (x) { return x.id === id; }); return !id ? 'Sem obra' : o ? o.id + ' · ' + (o.cliente || '') : id; }
  function abrir(id) {
    var o = achar(id), ls = lancs().filter(function (x) { return x.obj === o.id; }).sort(function (a, b) { return a.mes < b.mes ? 1 : a.mes > b.mes ? -1 : b.valor - a.valor; }), m = manual(id);
    A().V({
      title: o.nome, kick: 'Objeto de custo' + (GRUPOS()[o.grupo] ? ' · ' + GRUPOS()[o.grupo] : ''), sub: moeda(soma(ls)) + ' em ' + lanc(qtd(ls)) + ', ' + periodo(), wide: 'xw',
      body: (o.id === SEM ? '' : '<p class="oc-sub" style="margin:0 0 12px">' + dica(o.id) + '</p>') + (o.mo ? '<div class="note i">Soma no custo de cada obra. Aqui fica fora do total, porque os salários pagos já entram nos objetos de Pessoal.</div>' : o.neutro ? '<div class="note i">Registra o pagamento da fatura e não soma como custo: cada compra já entra pelo próprio objeto, em Gastos cartão corporativo.</div>' : '') +
        (m && m.fim ? '<div class="note i">Finalizado em ' + esc(m.fim.data.split('-').reverse().join('/')) + ' por ' + esc(m.fim.por) + '. Não aparece para novos lançamentos.</div>' : '') +
        (ls.length ? '<div class="oc-duas">' + grupo('Por obra', ls, 'obra', nomeObra) + grupo('Por mês', ls, 'mes', mes, function (a, b) { return a < b ? 1 : -1; }) + '</div>' +
          '<div class="sec"><h4>Lançamentos</h4><div class="tw"><table class="t oc-t"><thead><tr><th>Número</th><th>Descrição</th><th>Fornecedor</th><th>Competência</th><th class="oc-n">Valor</th></tr></thead><tbody>' + ls.map(function (x) {
            return '<tr' + (x.tit ? ' data-oc-tit="' + esc(x.tit) + '" tabindex="0"' : x.gasto ? ' data-gc-ver="' + esc(x.gasto) + '" tabindex="0"' : '') + '><td class="main" data-l="Número">' + esc(x.tit || x.gasto || '—') + '</td><td data-l="Descrição">' + esc(x.desc) + '<div class="oc-sub">' + esc(x.obra || 'Sem obra') + '</div></td><td data-l="Fornecedor">' + esc(x.forn) + '</td><td data-l="Competência">' + mes(x.mes) + '</td><td class="oc-n" data-l="Valor">' + moeda(x.valor) + '</td></tr>';
          }).join('') + '</tbody></table></div></div>' : '<div class="empty"><b>Nenhum gasto no período</b></div>') +
        (m ? '<div class="sec"><h4>Histórico</h4>' + A().Me(id) + '</div>' : ''),
      foot: '<button class="btn btn-light" data-close="1">Fechar</button>' +
        (m && pode() ? '<button class="btn btn-light" data-oc-fim="' + esc(id) + '">' + (m.fim ? 'Reativar' : 'Finalizar') + '</button><button class="btn btn-primary" data-oc-ed="' + esc(id) + '">Editar</button>' : '')
    });
  }

  /* ---------- na obra: custo por objeto ---------- */
  window.zzObjObra = function (o, custos) {
    var por = {}, neutro = window.zzObjNeutro;
    custos.forEach(function (c) { if (!neutro(c.objeto)) (por[c.objeto || SEM] = por[c.objeto || SEM] || []).push({ id: c.id, valor: Number(c.valor) || 0 }); });
    var cc = cartao().filter(function (g) { return g.obra === o.id; });
    cc.forEach(function (g, i) { (por[g.objeto || SEM] = por[g.objeto || SEM] || []).push({ id: g.gasto || 'c' + i, valor: Number(g.valor) || 0, q: g.qtd }); });
    var ls = Object.keys(por).map(function (id) { var x = achar(id); return { nome: x.nome, sem: id === SEM, v: soma(por[id]), n: por[id].reduce(function (s, y) { return s + (Number(y.q) || 1); }, 0) }; });
    var mo = window.zzMoValor ? window.zzMoValor(o.id) : 0; if (mo) ls.push({ nome: objMao() ? achar(objMao().id).nome : 'Mão de obra própria', v: mo, mo: true });
    ls.sort(function (a, b) { return b.v - a.v; }); var t = cent(ls.reduce(function (s, x) { return s + x.v; }, 0));
    return '<div class="sec" id="ocObra"><h4>Custo por objeto</h4>' + (ls.length ? '<div class="tw"><table class="t oc-t" style="min-width:0"><tbody>' + ls.map(function (x) {
      return '<tr' + (x.sem ? ' class="oc-sem"' : '') + '><td><b>' + esc(x.nome) + '</b><div class="oc-sub">' + (x.mo ? 'Pela Programação semanal' : lanc(x.n)) + '</div></td><td class="oc-n">' + moeda(x.v) + '</td><td class="oc-n">' + pct(x.v, t) + '</td></tr>';
    }).join('') + '<tr class="oc-tot"><td>Total</td><td class="oc-n">' + moeda(t) + '</td><td class="oc-n">' + (t ? '100%' : '—') + '</td></tr></tbody></table></div>' : '<div class="empty" style="padding:16px">Nenhum custo nesta obra.</div>') + '</div>' +
      (cc.length ? '<div class="sec" id="ocObraCc"><h4>Gastos no cartão nesta obra</h4>' + cc.map(function (g) {
        return '<div class="li"><div class="tx"><b>' + esc(g.descricao) + '</b><span>' + esc(achar(g.objeto).nome) + ' · ' + mes(g.mes) + ' · ' + moeda(g.valor) + '</span></div>' + (g.gasto && pode() ? '<button type="button" class="btn btn-light btn-sm" data-gc-ver="' + esc(g.gasto) + '">Abrir ' + esc(g.gasto) + '</button>' : '') + '</div>';
      }).join('') + '</div>' : '');
  };

  /* ---------- trocar o objeto de um título, em qualquer situação: não muda valor nem obra ---------- */
  function trocar(id) {
    var t = (db().titulos || []).find(function (x) { return x.id === id; }); if (!t || !pode()) return;
    A().V({
      title: 'Trocar objeto de custo', kick: 'Título ' + t.id + ' · ' + moeda(t.valor), sub: t.descricao || '',
      body: '<div class="fg"><div class="field full"><label for="ocTroBtn">Objeto de custo <span class="req">*</span></label>' + window.zzObjCampo('ocTro', t.objeto) + '</div></div><div class="note i" style="margin-top:8px">Valor, obra e situação do título não mudam.</div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="ocTroOk">Salvar</button>',
      after: function () {
        el('ocTroOk').onclick = function () {
          var v = el('ocTro').value, x = db().titulos.find(function (y) { return y.id === id; });
          if (!v) return A().N('Escolha o objeto de custo.');
          if (x && v !== x.objeto) { A().j(id, 'Objeto de custo: ' + (x.objeto ? achar(x.objeto).nome : 'nenhum') + ' → ' + achar(v).nome); x.objeto = v; A().D(); A().F(); A().N('Objeto de custo de <b>' + esc(id) + '</b> alterado.'); }
          A().tit(id);
        };
      }
    });
  }
  window.zzObjTitulo = function (t) {
    return '<div><label>Objeto de custo</label><div class="val">' + (t.objeto ? esc(achar(t.objeto).nome) : '—') + (t.tipo === 'A pagar' && pode() ? ' <button type="button" class="btn btn-light btn-sm" data-oc-trocar="' + esc(t.id) + '">Trocar</button>' : '') + '</div></div>';
  };

  /* ---------- cadastro ---------- */
  function editar(id) {
    if (!pode()) return A().N('O cadastro é do Financeiro ou da Direção.');
    var o = id ? manual(id) : null, d = o || { nome: '', descricao: '', naoLancar: '' }; if (id && !o) return;
    A().V({
      title: o ? 'Editar objeto de custo' : 'Novo objeto de custo', kick: o ? 'Objeto de custo · ' + (o.codigo || o.id) : 'Financeiro · objetos de custo', sub: 'Aparece no campo Objeto de custo dos títulos e dos gastos',
      body: '<form id="ocForm" onsubmit="return false"><div class="fg">' + (o ? '' : '<div class="field"><label for="ocGr">Grupo <span class="req">*</span></label><select id="ocGr"><option value="">Selecione</option>' + Object.keys(GRUPOS()).map(function (g) { return '<option value="' + g + '">' + g + ' · ' + GRUPOS()[g] + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="ocCod">Código</label><input id="ocCod" readonly placeholder="gerado pelo grupo"></div>') +
        '<div class="field full"><label for="ocNome">Nome <span class="req">*</span></label><input id="ocNome" maxlength="80" value="' + esc(d.nome) + '" autocomplete="off"></div>' +
        '<div class="field full"><label for="ocDesc">O que entra aqui</label><textarea id="ocDesc" rows="2">' + esc(d.descricao) + '</textarea></div>' +
        '<div class="field full"><label for="ocNao">O que não entra</label><textarea id="ocNao" rows="2">' + esc(d.naoLancar || '') + '</textarea></div></div></form>' +
        '<div class="note i" style="margin-top:8px">Os veículos da frota já aparecem sozinhos, pelo cadastro de Veículos.</div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="ocSalvar">' + (o ? 'Salvar alterações' : 'Criar objeto de custo') + '</button>',
      after: function () {
        if (!o) el('ocGr').onchange = function () { el('ocCod').value = this.value ? livre(+this.value) || 'grupo cheio' : ''; };
        el('ocSalvar').onclick = function () {
          var n = { nome: el('ocNome').value.trim().replace(/\s+/g, ' '), descricao: el('ocDesc').value.trim(), naoLancar: el('ocNao').value.trim() };
          var g = o ? 0 : +el('ocGr').value, cod = o ? o.codigo : g && livre(g);
          if (!o && !g) return A().N('Escolha o grupo.');
          if (!o && !cod) return A().N('Este grupo não tem código livre.');
          if (!n.nome) return A().N('Informe o nome do objeto de custo.');
          var igual = todos().find(function (x) { return x.id !== id && sem(x.curto) === sem(n.nome); });
          if (igual) return A().N('Já existe <b>' + esc(igual.nome) + '</b>' + (igual.fim ? ', finalizado.' + (igual.manual ? ' Abra e use Reativar.' : '') : '.'));
          var alvo = id ? manual(id) : null;
          if (id && !alvo) return A().N('Este objeto não existe mais.');
          if (alvo) Object.assign(alvo, n);
          else { alvo = Object.assign({ id: 'OBJ-' + cod, codigo: cod, grupo: GRUPOS()[g] }, n, g === 400 ? { tipo: 'Veículo' } : {}); lista().push(alvo); }
          A().j(alvo.id, (id ? 'Objeto de custo alterado: ' : 'Objeto de custo criado: ') + rotulo(alvo.codigo, alvo.nome));
          A().D(); A().H(true); A().F(); A().N('<b>' + esc(alvo.nome) + '</b> salvo.');
        };
      }
    });
  }
  function finalizar(id) {
    var o = manual(id); if (!o || !pode()) return;
    if (o.fim) delete o.fim; else o.fim = { data: hoje(), por: A().T().nome };
    A().j(id, o.fim ? 'Objeto de custo finalizado' : 'Objeto de custo reativado');
    A().D(); A().F(); abrir(id); A().N('<b>' + esc(o.nome) + '</b> ' + (o.fim ? 'finalizado. O que já foi lançado continua nele.' : 'reativado.'));
  }

  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, x;
    if (q('[data-oc-novo]')) editar('');
    else if ((x = q('[data-oc-ed]'))) editar(x.dataset.ocEd);
    else if ((x = q('[data-oc-fim]'))) finalizar(x.dataset.ocFim);
    else if ((x = q('[data-oc-ver]'))) abrir(x.dataset.ocVer);
    else if ((x = q('[data-oc-tit]'))) A().tit(x.dataset.ocTit);
    else if ((x = q('[data-oc-trocar]'))) trocar(x.dataset.ocTrocar);
  });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Enter' || !e.target.matches) return; if (e.target.matches('[data-oc-ver]')) abrir(e.target.dataset.ocVer); else if (e.target.matches('[data-oc-tit]')) A().tit(e.target.dataset.ocTit); });
  document.addEventListener('change', function (e) {
    var k = { ocDe: 'de', ocAte: 'ate', ocGrupo: 'grupo', ocMostra: 'mostra' }[e.target.id]; if (!k) return;
    F[k] = e.target.value; A().F();
  });
  var espera;
  document.addEventListener('input', function (e) {
    if (e.target.id !== 'ocBusca') return;
    F.busca = e.target.value; clearTimeout(espera);
    espera = setTimeout(function () { if (!el('ocBusca')) return; A().F(); var c = el('ocBusca'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, 250);
  });
})();
