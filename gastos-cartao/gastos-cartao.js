/* GASTOS-CARTAO · TELAS: Gastos cartão corporativo (Encarregado, Supervisão e Financeiro), Cadastro de cartões (Financeiro), o relatório na tela Aprovações
   da Direção e Reembolso (todos os perfis) com a conferência no Financeiro. O reembolso usa o mesmo formulário, a mesma lista e a mesma conferência do gasto. Grava e lê só por window.zzGcDados. As regras valem no banco; aqui elas só organizam a tela. */
(function () {
  var D = window.zzGcDados;
  var mem = { gastos: [], relatorios: [], cartoes: [], alocacoes: [], reembolsos: [] }, dono = null, pronto = false, erroCarga = '', carregando = null, parar = null, redesenhar = false;
  var filtroMeus = { GC: 'abertos', RB: 'abertos' }, aba = 'conferencia', filtroRel = 'abertos';
  var F0 = { de: '', ate: '', usuario: '', cartao: '', obra: '', categoria: '', situacao: 'conferencia' }, filtros = { GC: Object.assign({}, F0), RB: Object.assign({}, F0) };
  var urls = {};

  /* ---------- utilidades ---------- */
  function A() { return window.__zzPrgApi; }
  function eu() { return A() && A().T(); }
  function db() { return window.__ERP.w; }
  function el(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function moeda(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function br(d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—'; }
  function quando(t) { if (!t) return '—'; var d = new Date(t); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function soma(l) { return l.reduce(function (t, g) { return t + Math.round((Number(g.valor) || 0) * 100); }, 0) / 100; }
  function alfa(a, b) { return String(a).localeCompare(String(b), 'pt-BR'); }
  function recente(a, b) { return a.id.length - b.id.length || (a.id < b.id ? -1 : 1); }
  /* GC = gasto no cartão, RB = reembolso */
  var TIPO = {
    GC: { um: 'gasto', novo: 'Novo gasto', tela: 'Gastos cartão corporativo', conf: 'Conferência cartão', acao: 'gasto' },
    RB: { um: 'reembolso', novo: 'Novo reembolso', tela: 'Reembolso', conf: 'Conferência reembolso', acao: 'reembolso' }
  };
  function tipo(x) { return /^RB-/.test(x.id || x) ? 'RB' : 'GC'; }
  function ree(x) { return tipo(x) === 'RB'; }
  function tipoTela() { return /reembolso$/.test(A().tela()) ? 'RB' : 'GC'; }
  function lista(t) { return t === 'RB' ? mem.reembolsos : mem.gastos; }
  function gasto(id) { return lista(tipo(id)).find(function (g) { return g.id === id; }); }
  /* o reembolso tem um item por compra, cada um com seus comprovantes; o gasto no cartão é sempre uma compra só */
  function itensDe(g) { return ree(g) && g.itens && g.itens.length ? g.itens : [g]; }
  function periodo(g) { var d = itensDe(g).map(function (x) { return x.data; }).filter(Boolean).sort(), a = d[0], b = d[d.length - 1]; return a === b ? br(a) : br(a) + ' a ' + br(b); }
  function meus(t) { var u = eu(); return lista(t).filter(function (g) { return g.usuario === u.u; }); }
  /* depois de aprovado, o andamento do reembolso é o do título a pagar */
  function titulo(x) { return x.titulo ? (db().titulos || []).find(function (t) { return t.id === x.titulo; }) : null; }
  function sit(x) { var t = ree(x) && titulo(x); return t && t.status === 'Pago' ? 'pago' : t && t.status === 'Cancelado' ? 'cancelado' : x.situacao; }
  function relatorio(id) { return mem.relatorios.find(function (r) { return r.id === id; }); }
  function doRel(r) { return mem.gastos.filter(function (g) { return g.relatorio === r.id; }).sort(function (a, b) { return a.data === b.data ? recente(a, b) : a.data < b.data ? -1 : 1; }); }
  function cartao(id) { return mem.cartoes.find(function (c) { return c.id === id; }); }
  function nomeCartao(id) { var c = cartao(id); return c ? c.apelido + ' •••• ' + c.final : id || '—'; }
  function nomeUsuario(u) { var x = (db().usuarios || []).find(function (y) { return y.u === u; }); return x ? x.nome : u; }
  function nomeObra(g) {
    if (g.sem_obra) return 'Sem obra / uso geral'; if (!g.obra) return '—';
    var o = (db().obras || []).find(function (x) { return x.id === g.obra; }); return o ? o.id + ' · ' + (o.cliente || '') : g.obra;
  }
  function escopoObra(id) { var o = id && (db().obras || []).find(function (x) { return x.id === id; }); return o ? String(o.escopo || '').trim() : ''; }
  /* no reembolso a obra aparece com o escopo embaixo */
  function obraHtml(g) { var e = ree(g) && !g.sem_obra ? escopoObra(g.obra) : ''; return esc(nomeObra(g)) + (e ? '<div class="gc-sub">' + esc(e) + '</div>' : ''); }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function meuPerfil(p) { var t = eu(); return !!t && t.perfil === p; }
  /* a Direção tem todos os acessos: faz também o que é do Financeiro */
  function podeFin() { return meuPerfil('financeiro') || meuPerfil('diretoria'); }
  function avisar(h) { A().N(h); }

  /* ---------- situações ---------- */
  var SIT = {
    rascunho: ['Rascunho', 'Solicitante', 'p-n', 'Lançamento iniciado e ainda não enviado'],
    conferencia: ['Aguardando conferência', 'Financeiro', 'p-a', 'Enviado; o Financeiro vai aprovar ou reprovar'],
    devolvido: ['Reprovado', 'Solicitante', 'p-r', 'O Financeiro reprovou; quem lançou vê o motivo, corrige e reenvia'],
    reprovado: ['Reprovado · encerrado', '', 'p-r', 'Não aceito pelo Financeiro; não entra em relatório'],
    aprovado: ['Aprovado · aguardando relatório', 'Financeiro', 'p-b', 'Conferido e pronto para entrar em um relatório'],
    em_relatorio: ['Em relatório', 'Financeiro ou Direção', 'p-o', 'Incluído em um relatório; está com quem está o relatório'],
    encerrado: ['Encerrado · aprovado pela Direção', '', 'p-g', 'Relatório aprovado; bloqueado para edição']
  };
  var SITR = {
    rascunho: ['Rascunho', 'Financeiro', 'p-n', 'Relatório em montagem, ainda não enviado'],
    direcao: ['Aguardando aprovação', 'Direção', 'p-a', 'Enviado; a Direção vai aprovar ou devolver'],
    devolvido: ['Devolvido', 'Financeiro', 'p-r', 'A Direção devolveu; o Financeiro ajusta e reenvia com o mesmo número'],
    aprovado: ['Aprovado pela Direção', '', 'p-g', 'Relatório e gastos encerrados e bloqueados']
  };
  var SITB = {
    rascunho: SIT.rascunho, conferencia: SIT.conferencia,
    devolvido: ['Reprovado', 'Solicitante', 'p-r', 'O Financeiro reprovou; quem pediu vê o motivo, corrige e reenvia'],
    aprovado: ['Aprovado · aguardando pagamento', 'Financeiro', 'p-b', 'Conferido; o título a pagar já foi criado'],
    pago: ['Pago', '', 'p-g', 'O Financeiro pagou o título'],
    cancelado: ['Título cancelado', '', 'p-r', 'O Financeiro cancelou o título a pagar']
  };
  function mapa(x, rel) { return rel ? SITR : ree(x) ? SITB : SIT; }
  function comQuem(x, rel) { return ree(x) ? SITB[sit(x)][1] : rel ? SITR[x.situacao][1] : x.situacao === 'em_relatorio' ? (x.relatorio_com === 'direcao' ? 'Direção' : 'Financeiro') : SIT[x.situacao][1]; }
  function rotulo(x, rel) { var c = comQuem(x, rel); return mapa(x, rel)[sit(x)][0] + (c ? ' · ' + c : ''); }
  function selo(x, rel) {
    var c = comQuem(x, rel), pg = sit(x) === 'pago' && titulo(x).pagamento, quem = c === 'Solicitante' && x.nome ? 'Solicitante (' + x.nome + ')' : c;
    return '<button type="button" class="gc-sit" data-gc-dica="' + esc((quem ? 'Com quem está: ' + quem : 'Sem pendência') + '\n' + (quem ? 'Desde ' : 'Em ') + (pg ? br(pg) : quando(x.desde))) + '"><span class="pill ' + mapa(x, rel)[sit(x)][2] + '">' + esc(rotulo(x, rel)) + '</span></button>';
  }
  function legenda(m, tit) {
    return '<div class="legenda"><h5>' + tit + '</h5>' + Object.keys(m).map(function (k) {
      return '<div class="lrow"><div class="leg-top"><span class="leg-dot ' + m[k][2] + '"></span><span class="leg-st">' + m[k][0] + '</span><span class="lw">' + (m[k][1] || 'Concluído') + '</span></div><span class="lt">' + m[k][3] + '</span></div>';
    }).join('') + '</div>';
  }

  /* ---------- carga ---------- */
  function zerar() { mem = { gastos: [], relatorios: [], cartoes: [], alocacoes: [], reembolsos: [] }; pronto = false; Object.keys(urls).forEach(function (k) { URL.revokeObjectURL(urls[k].url); }); urls = {}; filtros = { GC: Object.assign({}, F0), RB: Object.assign({}, F0) }; filtroMeus = { GC: 'abertos', RB: 'abertos' }; filtroRel = 'abertos'; if (parar) { try { parar(); } catch (e) { } parar = null; } }
  function pinta() { if (!eu()) return; A().qe(); if (/gastos_cartao$|reembolso$|^fin_conf_cartao$|^fin_cartoes$|^aprovacoes$/.test(A().tela())) A().F(); }
  function ocupado() {
    var m = el('modalRoot'), f = document.activeElement;
    return (m && m.children.length) || document.querySelector('.zz-obra-pop') || (f && f.closest && f.closest('#view input,#view textarea'));
  }
  function carregar() {
    var u = eu(); if (!u) return Promise.resolve();
    if (dono !== u.u) { zerar(); dono = u.u; carregando = null; }
    if (carregando) return carregando;
    var minha = D.carregar().then(function (r) {
      if (dono !== u.u || !eu() || eu().u !== u.u) return;
      mem = r; pronto = true; erroCarga = '';
      if (!parar) parar = D.ouvir(mudouFora);
    }, function (e) { if (dono === u.u) { erroCarga = e.message; console.error('[gastos no cartão]', e); } throw e; })
      .finally(function () { if (carregando === minha) carregando = null; });
    return carregando = minha;
  }
  /* alguém mudou algo em outro computador */
  var tFora = null;
  function mudouFora() { clearTimeout(tFora); tFora = setTimeout(function () { carregar().then(function () { redesenhar = true; }, function () { }); }, 400); }
  setInterval(function () { if (redesenhar && eu() && !ocupado()) { redesenhar = false; pinta(); } }, 1000);
  /* chamado pelo menu a cada tela: carrega uma vez por usuário */
  function garantir() { var u = eu(); if (u && (dono !== u.u || (!pronto && !carregando && !erroCarga))) carregar().then(pinta, pinta); }

  /* Faz a ação, recarrega e devolve true; se falhar, mostra o motivo e não fecha nada */
  async function agir(acao, dados, botao, erroEm) {
    if (botao) { if (botao.disabled) return null; botao.disabled = true; }
    var r;
    try { r = await D.acao(acao, dados); }
    catch (e) { mostrarErro(erroEm, e.message); if (botao) botao.disabled = false; return null; }
    try { while (carregando) await carregando; await carregar(); } catch (e) { avisar('Salvo, mas a lista não pôde ser atualizada agora. Recarregue a página.'); }
    if (botao) botao.disabled = false;
    return r;
  }
  function mostrarErro(onde, msg) {
    var e = onde && el(onde); if (!e) { avisar(esc(msg)); return; }
    e.innerHTML = '<div class="note d" role="alert">' + esc(msg) + '</div>'; rolar(e);
  }
  /* rola só a área de conteúdo: scrollIntoView empurrava também a janela inteira e escondia o cabeçalho */
  function rolar(e, topo) {
    var c = e.parentElement; while (c && !(/auto|scroll/.test(getComputedStyle(c).overflowY) && c.scrollHeight > c.clientHeight)) c = c.parentElement;
    if (!c) return; var a = e.getBoundingClientRect(), b = c.getBoundingClientRect();
    if (topo || a.top < b.top || a.height > b.height) c.scrollTop += a.top - b.top - 12; else if (a.bottom > b.bottom) c.scrollTop += a.bottom - b.bottom + 12;
  }
  function fim(msg) { if (window.zzCcMudou) window.zzCcMudou(); A().H(true); pinta(); avisar(msg); }

  /* ---------- pendências no menu e na tela Aprovações ---------- */
  window.zzGcConta = function (tela) {
    garantir(); var u = eu(); if (!u) return 0;
    var n = function (l, s) { return l.filter(function (x) { return x.situacao === s; }).length; };
    if (tela === 'aprovacoes') return u.perfil === 'diretoria' ? n(mem.relatorios, 'direcao') : 0;
    if (tela === 'fin_conf_cartao') return podeFin() ? n(mem.gastos, 'conferencia') + n(mem.relatorios, 'devolvido') : 0;
    if (tela === 'fin_conf_reembolso') return podeFin() ? n(mem.reembolsos, 'conferencia') : 0;
    if (/gastos_cartao$/.test(tela)) return n(meus('GC'), 'devolvido');
    if (tela === 'reembolso') return n(meus('RB'), 'devolvido');
    return 0;
  };
  /* Relatórios como itens da lista de Aprovações (só na tela; a coleção aprovacoes não muda) */
  window.zzGcAprov = function (lista) {
    garantir(); if (!meuPerfil('diretoria')) return lista;
    return mem.relatorios.filter(function (r) { return r.enviado_em && r.situacao !== 'rascunho'; }).sort(recente).reverse().map(function (r) {
      var gs = doRel(r), per = br(r.inicio) + ' a ' + br(r.fim);
      return { _gc: r.id, id: r.id, ref: r.id, tipo: 'Relatório de gastos no cartão', origem: 'Financeiro', solicitante: r.enviado_nome, quando: r.enviado_em.slice(0, 10),
        impacto: moeda(soma(gs)), motivo: 'Período ' + per + ' · ' + plural(gs.length, 'gasto', 'gastos') + (r.observacoes ? ' · ' + r.observacoes : ''),
        status: r.situacao === 'direcao' ? 'Pendente' : r.situacao === 'aprovado' ? 'Aprovada' : 'Reprovada', decisao: r.motivo };
    }).concat(lista);
  };
  window.zzGcCard = function (e) {
    var r = relatorio(e._gc), gs = doRel(r);
    return '<div class="ap-card"><div class="ap-top"><div><div class="k">Relatório de gastos no cartão · Financeiro</div><h4>' + esc(r.id) + '</h4></div>' + selo(r, true) + '</div>' +
      '<div class="ap-meta"><div>Enviado por <b>' + esc(r.enviado_nome) + '</b></div><div>' + quando(r.enviado_em) + '</div><div><b>' + moeda(soma(gs)) + '</b></div></div>' +
      '<div class="ap-why">Período ' + br(r.inicio) + ' a ' + br(r.fim) + ' · ' + plural(gs.length, 'gasto', 'gastos') + (r.observacoes ? ' · ' + esc(r.observacoes) : '') + (r.situacao === 'devolvido' ? ' · Motivo da devolução: ' + esc(r.motivo) : '') + '</div>' + (r.situacao === 'direcao' && dupRel(gs).length ? '<div class="gc-sub gc-dup">Possível duplicidade em ' + dupRel(gs).map(function (g) { return g.id; }).join(', ') + '</div>' : '') +
      '<div class="ap-acts"><button class="btn btn-light btn-sm" data-gc-rel="' + esc(r.id) + '">Ver registro</button>' + (r.situacao === 'direcao'
        ? '<button class="btn btn-ok btn-sm" data-gc-rok="' + esc(r.id) + '">' + A().M.check() + ' Aprovar relatório</button><button class="btn btn-danger btn-sm" data-gc-rdev="' + esc(r.id) + '">' + A().M.x() + ' Devolver ao Financeiro</button>' : '') + '</div></div>';
  };

  /* ---------- partes comuns ---------- */
  function cab(titulo, sub, botoes) { return A().L(titulo, sub, botoes); }
  function espera(titulo, sub) {
    garantir();
    return cab(titulo, sub) + '<div class="card"><div class="empty">' + (erroCarga ? '<b>Não foi possível carregar os gastos</b>' + esc(erroCarga) + '<div style="margin-top:12px"><button class="btn btn-light" data-gc-recarregar="1">Tentar de novo</button></div>' : 'Carregando…') + '</div></div>';
  }
  function segs(attr, atual, ops) {
    return '<div class="erp-seg gc-segs">' + ops.map(function (o) { return '<button type="button" class="erp-seg-btn' + (o[0] === atual ? ' active' : '') + '" ' + attr + '="' + o[0] + '">' + o[1] + '<span class="cnt-n">' + o[2] + '</span></button>'; }).join('') + '</div>';
  }
  function tabela(cols, linhas, vazio) {
    if (!linhas.length) return '<div class="empty"><b>Nada por aqui</b>' + vazio + '</div>';
    return '<div class="tw"><table class="t gc-t"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + linhas.map(function (l) {
      return '<tr>' + l.map(function (v, i) { return '<td data-l="' + cols[i] + '"' + (i ? '' : ' class="main"') + (i === l.length - 1 && !cols[i] ? ' data-gc-acoes="1"' : '') + '>' + v + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function historico(id) { return '<div class="sec"><h4>Histórico</h4><div data-gc-hist="' + esc(id) + '" class="xs muted">Carregando…</div></div>'; }
  function dado(l, v, cls) { return '<div' + (cls ? ' class="' + cls + '"' : '') + '><label>' + l + '</label><div class="val">' + v + '</div></div>'; }
  function miniaturas(g, comps, de) {
    return '<div class="gc-minis">' + (comps || g.comprovantes).map(function (c, i) {
      i += de || 0;
      return '<button type="button" class="gc-mini" data-gc-zoom="' + esc(g.id) + '|' + i + '" data-gc-arq="' + esc(c.caminho) + '" aria-label="Ampliar comprovante ' + (i + 1) + ' de ' + esc(g.id) + '">' + (c.tipo === 'application/pdf' ? '<b>PDF</b>' : '') + '</button>';
    }).join('') + '</div>';
  }
  async function arquivo(caminho) {
    if (!urls[caminho]) { var b = await D.arquivo(caminho); urls[caminho] = { blob: b, url: URL.createObjectURL(b) }; }
    return urls[caminho];
  }
  /* preenche miniaturas, comprovante grande e histórico depois que a janela abre */
  function hidratar(raiz) {
    raiz.querySelectorAll('[data-gc-arq]').forEach(function (b) {
      if (b.textContent === 'PDF') return;
      arquivo(b.dataset.gcArq).then(function (a) { b.innerHTML = '<img src="' + a.url + '" alt="">'; }, function () { b.innerHTML = '<span class="xs">Não abriu</span>'; });
    });
    raiz.querySelectorAll('[data-gc-hist]').forEach(function (h) {
      D.eventos(h.dataset.gcHist).then(function (ev) {
        h.className = '';
        h.innerHTML = '<div class="log">' + ev.slice().reverse().map(function (e) { return '<div class="log-item"><div class="log-dot"></div><div><div class="log-acao">' + esc(e.acao === 'Devolvido para correção' ? 'Reprovado na conferência; voltou para correção' : e.acao) + (e.motivo ? '<br><span class="gc-mot">' + (e.motivo ? 'Motivo ou observação: ' + esc(e.motivo) : '') + '</span>' : '') + '</div><div class="log-meta"><b>' + esc(e.quem) + '</b> · ' + quando(e.quando) + '</div></div></div>'; }).join('') + '</div><div class="xs muted" style="margin-top:6px">Registro automático. Não pode ser editado nem apagado.</div>';
      }, function () { h.textContent = 'Não foi possível carregar o histórico agora.'; });
    });
  }
  function janela(o) { A().V(Object.assign({}, o, { after: function () { hidratar(el('modalRoot')); if (o.after) o.after(); } })); }

  /* Desktop mostra o PDF no leitor do próprio navegador. Celular e navegador configurado para baixar PDF não têm
     leitor dentro da página (iPhone só mostra a 1ª folha): aí as folhas são desenhadas pelo PDF.js, da pasta pdfjs/. */
  function leitorDoNavegador() { return navigator.pdfViewerEnabled === true && !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); }
  async function desenharPdf(corpo, blob) {
    var base = new URL('pdfjs/', document.baseURI).href, lib = await import(base + 'pdf.min.js');
    lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
    var pdf = await lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise;
    if (!corpo.isConnected) { pdf.destroy(); return; }
    corpo.innerHTML = '';
    // só as folhas perto da tela ficam desenhadas, para não faltar memória no celular
    var ver = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) folha(e.target); else e.target.innerHTML = ''; }); }, { root: corpo, rootMargin: '800px 0px' });
    var folha = async function (d) {
      if (d.firstChild) return;
      var c = document.createElement('canvas'); d.appendChild(c);
      var p = await pdf.getPage(+d.dataset.folha), v = p.getViewport({ scale: 1 });
      v = p.getViewport({ scale: Math.min(d.clientWidth * Math.max(2, window.devicePixelRatio || 1), 2400) / v.width });
      c.width = v.width; c.height = v.height;
      await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    };
    for (var n = 1; n <= pdf.numPages; n++) {
      var t = (await pdf.getPage(n)).getViewport({ scale: 1 }), d = document.createElement('div');
      if (!corpo.isConnected) { ver.disconnect(); pdf.destroy(); return; }
      d.className = 'gc-folha'; d.dataset.folha = n; d.style.aspectRatio = t.width + ' / ' + t.height;
      d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'Página ' + n + ' de ' + pdf.numPages);
      corpo.appendChild(d); ver.observe(d);
    }
  }

  /* comprovante em tela cheia: funciona por cima de qualquer janela. Com `baixar` (função), mostra o botão Baixar */
  async function ampliar(lista, i) {
    var c = lista[i]; if (!c) return;
    var z = el('gcZoom'); if (!z) { z = document.createElement('div'); z.id = 'gcZoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-label', 'Documento'); document.body.appendChild(z); }
    z.innerHTML = '<div class="gc-zt"><span>' + esc(c.nome || 'Comprovante') + (lista.length > 1 ? ' · ' + (i + 1) + ' de ' + lista.length : '') + '</span>' +
      (lista.length > 1 ? '<button type="button" class="btn btn-light" data-z="ant"' + (i ? '' : ' disabled') + '>Anterior</button><button type="button" class="btn btn-light" data-z="prox"' + (i < lista.length - 1 ? '' : ' disabled') + '>Próximo</button>' : '') +
      (c.baixar ? '<button type="button" class="btn btn-light" data-z="baixar">Baixar</button>' : '') + '<button type="button" class="btn btn-light" data-z="fechar">Fechar</button></div><div class="gc-zc">Carregando…</div>';
    var tecla = function (e) { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
    var fechar = function () { z.remove(); document.removeEventListener('keydown', tecla, true); };
    if (z.__tecla) document.removeEventListener('keydown', z.__tecla, true); z.__tecla = tecla; document.addEventListener('keydown', tecla, true);
    z.onclick = function (e) { var b = e.target.closest('[data-z]'); if (!b) { if (e.target.tagName === 'IMG') e.target.classList.toggle('grande'); return; } if (b.dataset.z === 'fechar') fechar(); else if (b.dataset.z === 'baixar') c.baixar(); else { document.removeEventListener('keydown', tecla, true); ampliar(lista, i + (b.dataset.z === 'ant' ? -1 : 1)); } };
    z.querySelector('[data-z=fechar]').focus();
    try {
      var a = c.blob ? c : await arquivo(c.caminho), corpo = z.querySelector('.gc-zc');
      if (c.tipo === 'application/pdf' && !leitorDoNavegador()) await desenharPdf(corpo, a.blob);
      else corpo.innerHTML = c.tipo === 'application/pdf' ? '<iframe src="' + a.url + '" title="Documento em PDF"></iframe><a class="btn btn-primary" href="' + a.url + '" target="_blank" rel="noopener">Abrir o PDF em outra aba</a>' : '<img src="' + a.url + '" alt="' + esc(c.nome || 'Comprovante') + '" title="Clique para aumentar ou diminuir">';
    } catch (e) { var q = z.querySelector('.gc-zc'); if (q) q.textContent = 'Não foi possível abrir o arquivo: ' + e.message; }
  }

  /* pede motivo (obrigatório) ou só confirma, por cima da janela atual */
  function perguntar(o) {
    A().ur({ title: o.titulo, kick: o.kick, wide: ' ',
      body: '<p style="margin:0 0 12px">' + o.texto + '</p>' + (o.extra || '') + (o.motivo ? '<div class="field"><label for="gcMotivo">Motivo <span class="req">*</span></label><textarea id="gcMotivo" rows="4" placeholder="' + esc(o.dica || '') + '">' + esc(o.valor || '') + '</textarea></div>' : '') + '<div id="gcPergErro"></div>',
      foot: '<button class="btn btn-light" data-subclose="1">Cancelar</button><button class="btn ' + (o.classe || 'btn-primary') + '" id="gcPergOk">' + o.botao + '</button>',
      after: function () {
        if (o.motivo) el('gcMotivo').focus();
        el('gcPergOk').onclick = async function () {
          var m = o.motivo ? el('gcMotivo').value.trim() : '', b = this;
          if (o.motivo && !m) { el('gcMotivo').classList.add('gc-falta'); el('gcMotivo').focus(); return mostrarErro('gcPergErro', 'Informe o motivo.'); }
          var r = await agir(o.acao, Object.assign({}, o.dados, { motivo: m }, o.mais ? o.mais() : {}), b, 'gcPergErro');
          if (r) { A().dr(); o.depois(r); }
        };
      }
    });
  }

  /* ---------- quem lança gastos ---------- */
  var GRUPOS = { abertos: ['rascunho', 'conferencia', 'devolvido'], reprovado: ['devolvido', 'reprovado'] };
  /* a mesma tela em todos os módulos: cada pessoa vê os próprios gastos; a Direção vê os de todos */
  window.zzGcTelaMeus = function () {
    var direcao = meuPerfil('diretoria'), sub = 'Lance o gasto com a foto do comprovante e acompanhe a conferência';
    if (!pronto || dono !== eu().u) return espera('Gastos cartão corporativo', sub);
    return cab('Gastos cartão corporativo', sub, '<button class="btn btn-primary gc-novo" data-gc-novo="GC">+ Novo gasto</button>') + listaGastos('GC', direcao);
  };
  /* tela Reembolso: para todos os perfis, no mesmo modelo */
  window.zzGcTelaReembolso = function () {
    var sub = 'Peça de volta o que você pagou do próprio bolso e acompanhe até o pagamento';
    if (!pronto || dono !== eu().u) return espera('Reembolso', sub);
    return cab('Reembolso', sub, '<button class="btn btn-primary gc-novo" data-gc-novo="RB">+ Novo reembolso</button>') + listaGastos('RB', meuPerfil('diretoria'));
  };
  window.zzGcTelaConfReembolso = function () {
    var sub = 'Ao aprovar, o título a pagar para o colaborador é criado automaticamente';
    if (!pronto || dono !== eu().u) return espera('Conferência reembolso', sub);
    return cab('Conferência reembolso', sub) + abaConferencia('RB');
  };
  /* indicadores, filtros e lista de quem lança; comNome mostra também quem lançou */
  function listaGastos(tp, comNome) {
    var rb = tp === 'RB', filtro = filtroMeus[tp], todos = (comNome ? lista(tp) : meus(tp)).slice().sort(recente).reverse();
    var de = function (f) { return f === 'todos' ? todos : todos.filter(function (g) { return (GRUPOS[f] || [f]).indexOf(sit(g)) >= 0; }); };
    var mes = D.hoje().slice(0, 7), doMes = todos.filter(function (g) { return g.enviado_em && g.situacao !== 'reprovado' && String(g.data).slice(0, 7) === mes; });
    var conf = de('conferencia'), dev = de('devolvido'), vis = de(filtro), pagar = rb ? de('aprovado') : [];
    var linhas = vis.map(function (g) {
      var bt = g.usuario !== eu().u ? '' : g.situacao === 'devolvido' ? '<button class="btn btn-primary btn-sm" data-gc-editar="' + g.id + '">Corrigir</button>' : g.situacao === 'rascunho' ? '<button class="btn btn-primary btn-sm" data-gc-editar="' + g.id + '">' + (rb ? 'Editar' : 'Continuar') + '</button>' + (g.enviado_em ? '' : '<button class="btn btn-light btn-sm" data-gc-excluir="' + g.id + '">Excluir</button>') : '';
      var l = ['<b>' + g.id + '</b>', periodo(g), esc((rb ? g.descricao : g.estabelecimento) || '—') + (comNome ? '<div class="gc-sub">' + esc(g.nome) + '</div>' : '') + (g.motivo && /^(devolvido|reprovado)$/.test(g.situacao) ? '<div class="gc-sub gc-mot">Motivo: ' + esc(g.motivo) + '</div>' : ''), obraHtml(g), '<b class="gc-val">' + (g.valor ? moeda(g.valor) : '—') + '</b>' + marcaDup(g), selo(g), '<div class="gc-ac"><button class="btn btn-light btn-sm" data-gc-ver="' + g.id + '">Ver</button>' + bt + '</div>'];
      return l;
    });
    return '<div class="kpis">' + A().I(rb ? 'Pedido no mês' : 'Lançado no mês', moeda(soma(doMes)), 'compras deste mês já enviadas', '') + A().I('Aguardando conferência', moeda(soma(conf)), plural(conf.length, TIPO[tp].um + ' com o Financeiro', TIPO[tp].um + 's com o Financeiro'), conf.length ? 'k-o' : '') + (rb ? A().I(comNome ? 'A pagar' : 'A receber', moeda(soma(pagar)), pagar.length ? 'aprovado, aguardando pagamento' : 'nada aguardando pagamento', '') : '') + A().I('Reprovados', dev.length, dev.length ? 'corrija e reenvie' : 'nada para corrigir', dev.length ? 'k-r' : '') + '</div>' +
      segs('data-gc-f', filtro, (rb ? [['abertos', 'Em aberto'], ['aprovado', 'Aguardando pagamento'], ['pago', 'Pagos'], ['devolvido', 'Reprovados'], ['todos', 'Todos']] : [['abertos', 'Em aberto'], ['aprovado', 'Aprovados'], ['em_relatorio', 'Em relatório'], ['encerrado', 'Encerrados'], ['reprovado', 'Reprovados'], ['todos', 'Todos']]).map(function (o) { return o.concat(de(o[0]).length); })) +
      '<div class="card">' + (vis.length > 5 ? A().et(rb ? 'Buscar por número, compra ou obra' : 'Buscar por número, estabelecimento ou obra', [], vis.length + ' registro(s)') : '') + tabela(['Número', 'Data', rb ? 'O que foi comprado' : 'Estabelecimento', 'Obra', 'Valor', 'Situação', ''], linhas, comNome || todos.length ? 'Nenhum ' + TIPO[tp].um + ' nesta situação.' : 'Toque em ' + TIPO[tp].novo + ' para lançar o primeiro.') + '</div>' + legenda(rb ? SITB : SIT, 'Legenda de situação');
  }

  /* ---------- Novo gasto / correção ---------- */
  function reduzir(arq) {
    /* foto → JPEG menor, sem perder a leitura: limita a largura do papel (lado menor) e não a altura, para cupom comprido */
    return new Promise(function (ok, erro) {
      var u = URL.createObjectURL(arq), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(u); erro(new Error('Não foi possível ler "' + arq.name + '". Use uma foto JPG ou PNG, ou um PDF.')); };
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 1400 / Math.min(w, h), 5000 / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        (function tenta(q) { c.toBlob(function (b) { if (!b) return erro(new Error('Não foi possível preparar a foto. Tente de novo.')); if (b.size > 900 * 1024 && q > .55) return tenta(q - .12); ok(b); }, 'image/jpeg', q); })(.82);
      };
      im.src = u;
    });
  }
  async function preparar(arq) {
    var pdf = arq.type === 'application/pdf' || /\.pdf$/i.test(arq.name);
    if (!pdf && !/^image\/(jpeg|png)$/.test(arq.type) && !/\.(jpe?g|png)$/i.test(arq.name)) throw new Error('"' + arq.name + '" não é aceito. Use JPG, PNG ou PDF.');
    if (pdf && arq.size > 10 * 1024 * 1024) throw new Error('"' + arq.name + '" passa de 10 MB.');
    if (pdf && (await arq.slice(0, 1024).text()).indexOf('%PDF') < 0) throw new Error('"' + arq.name + '" não é um PDF válido.');
    var b = pdf ? new Blob([await arq.arrayBuffer()], { type: 'application/pdf' }) : await reduzir(arq);
    return { id: D.novoId(), nome: arq.name, tipo: pdf ? 'application/pdf' : 'image/jpeg', tamanho: b.size, blob: b, url: URL.createObjectURL(b) };
  }
  /* usados também em Recursos Humanos > Atestados */
  window.zzGcArquivo = { preparar: preparar, ampliar: ampliar };
  function lerMoeda(t) { var n = String(t).replace(/\D/g, ''); return n ? Number(n) / 100 : 0; }
  function obrasOp(sel) {
    var fechada = function (o) { return /Encerrada|Cancelada/.test(o.status || ''); };
    return '<option value="">Escolha a obra</option><option value="__SEM__"' + (sel === '__SEM__' ? ' selected' : '') + '>Sem obra / uso geral</option>' +
      (db().obras || []).filter(function (o) { return !fechada(o) || o.id === sel; }).map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === sel ? ' selected' : '') + '>' + esc(o.id + ' · ' + (o.cliente || '')) + '</option>'; }).join('');
  }
  async function abrirForm(id, tp) {
    tp = id ? tipo(id) : tp || 'GC'; var rb = tp === 'RB', K = TIPO[tp], idP = id || (rb ? 'novo-reembolso' : '');
    var g = id ? gasto(id) : null; if (id && (!g || !/^(rascunho|devolvido)$/.test(g.situacao))) return;
    var guardado = null, semCopia = false;
    try { guardado = await D.pendente(idP); } catch (e) { semCopia = true; }
    /* a cópia guardada só vale para a mesma versão do gasto */
    if (guardado && g && guardado.desde !== g.desde) guardado = null;
    var comigo = mem.cartoes.filter(function (c) { return c.responsavel === eu().u && c.ativo; });
    var antigos = mem.cartoes.filter(function (c) { return comigo.indexOf(c) < 0 && mem.alocacoes.some(function (a) { return a.cartao === c.id && a.usuario === eu().u; }); });
    var v = guardado ? guardado.campos : g ? { justificativa: g.justificativa, cartao: g.cartao || '', pix: g.pix || '', obra: g.sem_obra ? '__SEM__' : g.obra || '' }
      : { justificativa: '', cartao: comigo.length ? comigo[0].id : '', pix: rb ? (meus('RB').sort(recente).reverse().find(function (x) { return x.pix; }) || { pix: '' }).pix : '', obra: '' };
    /* cada compra do formulário; k diferencia os campos de cada uma na tela (a primeira não tem sufixo) */
    var nk = 0, novoItem = function (x) { x = x || { valor: 0, data: D.hoje(), descricao: '', estabelecimento: '', categoria: '', comps: [] }; return { k: nk++ ? '_' + nk : '', v: x, comps: x.comps.map(function (c) { return c.blob ? Object.assign({}, c, { url: URL.createObjectURL(c.blob) }) : c; }) }; };
    var itens = (guardado ? guardado.itens || [Object.assign({}, guardado.campos, { comps: guardado.comps })] : g ? itensDe(g).map(function (x) { return { valor: x.valor || 0, data: x.data || '', descricao: x.descricao || '', estabelecimento: x.estabelecimento || '', categoria: x.categoria || '', comps: x.comprovantes, conferencia: x.conferencia }; }) : [undefined]).map(novoItem), ativo = itens[0];
    var chave = (guardado && guardado.chave) || D.novoId(), enviando = false, vivo = true, mexeu = !!guardado, lendo = 0;
    var toque = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    var op = function (lista, sel, vazio) { return '<option value="">' + vazio + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
    var campo = function (idc, rot, html, cls) { return '<div class="field' + (cls ? ' ' + cls : '') + '" data-gc-campo="' + idc + '"><label for="' + idc + '">' + rot + ' <span class="req">*</span></label>' + html + '</div>'; };
    var blocoFotos = function (k) {
      return '<div data-gc-campo="gcFotos' + k + '" class="field"><label>Foto do comprovante <span class="req">*</span></label><div id="gcFotos' + k + '" class="gc-fotos"></div><div class="gc-fbt">' +
        (toque ? '<label class="btn btn-primary">Tirar foto<input type="file" accept="image/*" capture="environment" id="gcCam' + k + '" hidden></label>' : '') +
        '<label class="btn ' + (toque ? 'btn-light' : 'btn-primary') + '">' + (toque ? 'Galeria ou PDF' : 'Anexar arquivo') + '<input type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" multiple id="gcArq' + k + '" hidden></label><button type="button" class="btn btn-light" id="gcColar' + k + '">Colar imagem</button></div><input type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" id="gcTroca' + k + '" hidden><div class="hint">JPG, PNG ou PDF. ' + (rb ? 'Cupom e comprovante da maquininha da mesma compra vão juntos.' : 'Pode incluir mais de um.') + (toque ? '' : ' Também dá para copiar o print ou o arquivo e apertar Ctrl+V nesta janela.') + '</div></div>';
    };
    var camposItem = function (it) {
      var k = it.k, x = it.v;
      return campo('gcValor' + k, 'Valor (R$)', '<input id="gcValor' + k + '" inputmode="numeric" autocomplete="off" placeholder="0,00" value="' + (x.valor ? moeda(x.valor).slice(3) : '') + '">') +
        campo('gcData' + k, 'Data da compra', '<input id="gcData' + k + '" type="date" max="' + D.hoje() + '" value="' + esc(x.data) + '">') +
        (rb ? campo('gcDesc' + k, 'O que foi comprado', '<input id="gcDesc' + k + '" autocomplete="off" maxlength="300" placeholder="Ex.: 2 discos de corte e 1 par de luvas" value="' + esc(x.descricao) + '">', 'full') : '') +
        (rb ? '' : campo('gcEstab' + k, 'Estabelecimento', '<input id="gcEstab' + k + '" autocomplete="off" maxlength="200" placeholder="Ex.: Posto Central" value="' + esc(x.estabelecimento) + '">')) +
        campo('gcCat' + k, 'Categoria', '<select id="gcCat' + k + '">' + op(D.CATEGORIAS.map(function (c) { return [c, c]; }), x.categoria, 'Escolha a categoria') + '</select>', rb ? 'full' : '') + '<div class="full gc-dupf" id="gcDup' + k + '" role="status"></div>';
    };
    /* no reembolso só um item fica aberto; os outros aparecem como linha da lista (gc-linha) e o formulário deles fica escondido */
    var cartaoItem = function (it) { return '<section class="gc-compra" data-gc-item="' + it.k + '"><div class="gc-linha" hidden></div><div class="gc-corpo"><div class="gc-ctop"><h4></h4><button type="button" class="btn btn-light btn-sm" data-gc-tira-item="1">Remover item</button></div>' + (it.v.conferencia && !it.v.conferencia.ok ? '<div class="note d" style="margin-bottom:12px"><b>Não conforme:</b> ' + esc(it.v.conferencia.motivo) + '</div>' : '') + blocoFotos(it.k) + '<div class="fg gc-fg">' + camposItem(it) + '</div><button type="button" class="btn gc-conc" data-gc-concluir="1">Concluir item</button></div></section>'; };
    janela({
      title: g ? (g.situacao === 'devolvido' ? 'Corrigir ' : rb ? 'Editar ' : 'Continuar ') + K.um + ' ' + g.id : K.novo, kick: K.tela, sub: g ? rotulo(g) : 'O número ' + tp + ' é gerado ao salvar', wide: 'w gc-form',
      body: (g && g.motivo ? '<div class="note d" style="margin-bottom:12px"><b>O Financeiro reprovou:</b> ' + esc(g.motivo).replace(/\n/g, '<br>') + '</div>' : '') +
        (guardado ? '<div class="note i gc-recup"><span>Recuperamos o que você tinha digitado e ainda não estava salvo.</span><button type="button" class="btn btn-light btn-sm" id="gcZerar">Descartar e recomeçar</button></div>' : '') +
        (rb || comigo.length || antigos.length ? '' : '<div class="note w" style="margin-bottom:12px">Nenhum cartão está com você no sistema. ' + (podeFin() ? 'Registre a entrega em Financeiro, Cadastro de cartões.' : 'Peça ao Financeiro para registrar a entrega do cartão.') + ' Enquanto isso, salve como rascunho.</div>') +
        (rb ? '<div id="gcItens">' + itens.map(cartaoItem).join('') + '</div><div class="gc-mais"><button type="button" class="btn btn-light" id="gcMais">+ Adicionar item</button><div id="gcTotal"></div></div><div class="fg gc-fg">' : blocoFotos('') + '<div class="fg gc-fg">' + camposItem(itens[0])) +
        (rb ? '' : campo('gcCartao', 'Cartão utilizado', '<select id="gcCartao">' + op(comigo.map(function (c) { return [c.id, nomeCartao(c.id)]; }).concat(antigos.map(function (c) { return [c.id, nomeCartao(c.id) + ' (já devolvido)']; })), v.cartao, 'Escolha o cartão') + '</select>')) +
        '<div class="field" data-gc-campo="gcObra"><label for="gcObraBtn">Obra <span class="req">*</span></label><div><button type="button" class="zz-obra-btn" id="gcObraBtn" data-obrabusca="1" aria-haspopup="listbox"><span></span></button><select hidden id="gcObra">' + obrasOp(v.obra) + '</select></div>' + (rb ? '<div class="hint" id="gcObraEsc"></div>' : '') + '</div>' +
        (rb ? campo('gcPix', 'Chave Pix para receber', '<input id="gcPix" autocomplete="off" maxlength="120" placeholder="CPF, celular, e-mail ou chave aleatória" value="' + esc(v.pix) + '">') : '') +
        campo('gcJust', 'Justificativa', '<textarea id="gcJust" rows="3" maxlength="2000" placeholder="Para que foi a compra">' + esc(v.justificativa) + '</textarea>', 'full') + '</div><div id="gcErro"></div>',
      foot: '<button class="btn btn-light" id="gcRasc">Salvar como rascunho</button><button class="btn btn-primary" id="gcEnviar">Enviar ao Financeiro</button>',
      after: function () {
        var raiz = el('gcJust').closest('.modal');
        var ler = function () { return { justificativa: el('gcJust').value, cartao: rb ? '' : el('gcCartao').value, pix: rb ? el('gcPix').value : '', obra: el('gcObra').value }; };
        var lerItem = function (it) { var k = it.k; return { valor: lerMoeda(el('gcValor' + k).value), data: el('gcData' + k).value, descricao: rb ? el('gcDesc' + k).value : '', estabelecimento: rb ? '' : el('gcEstab' + k).value, categoria: el('gcCat' + k).value }; };
        var quantos = function () { return itens.reduce(function (n, it) { return n + it.comps.length; }, 0); };
        var guardar = function () {
          /* cópia no aparelho a cada mudança: não se perde com F5, queda de internet ou se o celular fechar o navegador ao abrir a câmera */
          if (!raiz.isConnected && !vivo) return Promise.resolve(); mexeu = true;
          return D.guardarPendente(idP, { campos: ler(), chave: chave, desde: g && g.desde, itens: itens.map(function (it) { return Object.assign(lerItem(it), { conferencia: it.v.conferencia, comps: it.comps.map(function (c) { var x = Object.assign({}, c); delete x.url; return x; }) }); }) })
            .catch(function () { if (!semCopia) { semCopia = true; mostrarErro('gcErro', 'Este aparelho está sem espaço para guardar uma cópia do que você digitou. Não feche esta janela antes de salvar.'); } });
        };
        var t = null, depois = function () { clearTimeout(t); t = setTimeout(function () { if (vivo) guardar(); }, 300); };
        var limpaCampo = function (e) { var c = e.target.closest('[data-gc-campo]'); if (c) c.classList.remove('gc-falta'); };
        var fotos = function (it) {
          el('gcFotos' + it.k).innerHTML = it.comps.map(function (c, i) {
            return '<div class="gc-foto"><button type="button" class="gc-mini" data-foto="' + i + '" aria-label="Ampliar ' + esc(c.nome) + '"' + (c.blob ? '' : ' data-gc-arq="' + esc(c.caminho) + '"') + '>' + (c.tipo === 'application/pdf' ? '<b>PDF</b>' : c.blob ? '<img src="' + c.url + '" alt="">' : '') + '</button><div class="gc-fn">' + esc(c.nome) + '</div><div class="gc-fa"><button type="button" class="btn btn-light btn-sm" data-foto-trocar="' + i + '">Trocar</button><button type="button" class="btn btn-light btn-sm" data-foto-tirar="' + i + '">Remover</button></div></div>';
          }).join(''); hidratar(el('gcFotos' + it.k));
        };
        var escolhidos = function (inp) { var l = [].slice.call(inp.files || []); inp.value = ''; return l; };
        var receber = async function (it, arqs, onde) {
          var comps = it.comps;
          if (!arqs.length || enviando) return;
          el('gcErro').innerHTML = ''; lendo++;
          for (var k = 0; k < arqs.length; k++) {
            try { if (onde < 0 && quantos() >= (rb ? 40 : 20)) throw new Error('São no máximo ' + (rb ? 40 : 20) + ' comprovantes por ' + K.um + '.'); var c = await preparar(arqs[k]); if (!raiz.isConnected) { lendo--; return; } if (onde >= 0) comps[onde] = c; else comps.push(c); } catch (e) { mostrarErro('gcErro', e.message); }
          }
          lendo--; if (itens.indexOf(it) < 0) return; el('gcFotos' + it.k).closest('.field').classList.remove('gc-falta'); fotos(it); guardar();
        };
        /* colar: Ctrl+V na janela (print ou arquivo copiado) ou o botão */
        var colado = function (f) { return new File([f], 'imagem-colada-' + D.hoje() + '-' + String(Date.now()).slice(-6) + (f.type === 'image/jpeg' ? '.jpg' : '.png'), { type: f.type }); };
        var colar = function (e) {
          if (!raiz.isConnected) return document.removeEventListener('paste', colar);
          var arqs = [].slice.call((e.clipboardData && e.clipboardData.items) || []).filter(function (i) { return i.kind === 'file'; }).map(function (i) { return i.getAsFile(); }).filter(Boolean);
          if (!arqs.length || (e.target.closest && e.target.closest('textarea,input') && e.clipboardData.getData('text/plain'))) return;
          e.preventDefault(); if (!ativo) novo(); receber(ativo, arqs.map(function (f) { return /^image\.\w+$/i.test(f.name) ? colado(f) : f; }), -1);
        };
        document.addEventListener('paste', colar);
        var colarBotao = async function (it) {
          var its; el('gcErro').innerHTML = '';
          if (!navigator.clipboard || !navigator.clipboard.read) return mostrarErro('gcErro', 'Este navegador não deixa o botão ler a imagem copiada. ' + (toque ? 'Escolha a foto pelo botão Galeria ou PDF.' : 'Use Ctrl+V.'));
          try { its = await navigator.clipboard.read(); } catch (e) { return mostrarErro('gcErro', 'O navegador não liberou a leitura da imagem copiada. ' + (toque ? 'Permita colar quando ele perguntar, ou escolha a foto pelo botão Galeria ou PDF.' : 'Use Ctrl+V.')); }
          for (var k = 0; k < its.length; k++) { var tp1 = its[k].types.find(function (x) { return /^image\/(png|jpeg)$/.test(x); }); if (tp1) return receber(it, [colado(await its[k].getType(tp1))], -1); }
          mostrarErro('gcErro', 'Não há imagem copiada. Copie o print ou a foto e tente de novo.' + (toque ? '' : ' Para arquivo copiado do computador, use Ctrl+V.'));
        };
        /* duplicidade: avisa enquanto a pessoa digita e de novo ao enviar */
        var tDup = null, voltaDup = 0, aceito = '';
        var checarDup = async function () {
          var minha = ++voltaDup, its = itens.slice(), xs = its.map(lerItem), rep = repetidos(xs), achou = [];
          try { achou = await D.duplicados(xs.map(function (x) { return { valor: x.valor || null, data: x.data || null }; }), g ? g.id : ''); } catch (e) { }
          if (minha !== voltaDup || !raiz.isConnected) return null;
          var txts = its.map(function (it, i) {
            var p = lista1(achou.filter(function (h) { return h.i === i; }).map(txtFora).concat(rep.filter(function (q) { return q[1] === i + 1; }).map(function (q) { return 'item ' + q[0]; }))), o = el('gcDup' + it.k);
            if (o) o.innerHTML = p ? '<div class="note w"><b>Possível duplicidade:</b> mesma data e mesmo valor em: ' + p + '.</div>' : '';
            it.dup = p; return p && xs[i].data + '|' + xs[i].valor + '|' + p;
          }).filter(Boolean);
          numerar(); if (txts.join() !== aceito) { aceito = ''; el('gcEnviar').textContent = 'Enviar ao Financeiro'; }
          return txts;
        };
        var verDup = function () { clearTimeout(tDup); tDup = setTimeout(function () { if (!enviando) checarDup(); }, 500); };
        /* liga os botões e campos de uma compra */
        var ligar = function (it) {
          var k = it.k, trocar = -1;
          [el('gcCam' + k), el('gcArq' + k)].forEach(function (i) { if (i) i.onchange = function () { receber(it, escolhidos(i), -1); }; });
          el('gcTroca' + k).onchange = function () { receber(it, escolhidos(this), trocar); };
          el('gcColar' + k).onclick = function () { colarBotao(it); };
          el('gcFotos' + k).onclick = function (e) {
            var b = e.target.closest('button'); if (!b || enviando) return;
            if (b.dataset.foto) ampliar(it.comps, +b.dataset.foto);
            else if (b.dataset.fotoTrocar) { trocar = +b.dataset.fotoTrocar; el('gcTroca' + k).click(); }
            else { it.comps.splice(+b.dataset.fotoTirar, 1); fotos(it); guardar(); }
          };
          el('gcValor' + k).oninput = function () { var n = lerMoeda(this.value); this.value = n ? moeda(n).slice(3) : ''; numerar(); };
          ['gcValor', 'gcData'].forEach(function (i) { el(i + k).addEventListener('input', verDup); });
          fotos(it);
        };
        /* o que falta em uma compra: [campo, nome] */
        var faltas = function (it) {
          var x = lerItem(it);
          return [['gcFotos', 'foto do comprovante', !it.comps.length], ['gcValor', 'valor', !x.valor], ['gcData', 'data da compra', !x.data], ['gcDesc', 'o que foi comprado', rb && !x.descricao.trim()], ['gcEstab', 'estabelecimento', !rb && !x.estabelecimento.trim()], ['gcCat', 'categoria', !x.categoria]].filter(function (f) { return f[2]; });
        };
        var vazio = function (it) { var x = lerItem(it); return !it.comps.length && !x.valor && !x.descricao.trim() && !x.categoria; };
        var secao = function (it) { return raiz.querySelector('[data-gc-item="' + it.k + '"]'); };
        /* lista, números e total; ativo é o item aberto, que também recebe o Ctrl+V (nenhum = só a lista) */
        var numerar = function () {
          if (!rb) return; var varios = itens.length > 1, cheios = itens.filter(function (it) { return !vazio(it); });
          itens.forEach(function (it, i) {
            var c = secao(it), l = c.querySelector('.gc-linha'), aberto = it === ativo;
            c.querySelector('h4').textContent = varios && vazio(it) ? 'Novo item' : 'Item ' + (i + 1); c.querySelector('.gc-ctop [data-gc-tira-item]').hidden = !varios;
            c.classList.toggle('ativo', varios && aberto); c.classList.toggle('fechado', !aberto); c.querySelector('.gc-corpo').hidden = !aberto; l.hidden = aberto;
            if (aberto) return;
            var x = lerItem(it), f = faltas(it), c0 = it.comps[0], h = '<div class="gc-mini"' + (c0 && !c0.blob ? ' data-gc-arq="' + esc(c0.caminho) + '"' : '') + '>' + (!c0 ? '' : c0.tipo === 'application/pdf' ? '<b>PDF</b>' : c0.blob ? '<img src="' + c0.url + '" alt="">' : '') + '</div>' +
              '<div class="gc-it"><b>' + (i + 1) + '. ' + esc(x.descricao.trim() || 'Sem descrição') + '</b><small>' + br(x.data) + (x.categoria ? ' · ' + esc(x.categoria) : '') + (it.comps.length > 1 ? ' · ' + it.comps.length + ' comprovantes' : '') + '</small>' + (f.length ? '<div class="gc-sub gc-mot">Falta: ' + f.map(function (y) { return y[1]; }).join(', ') + '</div>' : '') + (it.v.conferencia ? seloMarca(it.v) : '') + (it.dup ? '<div class="gc-sub gc-dup">Possível duplicidade: ' + it.dup + '</div>' : '') + '</div>' +
              '<b class="gc-val">' + (x.valor ? moeda(x.valor) : '—') + '</b><div class="gc-ac"><button type="button" class="btn btn-light btn-sm" data-gc-abre-item="1">Editar</button>' + (varios ? '<button type="button" class="btn btn-light btn-sm" data-gc-tira-item="1">Remover</button>' : '') + '</div>';
            if (l.dataset.h !== h) { l.dataset.h = h; l.innerHTML = h; hidratar(l); }
          });
          el('gcTotal').innerHTML = cheios.length > 1 ? cheios.length + ' itens · Total <b>' + moeda(soma(cheios.map(lerItem))) + '</b>' : '';
        };
        var tirar = function (it) { itens.splice(itens.indexOf(it), 1); secao(it).remove(); if (ativo === it) ativo = null; };
        /* item em branco não conta: some quando há outro preenchido */
        var limparVazios = function (menos) { itens.slice().forEach(function (it) { if (it !== menos && itens.length > 1 && vazio(it)) tirar(it); }); };
        var abrirItem = function (it) { limparVazios(it); ativo = it; numerar(); };
        var novo = function () {
          if (itens.length >= 40) { ativo = null; numerar(); mostrarErro('gcErro', 'São no máximo 40 itens por reembolso.'); return; }
          var it = novoItem(); itens.push(it); el('gcItens').insertAdjacentHTML('beforeend', cartaoItem(it)); ligar(it); abrirItem(it); guardar();
          rolar(secao(it), true); if (!toque) el('gcValor' + it.k).focus({ preventScroll: true });
        };
        if (rb) {
          /* leva o item aberto para a lista; se faltar algo, avisa e mantém aberto */
          var concluir = function (it) {
            if (lendo) { mostrarErro('gcErro', 'Aguarde a foto terminar de carregar.'); return false; }
            el('gcErro').innerHTML = ''; var c = secao(it), f = faltas(it), futura = lerItem(it).data > D.hoje();
            if (futura) f.push(['gcData']);
            c.querySelectorAll('.gc-falta').forEach(function (x) { x.classList.remove('gc-falta'); });
            f.forEach(function (y) { c.querySelector('[data-gc-campo="' + y[0] + it.k + '"]').classList.add('gc-falta'); });
            if (f.length) { avisar(futura ? 'A data da compra não pode ser futura.' : 'Para concluir o item, falta: ' + f.map(function (y) { return y[1]; }).join(', ') + '.'); rolar(c.querySelector('.gc-falta'), true); return false; }
            ativo = null; numerar(); guardar(); rolar(c); return true;
          };
          el('gcMais').onclick = function () { if (!enviando && (!ativo || vazio(ativo) || concluir(ativo))) novo(); };
          el('gcItens').addEventListener('click', function (e) {
            var b = e.target.closest('button'), c = b && b.closest('[data-gc-item]'); if (!c || enviando) return;
            var it = itens.find(function (x) { return x.k === c.dataset.gcItem; });
            if (b.dataset.gcAbreItem) { abrirItem(it); rolar(secao(it), true); }
            else if (b.dataset.gcConcluir) concluir(it);
            else if (b.dataset.gcTiraItem && itens.length > 1) {
              /* item já preenchido pede um segundo toque */
              if (!vazio(it) && !b.dataset.certeza) { var rot = b.textContent; b.dataset.certeza = '1'; b.textContent = 'Toque de novo para remover'; setTimeout(function () { delete b.dataset.certeza; b.textContent = rot; }, 4000); return; }
              tirar(it); numerar(); verDup(); guardar();
            }
          });
          /* ao reabrir, os itens completos vêm como lista; com um item só, ele já vem aberto */
          limparVazios(); ativo = itens.length === 1 ? itens[0] : itens.find(function (it) { return faltas(it).length; }) || null;
        }
        itens.forEach(ligar); numerar(); verDup();
        var obraTxt = function () { var o = el('gcObra').selectedOptions[0]; el('gcObraBtn').querySelector('span').textContent = o ? o.textContent : 'Escolha a obra'; if (rb) el('gcObraEsc').textContent = escopoObra(el('gcObra').value); };
        el('gcObra').addEventListener('change', obraTxt); obraTxt();
        raiz.addEventListener('input', function (e) { limpaCampo(e); depois(); }); raiz.addEventListener('change', function (e) { if (e.target.type === 'file') return; limpaCampo(e); depois(); });
        if (el('gcZerar')) el('gcZerar').onclick = async function () { vivo = false; clearTimeout(t); await D.limparPendente(idP).catch(function () { }); abrirForm(id, tp); };
        var salvar = async function (enviar) {
          if (enviando) return; if (lendo) return mostrarErro('gcErro', 'Aguarde a foto terminar de carregar.');
          if (rb) { limparVazios(); numerar(); }
          var c = ler(), xs = itens.map(lerItem), falta = [];
          var marca = function (idc) { raiz.querySelector('[data-gc-campo="' + idc + '"]').classList.add('gc-falta'); };
          el('gcErro').innerHTML = ''; raiz.querySelectorAll('.gc-falta').forEach(function (x) { x.classList.remove('gc-falta'); });
          var futura = xs.findIndex(function (x) { return x.data && x.data > D.hoje(); });
          if (futura >= 0) { if (rb) abrirItem(itens[futura]); marca('gcData' + itens[futura].k); return mostrarErro('gcErro', 'A data da compra não pode ser futura.'); }
          if (enviar) {
            var ver = function (f, k, n) { if (f[2]) { falta.push(f[1] + n); marca(f[0] + k); } };
            var ruim = null;
            itens.forEach(function (it, i) { faltas(it).forEach(function (f) { ruim = ruim || it; ver(f, it.k, xs.length > 1 ? ' (item ' + (i + 1) + ')' : ''); }); });
            if (rb && ruim) abrirItem(ruim);
            [['gcCartao', 'cartão utilizado', !rb && !c.cartao], ['gcObra', 'obra', !c.obra], ['gcPix', 'chave Pix', rb && !c.pix.trim()], ['gcJust', 'justificativa', !c.justificativa.trim()]].forEach(function (f) { ver(f, '', ''); });
            if (falta.length) { mostrarErro('gcErro', 'Falta preencher: ' + falta.join(', ') + '.'); return rolar(raiz.querySelector('.gc-falta'), true); }
          }
          if (enviar) {
            enviando = true; clearTimeout(tDup); var dup = await checarDup(); enviando = false; if (!raiz.isConnected) return;
            if (dup && dup.length && dup.join() !== aceito) {
              aceito = dup.join(); el('gcEnviar').textContent = 'Enviar mesmo assim';
              el('gcErro').innerHTML = '<div class="note w" role="alert"><b>Possível duplicidade.</b> Já existe lançamento com a mesma data e o mesmo valor. Confira antes de enviar; se for outra compra, toque em Enviar mesmo assim.</div>';
              return rolar(el('gcErro'));
            }
          }
          enviando = true; clearTimeout(t); var bts = [el('gcRasc'), el('gcEnviar')], b = enviar ? bts[1] : bts[0], rot = b.textContent; bts.forEach(function (x) { x.disabled = true; }); b.textContent = enviar ? 'Enviando…' : 'Salvando…';
          var volta = function (m) { enviando = false; if (!raiz.isConnected) return avisar(esc(m)); bts.forEach(function (x) { x.disabled = false; }); b.textContent = rot; mostrarErro('gcErro', 'Não foi salvo: ' + m + ' O que você digitou continua aqui. Tente de novo.'); };
          await guardar();
          var comps = itens.reduce(function (l, it) { return l.concat(it.comps); }, []);
          try { for (var k = 0; k < comps.length; k++) if (!comps[k].caminho) comps[k].caminho = await D.subir(comps[k]); } catch (e) { return volta(e.message); }
          var anexos = function (l) { return l.map(function (x) { return { id: x.id, nome: x.nome, tipo: x.tipo, tamanho: x.tamanho, caminho: x.caminho }; }); };
          var dados = { id: g ? g.id : '', chave: chave, enviar: enviar, justificativa: c.justificativa, sem_obra: c.obra === '__SEM__', obra: c.obra === '__SEM__' ? '' : c.obra };
          var compras = xs.map(function (x, i) { return Object.assign(x, { valor: x.valor || '', comprovantes: anexos(itens[i].comps) }); });
          Object.assign(dados, rb ? { pix: c.pix, itens: compras } : Object.assign({ cartao: c.cartao }, compras[0]));
          var r; try { r = await D.acao(K.acao + '_salvar', dados); } catch (e) { return volta(e.message); }
          vivo = false; await D.limparPendente(idP).catch(function () { });
          /* fotos retiradas de um rascunho nunca enviado saem do armazenamento; depois do envio ficam guardadas */
          if (g && !g.enviado_em) g.comprovantes.forEach(function (x) { if (!comps.some(function (y) { return y.caminho === x.caminho; })) Promise.resolve(D.apagar(x.caminho)).catch(function () { }); });
          try { while (carregando) await carregando; await carregar(); } catch (e) { }
          fim(enviar ? '<b>' + r.id + ' enviado ao Financeiro.</b>' : '<b>' + r.id + ' salvo como rascunho.</b>');
        };
        el('gcRasc').onclick = function () { salvar(false); }; el('gcEnviar').onclick = function () { salvar(true); };
      }
    });
  }

  /* ---------- gasto aberto ---------- */
  /* mesma data e mesmo valor em qualquer gasto no cartão ou reembolso já enviado e não reprovado. É só alerta: não bloqueia nada */
  function duplicados(g) {
    if (g.situacao === 'reprovado') return [];
    return mem.gastos.concat(mem.reembolsos).filter(function (x) { return x.id !== g.id && x.enviado_em && x.situacao !== 'reprovado' && itensDe(x).some(function (a) { return a.valor && a.data && itensDe(g).some(function (b) { return a.data === b.data && Number(a.valor) === Number(b.valor); }); }); });
  }
  /* dentro da mesma solicitação */
  function repetidos(its) { var v = {}, l = []; its.forEach(function (x, i) { if (!x.valor || !x.data) return; var k = x.data + '|' + Number(x.valor); if (v[k]) l.push([v[k], i + 1]); else v[k] = i + 1; }); return l; }
  function txtRepetidos(l) { return l.map(function (p) { return 'os itens ' + p[0] + ' e ' + p[1] + ' têm a mesma data e o mesmo valor'; }).join('; '); }
  function nomeDup(d) { return d.map(function (x) { return x.id + ' (' + [!ree(x) && x.estabelecimento, x.nome].filter(Boolean).map(esc).join(', ') + ')'; }).join(', '); }
  function marcaDup(g) { return duplicados(g).length || repetidos(itensDe(g)).length ? '<div class="gc-sub gc-dup">Possível duplicidade</div>' : ''; }
  /* o que o banco achou nos lançamentos de outras pessoas, sem dizer de quem é */
  function txtFora(h) { return h.id ? h.id : 'um ' + (h.tipo === 'RB' ? 'reembolso' : 'gasto no cartão') + ' de outra pessoa'; }
  function lista1(l) { return l.filter(function (x, i) { return l.indexOf(x) === i; }).join(', '); }
  function avisoDup(g) {
    var d = duplicados(g), q = repetidos(itensDe(g)), p = [];
    if (q.length) p.push(txtRepetidos(q)); if (d.length) p.push('mesma data e mesmo valor de ' + nomeDup(d));
    return '<div id="gcDupVer">' + (p.length ? '<div class="note w" style="margin-bottom:12px"><b>Possível duplicidade:</b> ' + p.join('; ') + '. É só um alerta.</div>' : '') + '</div>';
  }
  /* quem lança só enxerga os próprios; o banco responde se há igual de outra pessoa */
  function dupDeOutros(g) {
    if (podeFin() || g.situacao === 'reprovado') return;
    D.duplicados(itensDe(g).map(function (x) { return { valor: x.valor, data: x.data }; }), g.id).then(function (l) {
      var o = el('gcDupVer'), f = l.filter(function (h) { return !h.id; });
      if (o && f.length) o.insertAdjacentHTML('beforeend', '<div class="note w" style="margin-bottom:12px"><b>Possível duplicidade:</b> mesma data e mesmo valor de ' + lista1(f.map(txtFora)) + '. É só um alerta.</div>');
    }, function () { });
  }
  /* conferência item por item: o que o conferente marcou fica guardado até ele decidir; só vai para o banco junto com a decisão */
  var marcando = {};
  function marcas(g) { var m = marcando[g.id]; return m && m.desde === g.desde ? m.l : (marcando[g.id] = { desde: g.desde, l: itensDe(g).map(function () { return null; }) }).l; }
  function naoConformes(g) { return marcas(g).map(function (m, i) { return m && !m.ok ? i : -1; }).filter(function (i) { return i >= 0; }); }
  function marcar(id, i, ok) {
    var g = gasto(id), l = g && marcas(g), c = document.querySelector('[data-gc-marca-item="' + i + '"]'); if (!c) return;
    l[i] = l[i] && l[i].ok === ok ? null : { ok: ok, motivo: l[i] ? l[i].motivo : '' }; c.innerHTML = campoMarca(g, i); c.closest('.gc-item').classList.toggle('questao', !!l[i] && !l[i].ok); el('gcMarcados').textContent = contaMarcas(g); var ba = document.querySelector('#modalRoot [data-gc-dec^="aprovar|"]'); if (ba) ba.disabled = !podeAprovar(g);
    if (l[i] && !ok) c.querySelector('textarea').focus();
  }
  function contaMarcas(g) { var l = marcas(g); var n = naoConformes(g).length; return l.filter(Boolean).length + ' de ' + l.length + ' conferidos' + (n ? ' · ' + plural(n, 'não conforme', 'não conformes') : ''); }
  /* com checklist, Aprovar só habilita quando todos os itens estão conformes */
  function podeAprovar(g) { return !ree(g) || itensDe(g).length < 2 || marcas(g).every(function (m) { return m && m.ok; }); }
  function campoMarca(g, i) {
    var m = marcas(g)[i], bt = function (ok, rot) { return '<button type="button" role="checkbox" class="gc-ck' + (m && m.ok === ok ? ok ? ' sim' : ' nao' : '') + '" aria-checked="' + !!(m && m.ok === ok) + '" data-gc-marca="' + g.id + '|' + i + '|' + (ok ? 1 : 0) + '"><i>' + (m && m.ok === ok ? ok ? '✓' : '✕' : '') + '</i>' + rot + '</button>'; };
    return '<div class="gc-mbt">' + bt(true, 'Conforme') + bt(false, 'Não conforme') + '</div>' + (m && !m.ok ? '<div class="field"><label for="gcMarca' + i + '">Por que não está conforme <span class="req">*</span></label><textarea id="gcMarca' + i + '" data-gc-marca-mot="' + g.id + '|' + i + '" rows="2" maxlength="500" placeholder="Ex.: a foto não mostra o valor">' + esc(m.motivo) + '</textarea></div>' : '');
  }
  function seloMarca(x) { var c = x.conferencia; return c ? '<div class="gc-sub ' + (c.ok ? 'gc-conf-ok">Conforme' : 'gc-mot"><b>Não conforme:</b> ' + esc(c.motivo)) + '</div>' : ''; }
  document.addEventListener('input', function (e) { var k = e.target.dataset && e.target.dataset.gcMarcaMot; if (!k) return; k = k.split('|'); marcando[k[0]].l[+k[1]].motivo = e.target.value; e.target.classList.remove('gc-falta'); });
  function verGasto(id) {
    var g = gasto(id); if (!g) return;
    var rb = ree(g), K = TIPO[tipo(g)], meu = g.usuario === eu().u, conf = podeFin() && !meu && g.situacao === 'conferencia', solto = !rb && podeFin() && !meu && g.situacao === 'aprovado';
    var edita = rb && meu && /^(rascunho|devolvido)$/.test(g.situacao);
    var c0 = g.comprovantes[0], its = itensDe(g), varios = its.length > 1, de = 0;
    janela({
      title: g.id + (varios ? ' · ' + its.length + ' itens' : !rb && g.estabelecimento ? ' · ' + g.estabelecimento : ''), kick: K.tela, sub: 'Lançado por ' + g.nome, wide: 'xw',
      body: avisoDup(g) + (g.motivo ? '<div class="note d" style="margin-bottom:12px"><b>Motivo:</b> ' + esc(g.motivo).replace(/\n/g, '<br>') + '</div>' : '') +
        (podeFin() && meu && g.situacao === 'conferencia' ? '<div class="note w" style="margin-bottom:12px">Este ' + K.um + ' foi lançado por você. Outra pessoa do Financeiro ou da Direção precisa conferir.</div>' : '') +
        (varios ? '<div><div>' : '<div class="gc-dupla"><div class="gc-lado">' + (c0 ? '<button type="button" class="gc-grande" data-gc-zoom="' + g.id + '|0"' + (c0.tipo === 'application/pdf' ? '>' + 'Comprovante em PDF<br><b>Clique para abrir</b>' : ' data-gc-arq="' + esc(c0.caminho) + '">') + '</button>' + (g.comprovantes.length > 1 ? miniaturas(g) : '') + '<div class="xs muted">Clique no comprovante para ampliar</div>' : '<div class="empty">Sem comprovante</div>') + '</div><div>') +
        '<div class="gc-topo"><div class="gc-total">' + (g.valor ? moeda(g.valor) : 'Sem valor') + '</div>' + selo(g) + '</div>' + (varios ? '<div class="sec"><h4>' + its.length + ' itens' + (conf && rb ? '<span id="gcMarcados">' + contaMarcas(g) + '</span>' : '') + '</h4>' + its.map(function (x, i) {
          var m = miniaturas(g, x.comprovantes, de); de += x.comprovantes.length;
          return '<div class="gc-item rel' + (rb && (conf ? naoConformes(g).indexOf(i) >= 0 : x.conferencia && !x.conferencia.ok) ? ' questao' : '') + '">' + m + '<div class="gc-it"><b>' + (i + 1) + '. ' + esc(x.descricao || '—') + '</b><small>' + br(x.data) + ' · ' + esc(x.categoria || '—') + '</small>' + (conf ? '' : seloMarca(x)) + '</div><b class="gc-val">' + (x.valor ? moeda(x.valor) : '—') + '</b>' + (conf ? '<div class="gc-marca" data-gc-marca-item="' + i + '">' + campoMarca(g, i) + '</div>' : '') + '</div>';
        }).join('') + '<div class="xs muted">Clique no comprovante para ampliar</div></div>' : '') + '<div class="dl">' +
        (varios ? '' : (rb ? dado('O que foi comprado', esc(g.descricao || '—'), 'full') : '') + dado('Data da compra', br(g.data)) + dado('Categoria', esc(g.categoria || '—')) + (rb ? '' : dado('Estabelecimento', esc(g.estabelecimento || '—')))) + (rb ? dado('Chave Pix', esc(g.pix || '—'), varios ? 'full' : '') : dado('Cartão', esc(g.cartao ? nomeCartao(g.cartao) : '—'))) + dado('Obra', obraHtml(g), 'full') + (!rb && /^(aprovado|em_relatorio|encerrado)$/.test(g.situacao) ? dado('Objeto de custo', esc(g.objeto ? window.zzObjNome(g.objeto) : '—') + (podeFin() ? ' <button type="button" class="btn btn-light btn-sm" data-gc-objeto="' + g.id + '">Trocar</button>' : ''), 'full') : '') + dado('Justificativa', esc(g.justificativa || '—').replace(/\n/g, '<br>'), 'full') +
        dado('Lançado por', esc(g.nome)) + dado('Enviado em', quando(g.enviado_em)) + dado('Conferido por', esc(g.conferido_nome || '—')) + (rb ? dado('Título a pagar', !g.titulo ? '—' : podeFin() && titulo(g) ? '<button type="button" class="btn btn-light btn-sm" data-gc-tit="' + esc(g.titulo) + '">Abrir ' + esc(g.titulo) + '</button>' : esc(g.titulo)) : dado('Relatório', esc(g.relatorio || '—'))) + '</div>' + historico(g.id) + '</div></div>',
      foot: conf ? '<button class="btn btn-danger" data-gc-dec="reprovar|' + g.id + '">Reprovar</button>' + '<button class="btn btn-ok" data-gc-dec="aprovar|' + g.id + '"' + (podeAprovar(g) ? '' : ' disabled') + ' title="' + (rb && varios ? 'Liberado quando todos os itens estiverem conformes' : '') + '">Aprovar</button>'
        : (solto ? '<button class="btn btn-danger" data-gc-dec="reprovar|' + g.id + '">Reprovar</button>' : '') + (edita ? '<button class="btn btn-light" data-close="1">Fechar</button><button class="btn btn-primary" data-gc-editar="' + g.id + '">' + (g.situacao === 'devolvido' ? 'Corrigir' : 'Editar') + '</button>' : '<button class="btn btn-primary" data-close="1">Fechar</button>')
    });
    dupDeOutros(g);
  }
  async function decidir(dec, id, b, depois) {
    var g = gasto(id); if (!g) return; var K = TIPO[tipo(g)], porItem = ree(g) && itensDe(g).length > 1, nao = porItem ? naoConformes(g) : [];
    var semMot = nao.find(function (i) { return !marcas(g)[i].motivo.trim(); });
    if (semMot !== undefined) { var cm = el('gcMarca' + semMot); if (cm) { cm.classList.add('gc-falta'); cm.focus(); } return avisar('Justifique por que o item ' + (semMot + 1) + ' não está conforme.'); }
    if (dec === 'aprovar' && !podeAprovar(g)) return;
    if (dec === 'aprovar' && ree(g)) return aprovarReembolso(g);
    if (dec === 'aprovar') return objetoGasto(g);
    /* REPROVAR-UNICO: reprovar sempre devolve a quem lançou, para corrigir e reenviar (no banco, decisão 'devolver') */
    perguntar({ titulo: 'Reprovar ' + K.um, kick: id + ' · ' + moeda(g.valor), texto: 'O ' + K.um + ' volta para ' + esc(g.nome) + ', que vê o motivo, corrige e reenvia.',
      motivo: 1, dica: 'Ex.: a foto está sem o valor total', botao: 'Reprovar', classe: 'btn-danger', acao: K.acao + '_conferir', dados: Object.assign({ id: id, decisao: 'devolver', desde: g.desde }, porItem ? { marcas: marcas(g) } : {}),
      valor: nao.map(function (i) { return 'Item ' + (i + 1) + ' (' + itensDe(g)[i].descricao + '): ' + marcas(g)[i].motivo.trim(); }).join('\n'),
      depois: depois || function () { fim('<b>' + id + ' reprovado.</b> Voltou para ' + esc(g.nome) + ' corrigir.'); } });
  }

  /* aprovar o reembolso cria o título a pagar na mesma gravação; aqui o Financeiro diz quando e como pagar */
  var CATS = ['Mão de obra direta', 'Material aplicado', 'Ferramenta e consumo', 'Locação e terceiro', 'Veículos', 'EPI', 'Estrutura'];
  var CAT_TITULO = { 'Combustível': 'Veículos', 'Manutenção de veículo': 'Veículos', 'Pedágio/Estacionamento': 'Veículos', 'Material': 'Material aplicado', 'Ferramenta': 'Ferramenta e consumo' };
  /* OBJETO-CUSTO: todo gasto e todo reembolso saem da conferência com objeto; a categoria só sugere */
  function campoObjeto(atual) { return '<div class="field full"><label for="gcPObjBtn">Objeto de custo <span class="req">*</span></label>' + window.zzObjCampo('gcPObj', atual) + '</div>'; }
  function objetoGasto(g, trocar) {
    perguntar({ titulo: trocar ? 'Trocar objeto de custo' : 'Aprovar gasto', kick: g.id + ' · ' + moeda(g.valor), texto: trocar ? 'O valor, a obra e a situação do gasto não mudam.' : 'Confira o objeto de custo.' + (g.obra ? ' Depois de aprovado, o gasto soma no custo da obra <b>' + esc(g.obra) + '</b>.' : ''),
      extra: '<div class="fg gc-fg">' + campoObjeto(g.objeto || window.zzObjSugere(g.categoria)) + '</div>', botao: trocar ? 'Salvar' : 'Aprovar', classe: trocar ? 'btn-primary' : 'btn-ok',
      acao: trocar ? 'gasto_objeto' : 'gasto_conferir', dados: Object.assign({ id: g.id, desde: g.desde }, trocar ? {} : { decisao: 'aprovar' }), mais: function () { return { objeto: el('gcPObj').value }; },
      depois: function () { fim(trocar ? 'Objeto de custo de <b>' + g.id + '</b> alterado.' : '<b>' + g.id + ' aprovado.</b> Já pode entrar em um relatório.'); } });
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-gc-objeto]'), g = b && gasto(b.dataset.gcObjeto); if (g) objetoGasto(g, true); });
  function aprovarReembolso(g) {
    var its = itensDe(g);
    var op = function (l, v) { return l.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + x + '</option>'; }).join(''); };
    perguntar({ titulo: 'Aprovar e gerar título a pagar', kick: g.id + ' · ' + moeda(g.valor), texto: 'O título a pagar de <b>' + moeda(g.valor) + '</b> para <b>' + esc(g.nome) + '</b> é criado agora, já em aberto na tela Títulos.' + (g.pix ? ' Chave Pix: <b>' + esc(g.pix) + '</b>.' : '') + (marcaDup(g) ? '<br><br><b class="gc-dup">Atenção:</b> há possível duplicidade neste reembolso.' : ''),
      extra: '<div class="fg gc-fg"><div class="field"><label for="gcPVenc">Pagar até <span class="req">*</span></label><input type="date" id="gcPVenc" min="' + D.hoje() + '"></div><div class="field"><label for="gcPForma">Forma de pagamento <span class="req">*</span></label><select id="gcPForma">' + op(D.FORMAS, 'PIX') + '</select></div>' +
        '<div class="field full"><label for="gcPCat">Categoria do título <span class="req">*</span></label><select id="gcPCat"><option value="">Selecione</option>' + op(CATS, its.every(function (x) { return CAT_TITULO[x.categoria] === CAT_TITULO[its[0].categoria]; }) ? CAT_TITULO[its[0].categoria] : '') + '</select></div>' +
        campoObjeto(its.every(function (x) { return x.categoria === its[0].categoria; }) ? window.zzObjSugere(its[0].categoria) : '') + '</div>',
      botao: 'Aprovar e gerar título', classe: 'btn-ok', acao: 'reembolso_conferir', dados: Object.assign({ id: g.id, decisao: 'aprovar', desde: g.desde }, its.length > 1 ? { marcas: marcas(g) } : {}),
      mais: function () { return { vencimento: el('gcPVenc').value, forma: el('gcPForma').value, categoria: el('gcPCat').value, objeto: el('gcPObj').value }; },
      depois: function (r) { fim('<b>' + g.id + ' aprovado.</b> Título ' + r.titulo + ' criado em Títulos.'); } });
  }

  /* ---------- Financeiro ---------- */
  function sel(id, rot, lista, atual, todos) { return '<div class="erp-fgroup"><label for="' + id + '">' + rot + '</label><select id="' + id + '" class="' + (atual ? 'is-active' : '') + '"><option value="">' + todos + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === atual ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>'; }
  function unicos(l, chave, nome) { var m = {}; l.forEach(function (g) { var k = chave(g); if (k) m[k] = nome(g); }); return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return alfa(a[1], b[1]); }); }
  function chaveObra(g) { return g.sem_obra ? '__SEM__' : g.obra; }
  function passa(g, f) { return itensDe(g).some(function (x) { return (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) && (!f.categoria || x.categoria === f.categoria); }) && (!f.usuario || g.usuario === f.usuario) && (!f.cartao || g.cartao === f.cartao) && (!f.obra || chaveObra(g) === f.obra) && (!f.situacao || sit(g) === f.situacao); }
  function abaConferencia(tp) {
    var rb = tp === 'RB', S = rb ? SITB : SIT, K = TIPO[tp], base = lista(tp).filter(function (g) { return g.enviado_em; }).sort(recente), f = filtros[tp], vis = base.filter(function (g) { return passa(g, f); });
    var data = function (id, rot, v) { return '<div class="erp-fgroup"><label for="' + id + '">' + rot + '</label><input type="date" id="' + id + '" value="' + v + '"></div>'; };
    return '<div class="erp-filterbar"><div class="erp-fb-row gc-filtros">' + data('gcDe', 'Compra de', f.de) + data('gcAte', 'até', f.ate) +
      sel('gcFUsuario', 'Colaborador', unicos(base, function (g) { return g.usuario; }, function (g) { return g.nome; }), f.usuario, 'Todos') + (rb ? '' : sel('gcFCartao', 'Cartão', unicos(base, function (g) { return g.cartao; }, function (g) { return nomeCartao(g.cartao); }), f.cartao, 'Todos')) +
      sel('gcFObra', 'Obra', unicos(base, chaveObra, nomeObra), f.obra, 'Todas') + sel('gcFCat', 'Categoria', D.CATEGORIAS.map(function (c) { return [c, c]; }), f.categoria, 'Todas') +
      sel('gcFSit', 'Situação', Object.keys(S).filter(function (k) { return k !== 'rascunho'; }).map(function (k) { return [k, S[k][0]]; }), f.situacao, 'Todas') +
      '<div class="erp-fb-meta"><span class="erp-fb-cnt">' + vis.length + ' registro(s) · ' + moeda(soma(vis)) + '</span><button type="button" class="erp-freset" data-gc-limpar="1"' + (JSON.stringify(f) === JSON.stringify(F0) ? ' disabled' : '') + '>' + A().M.x() + ' Limpar filtros</button></div></div></div>' +
      '<div class="card">' + tabela(['Número', 'Data', 'Colaborador', rb ? 'O que foi comprado' : 'Estabelecimento', 'Obra', 'Valor', 'Situação', ''], vis.map(function (g) {
        return ['<b>' + g.id + '</b>', periodo(g), esc(g.nome) + (rb ? '' : '<div class="gc-sub">' + esc(nomeCartao(g.cartao)) + '</div>'), esc(rb ? g.descricao : g.estabelecimento) + '<div class="gc-sub">' + esc(g.categoria) + '</div>', obraHtml(g), '<b class="gc-val">' + moeda(g.valor) + '</b>' + marcaDup(g), selo(g), '<div class="gc-ac"><button class="btn ' + (g.situacao === 'conferencia' && podeFin() ? 'btn-primary' : 'btn-light') + ' btn-sm" data-gc-ver="' + g.id + '">' + (g.situacao === 'conferencia' && podeFin() ? 'Conferir' : 'Ver') + '</button></div>'];
      }), f.situacao === 'conferencia' ? 'Nenhum ' + K.um + ' aguardando conferência.' : 'Nenhum ' + K.um + ' com estes filtros.') + '</div>' + legenda(S, 'Legenda de situação dos ' + K.um + 's');
  }
  function abaRelatorios() {
    var todos = mem.relatorios.slice().sort(recente).reverse(), de = function (f) { return f === 'todos' ? todos : todos.filter(function (r) { return f === 'abertos' ? r.situacao !== 'aprovado' : r.situacao === f; }); }, fin = podeFin();
    var livres = mem.gastos.filter(function (g) { return g.situacao === 'aprovado'; });
    return '<div class="note i gc-livres"><span><b>' + plural(livres.length, 'gasto aprovado', 'gastos aprovados') + '</b> aguardando relatório · ' + moeda(soma(livres)) + '</span></div>' +
      segs('data-gc-fr', filtroRel, [['abertos', 'Em aberto'], ['aprovado', 'Aprovados'], ['todos', 'Todos']].map(function (o) { return o.concat(de(o[0]).length); })) +
      '<div class="card">' + tabela(['Número', 'Período', 'Responsável', 'Gastos', 'Total', 'Situação', ''], de(filtroRel).map(function (r) {
        var gs = doRel(r), ed = fin && /^(rascunho|devolvido)$/.test(r.situacao);
        return ['<b>' + r.id + '</b>', br(r.inicio) + ' a ' + br(r.fim) + (r.situacao === 'devolvido' ? '<div class="gc-sub gc-mot">Motivo: ' + esc(r.motivo) + '</div>' : ''), esc(r.enviado_nome || r.criado_nome), String(gs.length), '<b class="gc-val">' + moeda(soma(gs)) + '</b>', selo(r, true),
          '<div class="gc-ac"><button class="btn btn-light btn-sm" data-gc-rel="' + r.id + '">Ver</button>' + (ed ? '<button class="btn btn-primary btn-sm" data-gc-red="' + r.id + '">' + (r.situacao === 'devolvido' ? 'Ajustar' : 'Continuar') + '</button>' : '') + (ed && !r.enviado_em ? '<button class="btn btn-light btn-sm" data-gc-rexc="' + r.id + '">Excluir</button>' : '') + '</div>'];
      }), 'Nenhum relatório nesta situação.') + '</div>' + legenda(SITR, 'Legenda de situação dos relatórios');
  }
  function gastoMes(c) { var m = D.hoje().slice(0, 7); return soma(mem.gastos.filter(function (g) { return g.cartao === c.id && g.enviado_em && g.situacao !== 'reprovado' && String(g.data).slice(0, 7) === m; })); }
  function aberta(c) { return mem.alocacoes.find(function (a) { return a.cartao === c.id && !a.fim; }); }
  /* ---------- tela Cadastro de cartões: cadastro e com quem está cada um ---------- */
  function lancaGastos(u) { return (db().usuarios || []).some(function (x) { return x.u === u && x.ativo !== false && /^(encarregado|supervisor|financeiro|diretoria)$/.test(x.perfil); }); }
  window.zzGcTelaCartoes = function () {
    var sub = 'Cadastro dos cartões da empresa e com quem está cada um';
    if (!pronto || dono !== eu().u) return espera('Cadastro de cartões', sub);
    var fins = mem.cartoes.filter(function (c) { return c.finalizado_em; }).sort(function (a, b) { return a.finalizado_em < b.finalizado_em ? 1 : -1; });
    var cs = mem.cartoes.filter(function (c) { return !c.finalizado_em; }).sort(function (a, b) { return (b.ativo - a.ativo) || alfa(a.apelido, b.apelido); }), ativos = cs.filter(function (c) { return c.ativo; });
    var com = ativos.filter(function (c) { return c.responsavel; }), passou = cs.filter(function (c) { return c.limite && gastoMes(c) > Number(c.limite); });
    return cab('Cadastro de cartões', sub, podeFin() ? '<button class="btn btn-primary" data-gc-cartao="novo">+ Novo cartão</button>' : '') +
      '<div class="kpis">' + A().I('Cartões ativos', ativos.length, plural(cs.length, 'cadastrado', 'cadastrados'), '') + A().I('Com colaboradores', com.length, com.length === 1 ? 'alocado' : 'alocados', '') + A().I('Disponíveis', ativos.length - com.length, 'sem colaborador', '') + A().I('Limite ultrapassado', passou.length, 'neste mês', passou.length ? 'k-r' : '') + '</div>' +
      (passou.length ? '<div class="note d" style="margin-bottom:12px"><b>Limite mensal ultrapassado:</b> ' + passou.map(function (c) { return esc(nomeCartao(c.id)) + ' (' + moeda(gastoMes(c)) + ' de ' + moeda(c.limite) + ')'; }).join('; ') + '.</div>' : '') +
      '<div class="card">' + tabela(['Cartão', 'Com quem está', 'Gasto no mês x limite', 'Cadastro', ''], cs.map(function (c) {
        var a = aberta(c), v = gastoMes(c), p = c.limite ? v / Number(c.limite) * 100 : 0;
        return ['<b>' + esc(c.apelido) + '</b><div class="gc-sub">' + esc(c.bandeira) + ' · •••• ' + esc(c.final) + '</div>', a ? '<b>' + esc(a.nome) + '</b><div class="gc-sub">desde ' + br(a.inicio) + (a.obs ? ' · ' + esc(a.obs) : '') + '</div>' + (lancaGastos(a.usuario) ? '' : '<div class="gc-sub">Ainda não lança gastos: falta acesso ao sistema para isso</div>') : c.ativo ? '<b>Disponível</b><div class="gc-sub">sem colaborador</div>' : 'Sem colaborador',
          moeda(v) + (c.limite ? ' de ' + moeda(c.limite) + '<div class="gc-barra' + (p > 100 ? ' passou' : '') + '"><i style="width:' + Math.min(100, p) + '%"></i></div>' + (p > 100 ? '<div class="gc-sub gc-mot">Ultrapassou ' + moeda(v - c.limite) + '</div>' : '') : '<div class="gc-sub">sem limite informado</div>'),
          '<span class="prg-selo' + (c.ativo ? ' ok' : '') + '">' + (c.ativo ? 'Ativo' : 'Inativo') + '</span>', '<div class="gc-ac"><button class="btn btn-light btn-sm" data-gc-cver="' + c.id + '">Histórico</button>' + (podeFin() ? '<button class="btn btn-light btn-sm" data-gc-cartao="' + c.id + '">Editar</button>' + (c.ativo ? '<button class="btn btn-primary btn-sm" data-gc-aloc="' + c.id + '">' + (a ? 'Transferir ou liberar' : 'Alocar') + '</button>' : '') + '<button class="btn btn-light btn-sm" data-gc-cfin="' + c.id + '">Finalizar</button><button class="btn btn-light btn-sm gc-exc" data-gc-cexc="' + c.id + '">Excluir</button>' : '') + '</div>'];
      }), fins.length ? 'Nenhum cartão em uso no momento.' : 'Nenhum cartão cadastrado. Use "+ Novo cartão" para começar.') + '</div><div class="xs muted" style="margin-top:10px">O gasto do mês soma as compras já enviadas ao Financeiro, exceto as reprovadas. Guardamos só os 4 últimos dígitos do cartão.</div>' +
      (fins.length ? '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Cartões finalizados</h3></div>' + tabela(['Cartão', 'Finalizado em', 'Por', 'Motivo', ''], fins.map(function (c) {
        return ['<b>' + esc(c.apelido) + '</b><div class="gc-sub">' + esc(c.bandeira) + ' · •••• ' + esc(c.final) + '</div>', br(c.finalizado_em), esc(c.finalizado_nome || '—'), esc(c.finalizado_motivo || '—'),
          '<div class="gc-ac"><button class="btn btn-light btn-sm" data-gc-cver="' + c.id + '">Histórico</button>' + (podeFin() ? '<button class="btn btn-light btn-sm" data-gc-cvolta="' + c.id + '">Reativar</button><button class="btn btn-light btn-sm gc-exc" data-gc-cexc="' + c.id + '">Excluir</button>' : '') + '</div>'];
      }), '') + '</div>' : '');
  };
  window.zzGcTelaFin = function () {
    var fin = podeFin(), sub = 'Conferência dos gastos e relatórios para a Direção';
    if (!pronto || dono !== eu().u) return espera('Conferência cartão', sub);
    var n = function (l, s) { return l.filter(function (x) { return x.situacao === s; }).length; }, T = [['conferencia', 'Conferência', n(mem.gastos, 'conferencia')], ['relatorios', 'Relatórios', n(mem.relatorios, 'devolvido')]];
    return cab('Conferência cartão', sub, fin && aba === 'relatorios' ? '<button class="btn btn-primary" data-gc-red="novo">Gerar relatório</button>' : '') +
      '<div class="tabs">' + T.map(function (t) { return '<button class="' + (aba === t[0] ? 'active' : '') + '" data-gc-aba="' + t[0] + '">' + t[1] + (t[2] ? '<span class="n">' + t[2] + '</span>' : '') + '</button>'; }).join('') + '</div>' + (aba === 'relatorios' ? abaRelatorios() : abaConferencia('GC'));
  };

  /* ---------- montar relatório ---------- */
  function abrirMontagem(id, manter) {
    var r = id === 'novo' ? null : relatorio(id); if (id !== 'novo' && !r) return;
    var h = D.hoje(), e = manter || (r ? { inicio: r.inicio, fim: r.fim, cartao: r.filtro.cartao || '', usuario: r.filtro.usuario || '', obra: r.filtro.obra || '', obs: r.observacoes, marc: doRel(r).map(function (g) { return g.id; }) } : { inicio: h.slice(0, 8) + '01', fim: h, cartao: '', usuario: '', obra: '', obs: '', marc: null });
    var livres = mem.gastos.filter(function (g) { return g.situacao === 'aprovado' || (r && g.relatorio === r.id); });
    var op = function (idc, rot, lista, v, t) { return '<div class="field"><label for="' + idc + 'Btn">' + rot + '</label><div><button type="button" class="zz-obra-btn" id="' + idc + 'Btn" data-obrabusca="1" aria-haspopup="listbox"><span></span></button><select hidden id="' + idc + '"><option value="">' + t + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div></div>'; };
    janela({
      title: r ? 'Relatório ' + r.id : 'Gerar relatório', kick: 'Conferência cartão', sub: r ? rotulo(r, true) : 'O número RGC é gerado ao salvar', wide: 'xw',
      body: (r && r.situacao === 'devolvido' ? '<div class="note d" style="margin-bottom:12px"><b>A Direção devolveu:</b> ' + esc(r.motivo) + (r.em_questao.length ? '<br>Gastos em questão: <b>' + r.em_questao.join(', ') + '</b>' : '') + '</div>' : '') +
        '<div class="fg gc-fg3"><div class="field"><label for="gcRIni">Compras de <span class="req">*</span></label><input type="date" id="gcRIni" value="' + e.inicio + '"></div><div class="field"><label for="gcRFim">até <span class="req">*</span></label><input type="date" id="gcRFim" value="' + e.fim + '"></div>' +
        op('gcRUsu', 'Colaborador', unicos(livres, function (g) { return g.usuario; }, function (g) { return g.nome; }), e.usuario, 'Todos') + op('gcRCar', 'Cartão', unicos(livres, function (g) { return g.cartao; }, function (g) { return nomeCartao(g.cartao); }), e.cartao, 'Todos') + op('gcRObr', 'Obra', unicos(livres, chaveObra, nomeObra), e.obra, 'Todas') + '</div>' +
        '<div class="sec"><h4>Gastos aprovados que ainda não estão em outro relatório</h4><div id="gcRLista"></div></div><div class="field"><label for="gcRObs">Observações para a Direção (opcional)</label><textarea id="gcRObs" rows="3" maxlength="4000">' + esc(e.obs) + '</textarea></div><div id="gcErro"></div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-light" id="gcRRasc">' + (r && r.situacao === 'devolvido' ? 'Salvar ajustes' : 'Salvar como rascunho') + '</button><button class="btn btn-primary" id="gcRPrev">Salvar e ver prévia</button>',
      after: function () {
        var marc = e.marc && e.marc.filter(function (x) { return livres.some(function (g) { return g.id === x; }); }), visiveis = [];
        var f = function () { return { de: el('gcRIni').value, ate: el('gcRFim').value, usuario: el('gcRUsu').value, cartao: el('gcRCar').value, obra: el('gcRObr').value }; };
        var guardado = function () { var x = f(); return { inicio: x.de, fim: x.ate, usuario: x.usuario, cartao: x.cartao, obra: x.obra, obs: el('gcRObs').value, marc: marc }; };
        var lista = function (mudou) {
          ['gcRUsu', 'gcRCar', 'gcRObr'].forEach(function (i) { var o = el(i).selectedOptions[0]; el(i + 'Btn').querySelector('span').textContent = o ? o.textContent : ''; });
          visiveis = livres.filter(function (g) { return passa(g, f()); }).sort(recente);
          var ids = visiveis.map(function (g) { return g.id; });
          if (!marc || (mudou && !r)) marc = ids.slice(); else marc = marc.filter(function (x) { return ids.indexOf(x) >= 0; });
          el('gcRLista').innerHTML = visiveis.length ? '<label class="gc-todos"><input type="checkbox" id="gcRTodos"> Marcar todos</label>' + visiveis.map(function (g) {
            var q = r && r.em_questao.indexOf(g.id) >= 0, dentro = r && r.situacao === 'devolvido' && g.relatorio === r.id;
            return '<div class="gc-item' + (q ? ' questao' : '') + '"><label><input type="checkbox" data-gc-inc="' + g.id + '"' + (marc.indexOf(g.id) >= 0 ? ' checked' : '') + '><span class="gc-it"><b>' + g.id + ' · ' + esc(g.estabelecimento) + '</b><small>' + br(g.data) + ' · ' + esc(g.nome) + ' · ' + esc(g.categoria) + ' · ' + esc(nomeObra(g)) + '</small>' + (q ? '<small class="gc-mot">Marcado pela Direção</small>' : '') + (marcaDup(g) ? '<small class="gc-dup">Possível duplicidade com ' + nomeDup(duplicados(g)) + '</small>' : '') + '</span></label><b class="gc-val">' + moeda(g.valor) + '</b><div class="gc-ac"><button type="button" class="btn btn-light btn-sm" data-gc-zoom="' + g.id + '|0">Comprovante</button>' + (dentro ? '<button type="button" class="btn btn-light btn-sm" data-gc-rdec="reprovar|' + g.id + '">Reprovar</button>' : '') + '</div></div>';
          }).join('') + '<div class="gc-soma" id="gcRSoma"></div>' : '<div class="empty">Nenhum gasto aprovado e livre neste período e filtros.</div>'; somar();
        };
        var somar = function () { var l = visiveis.filter(function (g) { return marc.indexOf(g.id) >= 0; }); if (el('gcRSoma')) { el('gcRSoma').innerHTML = plural(l.length, 'gasto marcado', 'gastos marcados') + ' · <b>' + moeda(soma(l)) + '</b>'; el('gcRTodos').checked = l.length === visiveis.length; } };
        ['gcRIni', 'gcRFim', 'gcRUsu', 'gcRCar', 'gcRObr'].forEach(function (i) { el(i).addEventListener('change', function () { lista(true); }); });
        el('gcRLista').onchange = function (ev) {
          var x = ev.target; if (x.id === 'gcRTodos') { marc = x.checked ? visiveis.map(function (g) { return g.id; }) : []; el('gcRLista').querySelectorAll('[data-gc-inc]').forEach(function (c) { c.checked = x.checked; }); }
          else if (x.dataset.gcInc) { marc = marc.filter(function (y) { return y !== x.dataset.gcInc; }); if (x.checked) marc.push(x.dataset.gcInc); } somar();
        };
        el('gcRLista').onclick = function (ev) { var b = ev.target.closest('[data-gc-rdec]'); if (!b) return; var p = b.dataset.gcRdec.split('|'), g0 = guardado(); decidir(p[0], p[1], b, function () { pinta(); abrirMontagem(id, g0); avisar('<b>' + p[1] + ' reprovado.</b> Voltou para quem lançou corrigir. O total do relatório foi recalculado.'); }); };
        var salvar = async function (b, previa) {
          var x = f(); if (!x.de || !x.ate || x.ate < x.de) return mostrarErro('gcErro', 'Informe um período válido.');
          if (previa && !marc.length) return mostrarErro('gcErro', 'Marque pelo menos um gasto.');
          var ret = await agir('relatorio_salvar', { id: r ? r.id : '', desde: r ? relatorio(r.id).desde : undefined, inicio: x.de, fim: x.ate, filtro: { usuario: x.usuario, cartao: x.cartao, obra: x.obra }, observacoes: el('gcRObs').value, gastos: marc }, b, 'gcErro');
          if (!ret) return; if (previa) { pinta(); verRelatorio(ret.id); } else fim('<b>' + ret.id + ' salvo.</b>');
        };
        el('gcRRasc').onclick = function () { salvar(this, false); }; el('gcRPrev').onclick = function () { salvar(this, true); };
        lista(false);
      }
    });
  }

  /* ---------- relatório aberto (prévia, consulta e decisão da Direção) ---------- */
  function totais(gs, chave) { var m = {}; gs.forEach(function (g) { var k = chave(g); (m[k] = m[k] || []).push(g); }); return Object.keys(m).map(function (k) { return [k, soma(m[k]), m[k].length]; }).sort(function (a, b) { return b[1] - a[1]; }); }
  function quadros(gs) { return [['Por colaborador', totais(gs, function (g) { return g.nome; })], ['Por cartão', totais(gs, function (g) { return nomeCartao(g.cartao); })], ['Por categoria', totais(gs, function (g) { return g.categoria; })], ['Por obra', totais(gs, nomeObra)]]; }
  function dupRel(gs) { return gs.filter(function (g) { return duplicados(g).length; }); }
  function avisoDupRel(gs) { var d = dupRel(gs); return d.length ? '<div class="note w" style="margin-bottom:12px"><b>Possível duplicidade</b> (mesma data e mesmo valor): ' + d.map(function (g) { return g.id + ' igual a ' + nomeDup(duplicados(g)); }).join('; ') + '. É só um alerta.</div>' : ''; }
  function verRelatorio(id) {
    var r = relatorio(id); if (!r) return;
    var gs = doRel(r), fin = podeFin(), ed = fin && /^(rascunho|devolvido)$/.test(r.situacao), dir = meuPerfil('diretoria') && r.situacao === 'direcao';
    janela({
      title: r.id, kick: 'Relatório de gastos no cartão', sub: 'Compras de ' + br(r.inicio) + ' a ' + br(r.fim), wide: 'xw',
      body: (r.situacao === 'devolvido' ? '<div class="note d" style="margin-bottom:12px"><b>Devolvido pela Direção (' + esc(r.decidido_nome) + '):</b> ' + esc(r.motivo) + '</div>' : '') + avisoDupRel(gs) +
        '<div class="gc-topo"><div><div class="gc-total">' + moeda(soma(gs)) + '</div><div class="xs muted">' + plural(gs.length, 'gasto', 'gastos') + '</div></div>' + selo(r, true) + '</div><div class="dl">' +
        dado('Responsável no Financeiro', esc(r.enviado_nome || r.criado_nome)) + dado('Enviado à Direção', quando(r.enviado_em)) + (r.situacao === 'aprovado' ? dado('Aprovado por', esc(r.decidido_nome)) + dado('Aprovado em', quando(r.decidido_em)) : '') + (r.observacoes ? dado('Observações para a Direção', esc(r.observacoes).replace(/\n/g, '<br>'), 'full') : '') + '</div>' +
        '<div class="gc-quadros">' + quadros(gs).map(function (q) { return '<div class="gc-quadro"><h4>' + q[0] + '</h4>' + q[1].map(function (l) { return '<div><span>' + esc(l[0]) + '</span><b>' + moeda(l[1]) + '</b></div>'; }).join('') + '</div>'; }).join('') + '</div>' +
        '<div class="sec"><h4>Gastos</h4>' + gs.map(function (g) {
          return '<div class="gc-item rel' + (r.em_questao.indexOf(g.id) >= 0 ? ' questao' : '') + '">' + miniaturas(g) + '<div class="gc-it"><b>' + g.id + ' · ' + esc(g.estabelecimento) + '</b><small>' + br(g.data) + ' · ' + esc(g.categoria) + ' · ' + esc(nomeObra(g)) + ' · ' + esc(nomeCartao(g.cartao)) + '</small><div class="gc-just">' + esc(g.justificativa) + '</div><small>Lançado por <b>' + esc(g.nome) + '</b> · Conferido por <b>' + esc(g.conferido_nome) + '</b> em ' + quando(g.conferido_em) + '</small>' + (r.em_questao.indexOf(g.id) >= 0 ? '<small class="gc-mot">Marcado pela Direção</small>' : '') + marcaDup(g) + '</div><b class="gc-val">' + moeda(g.valor) + '</b></div>';
        }).join('') + '</div>' + historico(r.id) + '<div id="gcErro"></div>',
      foot: '<button class="btn btn-light" data-gc-pdf="' + r.id + '">Gerar PDF</button>' + (ed ? '<button class="btn btn-light" data-gc-red="' + r.id + '">Alterar seleção</button><button class="btn btn-primary" data-gc-renv="' + r.id + '">Enviar para aprovação da Direção</button>' : dir ? '<button class="btn btn-danger" data-gc-rdev="' + r.id + '">Devolver ao Financeiro</button><button class="btn btn-ok" data-gc-rok="' + r.id + '">Aprovar relatório</button>' : '<button class="btn btn-primary" data-close="1">Fechar</button>')
    });
  }
  function enviarRel(id) {
    var r = relatorio(id), gs = doRel(r), q = r.em_questao.filter(function (x) { return gs.some(function (g) { return g.id === x; }); });
    if (!gs.length) return mostrarErro('gcErro', 'O relatório está sem gastos. Altere a seleção.');
    perguntar({ titulo: 'Enviar para a Direção', kick: id + ' · ' + moeda(soma(gs)), texto: 'O relatório com ' + plural(gs.length, 'gasto', 'gastos') + ' vai para a tela Aprovações da Direção e fica bloqueado até a decisão.' + (q.length ? '<br><br><b>Atenção:</b> ' + q.join(', ') + ' foi marcado pela Direção e continua no relatório.' : ''), botao: 'Enviar', acao: 'relatorio_salvar',
      dados: { id: id, desde: r.desde, enviar: true, inicio: r.inicio, fim: r.fim, filtro: r.filtro, observacoes: r.observacoes, gastos: gs.map(function (g) { return g.id; }) }, depois: function () { fim('<b>' + id + ' enviado para a Direção.</b>'); } });
  }
  function aprovarRel(id) {
    var r = relatorio(id), gs = doRel(r);
    perguntar({ titulo: 'Aprovar relatório', kick: id + ' · ' + moeda(soma(gs)), texto: 'O relatório e ' + plural(gs.length, 'gasto fica encerrado', 'gastos ficam encerrados') + ' e bloqueados para edição.' + (dupRel(gs).length ? '<br><br><b class="gc-dup">Atenção:</b> possível duplicidade em ' + dupRel(gs).map(function (g) { return g.id; }).join(', ') + '.' : ''), botao: 'Aprovar relatório', classe: 'btn-ok', acao: 'relatorio_decidir', dados: { id: id, decisao: 'aprovar', desde: r.desde }, depois: function () { fim('<b>' + id + ' aprovado.</b>'); } });
  }
  function devolverRel(id) {
    var r = relatorio(id), gs = doRel(r);
    perguntar({ titulo: 'Devolver ao Financeiro', kick: id + ' · ' + moeda(soma(gs)), texto: 'Marque os gastos em questão, se houver, e diga o que precisa ser ajustado.', extra: '<div class="prg-lista gc-quest">' + gs.map(function (g) { return '<label><input type="checkbox" data-gc-q="' + g.id + '"><span class="prg-n">' + g.id + ' · ' + esc(g.estabelecimento) + '<small>' + esc(g.nome) + ' · ' + moeda(g.valor) + '</small></span></label>'; }).join('') + '</div>',
      motivo: 1, dica: 'Ex.: explicar a hospedagem do dia 10', botao: 'Devolver', acao: 'relatorio_decidir', dados: { id: id, decisao: 'devolver', desde: r.desde },
      mais: function () { return { gastos: [].map.call(document.querySelectorAll('[data-gc-q]:checked'), function (c) { return c.dataset.gcQ; }) }; }, depois: function () { fim('<b>' + id + ' devolvido ao Financeiro.</b>'); } });
  }

  /* ---------- cartões: cadastro e alocação ---------- */
  /* Quem pode receber o cartão: colaboradores do cadastro e quem tem acesso ao sistema. A mesma pessoa aparece uma
     vez só, pelo acesso, porque é ele que permite lançar gastos. */
  function pessoas(menos) {
    var P = { diretoria: 'Direção', financeiro: 'Financeiro', encarregado: 'Encarregado', supervisor: 'Supervisão', comercial: 'Comercial', administrativo: 'Administrativo', almoxarife: 'Almoxarifado', rh: 'Recursos Humanos' };
    var chave = function (n) { return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }, visto = {};
    var us = (db().usuarios || []).filter(function (u) { return u.ativo !== false; }).map(function (u) { visto[chave(u.nome)] = 1; return [u.u, u.nome, 'acesso ' + (P[u.perfil] || u.perfil)]; });
    var cs = (db().colaboradores || []).filter(function (c) { return c.nome && !visto[chave(c.nome)]; }).map(function (c) { return [c.id, c.nome, c.funcao || 'Colaborador']; });
    return us.concat(cs).filter(function (p) { return p[0] !== menos; }).sort(function (a, b) { return alfa(a[1], b[1]); });
  }
  function campoPessoa(rotulo, vazio, extra, menos) {
    return '<div class="field"><label for="gcAParaBtn">' + rotulo + '</label><div><button type="button" class="zz-obra-btn" id="gcAParaBtn" data-obrabusca="1" aria-haspopup="listbox"><span>' + vazio + '</span></button><select hidden id="gcAPara"><option value="">' + vazio + '</option>' + extra +
      pessoas(menos).map(function (p) { return '<option value="' + esc(p[0]) + '">' + esc(p[1] + ' · ' + p[2]) + '</option>'; }).join('') + '</select></div></div>';
  }
  function ligarPessoa(mudou) { el('gcAPara').addEventListener('change', function () { el('gcAParaBtn').querySelector('span').textContent = this.selectedOptions[0].textContent; if (mudou) mudou(this.value); }); }
  function abrirCartao(id) {
    var c = id === 'novo' ? null : cartao(id); if (id !== 'novo' && (!c || c.finalizado_em)) return; var d = c || { apelido: '', bandeira: '', final: '', limite: '', ativo: true };
    janela({
      title: c ? 'Editar cartão' : 'Novo cartão', kick: 'Cadastro de cartões', sub: c ? nomeCartao(c.id) : 'Cadastre e escolha com quem ele fica', wide: 'w',
      body: '<div class="note i" style="margin-bottom:12px">Nunca informe número completo, validade, código de segurança ou senha. O sistema guarda só os 4 últimos dígitos.</div><div class="fg"><div class="field"><label for="gcCApe">Apelido do cartão <span class="req">*</span></label><input id="gcCApe" maxlength="80" autocomplete="off" placeholder="Ex.: Cartão Obras 1" value="' + esc(d.apelido) + '"></div>' +
        '<div class="field"><label for="gcCBan">Banco / bandeira <span class="req">*</span></label><input id="gcCBan" maxlength="80" autocomplete="off" placeholder="Ex.: Sicredi Visa" value="' + esc(d.bandeira) + '"></div><div class="field"><label for="gcCFin">4 últimos dígitos <span class="req">*</span></label><input id="gcCFin" inputmode="numeric" maxlength="4" autocomplete="off" value="' + esc(d.final) + '"></div>' +
        '<div class="field"><label for="gcCLim">Limite mensal (R$)</label><input id="gcCLim" inputmode="numeric" autocomplete="off" placeholder="Opcional" value="' + (d.limite ? moeda(d.limite).slice(3) : '') + '"></div><div class="field"><label for="gcCAti">Situação</label><select id="gcCAti"><option value="1">Ativo</option><option value="0"' + (d.ativo ? '' : ' selected') + '>Inativo</option></select></div>' + (c ? '' : campoPessoa('Com quem o cartão vai ficar', 'Ninguém: deixar disponível', '', null) + '<div class="field" id="gcADataCampo" hidden><label for="gcAData">Com a pessoa desde <span class="req">*</span></label><input type="date" id="gcAData" max="' + D.hoje() + '" value="' + D.hoje() + '"></div>') + '</div><div id="gcErro"></div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="gcCSalvar">' + (c ? 'Salvar alterações' : 'Cadastrar cartão') + '</button>',
      after: function () {
        el('gcCFin').oninput = function () { this.value = this.value.replace(/\D/g, '').slice(0, 4); }; el('gcCLim').oninput = function () { var n = lerMoeda(this.value); this.value = n ? moeda(n).slice(3) : ''; };
        var trava = function () { var x = !!el('gcAPara').value; el('gcADataCampo').hidden = !x; if (x) el('gcCAti').value = '1'; el('gcCAti').disabled = x; };
        if (!c) ligarPessoa(trava);
        el('gcCSalvar').onclick = async function () {
          var para = c ? '' : el('gcAPara').value, dia = c ? '' : el('gcAData').value;
          if (para && (!dia || dia > D.hoje())) return mostrarErro('gcErro', 'Informe desde quando o cartão está com a pessoa. A data não pode ser futura.');
          var r = await agir('cartao_salvar', { id: c ? c.id : '', apelido: el('gcCApe').value, bandeira: el('gcCBan').value, final: el('gcCFin').value, limite: lerMoeda(el('gcCLim').value) || '', ativo: el('gcCAti').value === '1' }, this, 'gcErro'); if (!r) return;
          if (c) return fim('<b>Cartão salvo.</b>'); if (!para) return fim('<b>Cartão cadastrado.</b> Está disponível.');
          /* o cartão já existe: se só a alocação falhar, abre a janela dela em vez de cadastrar de novo */
          var erroAloc = ''; try { await D.acao('cartao_alocar', { id: r.id, de: '', usuario: para, data: dia, obs: '' }); } catch (e) { erroAloc = e.message; }
          await carregar().catch(function () { });
          if (erroAloc) { pinta(); abrirAlocacao(r.id); mostrarErro('gcErro', 'O cartão foi cadastrado, mas a alocação não: ' + erroAloc); } else fim('<b>Cartão cadastrado e alocado.</b>');
        };
      }
    });
  }
  function abrirAlocacao(id) {
    var c = cartao(id); if (!c || !c.ativo) return; var a = aberta(c);
    janela({
      title: 'Alocação do cartão', kick: 'Cadastro de cartões', sub: nomeCartao(id), wide: 'w',
      body: '<div class="gc-agora"><span>Com quem está agora</span><b>' + (a ? esc(a.nome) + '</b><small>desde ' + br(a.inicio) + '</small>' : 'Ninguém</b><small>cartão disponível</small>') + '</div><div class="fg">' + campoPessoa('Passar para <span class="req">*</span>', 'Escolha a pessoa', a ? '<option value="__FIN__">Ninguém: deixar disponível</option>' : '', c.responsavel) +
        '<div class="field"><label for="gcAData">Data <span class="req">*</span></label><input type="date" id="gcAData" max="' + D.hoje() + '" value="' + D.hoje() + '"></div><div class="field full"><label for="gcAObs">Observação</label><input id="gcAObs" maxlength="500" autocomplete="off" placeholder="Ex.: para a obra em Rondonópolis"></div></div>' +
        '<div class="note i" style="margin-top:12px">Cada pessoa só lança compras feitas nas datas em que o cartão estava com ela. Só quem tem acesso de Encarregado, Supervisão, Financeiro ou Direção lança gastos; os demais podem ficar com o cartão, mas não lançam.</div><div id="gcErro"></div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="gcASalvar">Registrar</button>',
      after: function () {
        ligarPessoa();
        el('gcASalvar').onclick = async function () {
          var p = el('gcAPara').value; if (!p) return mostrarErro('gcErro', 'Escolha com quem o cartão vai ficar.');
          if (await agir('cartao_alocar', { id: id, de: c.responsavel || '', usuario: p === '__FIN__' ? '' : p, data: el('gcAData').value, obs: el('gcAObs').value }, this, 'gcErro')) fim('<b>Alocação registrada.</b>');
        };
      }
    });
  }
  function finalizarCartao(id) {
    var c = cartao(id); if (!c || c.finalizado_em) return; var a = aberta(c);
    janela({
      title: 'Finalizar cartão', kick: 'Cadastro de cartões', sub: nomeCartao(id), wide: 'w',
      body: '<div class="note i" style="margin-bottom:12px">O cartão sai de uso e vai para a lista Cartões finalizados. Os gastos, os relatórios e o histórico continuam guardados, e dá para reativar depois.' + (a ? ' Ele está com <b>' + esc(a.nome) + '</b>: a devolução será registrada na mesma data.' : '') + '</div>' +
        '<div class="fg"><div class="field"><label for="gcFData">Finalizado em <span class="req">*</span></label><input type="date" id="gcFData" max="' + D.hoje() + '" value="' + D.hoje() + '"></div><div class="field full"><label for="gcFMot">Motivo</label><input id="gcFMot" maxlength="500" autocomplete="off" placeholder="Opcional. Ex.: cancelado no banco"></div></div><div id="gcErro"></div>',
      foot: '<button class="btn btn-light" data-close="1">Cancelar</button><button class="btn btn-primary" id="gcFSalvar">Finalizar cartão</button>',
      after: function () { el('gcFSalvar').onclick = async function () { if (await agir('cartao_finalizar', { id: id, de: c.responsavel || '', data: el('gcFData').value, motivo: el('gcFMot').value }, this, 'gcErro')) fim('<b>Cartão finalizado.</b> Está em Cartões finalizados.'); }; }
    });
  }
  async function reativarCartao(id, b) { if (await agir('cartao_reativar', { id: id }, b)) { pinta(); avisar('<b>Cartão reativado.</b> Está disponível, sem colaborador.'); } }
  /* só cartão sem nenhum gasto pode ser excluído; quem decide é o banco, que também vê os rascunhos dos outros */
  function excluirCartao(id) {
    var c = cartao(id); if (!c) return; var n = mem.gastos.filter(function (g) { return g.cartao === id; }).length;
    janela({
      title: 'Excluir cartão', kick: 'Cadastro de cartões', sub: nomeCartao(id), wide: 'w',
      body: n ? '<div class="note w">Este cartão tem <b>' + plural(n, 'gasto lançado', 'gastos lançados') + '</b> e não pode ser excluído, para não perder o histórico financeiro.' + (c.finalizado_em ? ' Ele já está finalizado e fora de uso.' : ' Use Finalizar: ele sai de uso e o histórico continua guardado.') + '</div>'
        : '<div class="note d">O cadastro será apagado e não dá para desfazer' + (mem.alocacoes.some(function (a) { return a.cartao === id; }) ? ', junto com o registro de com quem o cartão esteve' : '') + '. Se o cartão já foi usado pela empresa, prefira Finalizar.</div><div id="gcErro" style="margin-top:12px"></div>',
      foot: '<button class="btn btn-light" data-close="1">' + (n && c.finalizado_em ? 'Fechar' : 'Cancelar') + '</button>' + (n ? c.finalizado_em ? '' : '<button class="btn btn-primary" id="gcEFin">Finalizar cartão</button>' : '<button class="btn btn-danger" id="gcESim">Excluir cartão</button>'),
      after: function () {
        if (el('gcEFin')) el('gcEFin').onclick = function () { finalizarCartao(id); };
        if (el('gcESim')) el('gcESim').onclick = async function () { if (await agir('cartao_excluir', { id: id }, this, 'gcErro')) fim('<b>Cartão excluído.</b>'); };
      }
    });
  }
  function verCartao(id) {
    var c = cartao(id); if (!c) return; var al = mem.alocacoes.filter(function (a) { return a.cartao === id; }).sort(function (a, b) { return b.id - a.id; });
    janela({ title: c.apelido, kick: 'Cartão · ' + c.id, sub: c.bandeira + ' · •••• ' + c.final, wide: 'w',
      body: '<div class="sec" style="margin-top:0"><h4>Com quem o cartão esteve</h4>' + (al.length ? al.map(function (a) { return '<div class="gc-item"><div class="gc-it"><b>' + esc(a.nome) + '</b><small>' + br(a.inicio) + ' até ' + (a.fim ? br(a.fim) : 'hoje') + ' · entregue por ' + esc(a.entregue_nome) + (a.recebido_nome ? ' · devolução registrada por ' + esc(a.recebido_nome) : '') + '</small>' + (a.obs ? '<div class="gc-just">' + esc(a.obs) + '</div>' : '') + '</div>' + (a.fim ? '' : '<span class="pill p-g">Está com ele(a) agora</span>') + '</div>'; }).join('') : '<div class="empty">Este cartão ainda não foi entregue a ninguém.</div>') + '</div>' + historico(id),
      foot: '<button class="btn btn-primary" data-close="1">Fechar</button>' });
  }

  /* ---------- PDF do relatório ---------- */
  function biblioteca(id, pronta) { if (!pronta()) { var s = document.createElement('script'); s.textContent = el(id).textContent; document.head.appendChild(s); } return pronta(); }
  function limpo(t) { return String(t == null ? '' : t).normalize('NFC').replace(/[\u2010\u2011]/g, '-').replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\n]/g, ''); }
  async function gerarPDF(r) {
    var J = biblioteca('jspdf-lib', function () { return window.jspdf; }).jsPDF, gs = doRel(r), d = new J({ unit: 'mm', format: 'a4' }), X = 12, L = 186, FIM = 280, y;
    var TXT = [24, 34, 47], CZ = [90, 101, 117], LAR = [226, 98, 20];
    var fonte = function (t, b, c) { d.setFont('helvetica', b ? 'bold' : 'normal'); d.setFontSize(t); d.setTextColor.apply(d, c || TXT); };
    var topo = function (h, tit, dir) { d.setFillColor(32, 36, 40); d.rect(0, 0, 210, h, 'F'); d.setFillColor.apply(d, LAR); d.rect(0, h, 210, 1.2, 'F'); if (tit) { fonte(11, true, [255, 255, 255]); d.text(d.splitTextToSize(limpo(tit), dir ? 140 : L)[0], X, 9.8); if (dir) d.text(dir, X + L, 9.8, { align: 'right' }); } };
    var nova = function () { d.addPage(); topo(15, 'Relatório de gastos no cartão ' + r.id); y = 23; };
    var cabe = function (h) { if (y + h > FIM) nova(); };
    topo(40); d.setFillColor(255, 255, 255); d.roundedRect(X, 7, 14, 14, 2.5, 2.5, 'F');
    var img = document.querySelector('.pm-login-marca .pm-eng'); if (img && img.naturalWidth) { var lw = 11 * img.naturalWidth / img.naturalHeight; d.addImage(img.src, 'PNG', X + 7 - lw / 2, 8.5, lw, 11, 'logo', 'FAST'); }
    fonte(15, true, [255, 255, 255]); d.text('Precisamec', X + 18, 13.2); fonte(9, false, [255, 176, 128]); d.text('Reparação Industrial', X + 18, 18.3);
    fonte(17, true, [255, 255, 255]); d.text('Relatório de gastos no cartão', X, 33); d.text(r.id, X + L, 33, { align: 'right' }); y = 49;
    var linha = function (a, b) { fonte(9.5, false, CZ); d.text(a, X, y); fonte(10, true); var t = d.splitTextToSize(limpo(b), L - 45); d.text(t, X + 45, y); y += t.length * 4.6 + 1.6; };
    linha('Período das compras', br(r.inicio) + ' a ' + br(r.fim)); linha('Situação', rotulo(r, true)); linha('Responsável', r.enviado_nome || r.criado_nome); if (r.enviado_em) linha('Enviado à Direção', quando(r.enviado_em)); linha('Quantidade', plural(gs.length, 'gasto', 'gastos')); linha('Total geral', moeda(soma(gs))); if (r.observacoes) linha('Observações', r.observacoes);
    if (r.situacao === 'aprovado') { y += 1; d.setFillColor(227, 246, 234); d.roundedRect(X, y, L, 11, 2, 2, 'F'); fonte(10.5, true, [20, 113, 58]); d.text(limpo('Aprovado pela Direção: ' + r.decidido_nome + ', em ' + quando(r.decidido_em)), X + 4, y + 7); y += 14; }
    quadros(gs).forEach(function (q) { cabe(18); y += 5; fonte(11, true); d.text(q[0], X, y); y += 2; d.setDrawColor(205, 213, 224); d.line(X, y, X + L, y); y += 4.6; q[1].forEach(function (l) { cabe(6); fonte(9.5); d.text(d.splitTextToSize(limpo(l[0]), 135)[0], X, y); fonte(9.5, true); d.text(moeda(l[1]), X + L, y, { align: 'right' }); y += 5; }); });
    y += 5; cabe(30); fonte(13, true); d.text('Lista de gastos', X, y); y += 6;
    gs.forEach(function (g) {
      fonte(9.5); var j = d.splitTextToSize(limpo('Justificativa: ' + g.justificativa), L - 6), det = d.splitTextToSize(limpo([br(g.data), g.categoria, nomeObra(g), nomeCartao(g.cartao).replace('••••', 'final')].join(' · ')), L - 6);
      /* justificativa muito longa continua na página seguinte */
      cabe(Math.min(20 + (j.length + det.length) * 4.3, 230)); d.setDrawColor(205, 213, 224); d.line(X, y - 3, X + L, y - 3); fonte(10.5, true); d.text(d.splitTextToSize(limpo(g.id + ' · ' + g.estabelecimento), 140)[0], X, y + 2); d.text(moeda(g.valor), X + L, y + 2, { align: 'right' }); y += 6.6;
      fonte(9.5, false, CZ); d.text(det, X, y); y += det.length * 4.3; j.forEach(function (t) { cabe(5); fonte(9.5); d.text(t, X, y); y += 4.3; }); cabe(5); fonte(9, false, CZ); d.text(limpo('Lançado por ' + g.nome + ' · Conferido por ' + g.conferido_nome + ' em ' + quando(g.conferido_em)), X, y); y += 8;
    });
    /* comprovantes no final: uma página por foto e por página de PDF */
    var pdfs = [], falhou = [], P = null;
    for (var i = 0; i < gs.length; i++) for (var k = 0; k < gs[i].comprovantes.length; k++) {
      var g = gs[i], c = g.comprovantes[k], tit = g.id + ' · ' + g.estabelecimento + ' · comprovante ' + (k + 1) + ' de ' + g.comprovantes.length;
      try {
        var a = await arquivo(c.caminho);
        if (c.tipo === 'application/pdf') {
          P = P || biblioteca('pdf-lib', function () { return window.PDFLib; });
          var bytes = await a.blob.arrayBuffer(), doc = await P.PDFDocument.load(bytes), n = doc.getPageCount();
          for (var q = 0; q < n; q++) { d.addPage(); topo(15, tit + (n > 1 ? ' · página ' + (q + 1) + ' de ' + n : ''), moeda(g.valor)); pdfs.push([doc, q, d.getNumberOfPages() - 1]); }
        } else {
          var du = await new Promise(function (ok, er) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = er; fr.readAsDataURL(a.blob); }), pr = d.getImageProperties(du), e = Math.min(L / pr.width, 260 / pr.height), w = pr.width * e, h = pr.height * e;
          d.addPage(); topo(15, tit, moeda(g.valor)); d.addImage(du, c.tipo === 'image/png' ? 'PNG' : 'JPEG', X + (L - w) / 2, 21, w, h, c.id, 'FAST');
        }
      } catch (er) { console.error('[gastos no cartão] comprovante', c.caminho, er); falhou.push(g.id); d.addPage(); topo(15, tit, moeda(g.valor)); fonte(11); d.text('Não foi possível incluir este comprovante no PDF. Abra-o pelo sistema.', X, 30); }
    }
    var np = d.getNumberOfPages(), rod = 'Gerado em ' + quando(new Date()) + ' por ' + eu().nome;
    for (var m = 1; m <= np; m++) { d.setPage(m); d.setDrawColor(205, 213, 224); d.line(X, 287, X + L, 287); fonte(8.5, false, CZ); d.text(limpo(rod), X, 291.5); d.text('Página ' + m + ' de ' + np, X + L, 291.5, { align: 'right' }); }
    d.setProperties({ title: 'Relatório de gastos no cartão ' + r.id, author: 'Precisamec' });
    if (!pdfs.length) return { blob: d.output('blob'), falhou: falhou };
    var fim_ = await P.PDFDocument.load(d.output('arraybuffer')), MM = 72 / 25.4;
    for (var z = 0; z < pdfs.length; z++) { var em = (await fim_.embedPdf(pdfs[z][0], [pdfs[z][1]]))[0], s = Math.min(L * MM / em.width, 260 * MM / em.height); fim_.getPage(pdfs[z][2]).drawPage(em, { x: (X + L / 2) * MM - em.width * s / 2, y: (297 - 21) * MM - em.height * s, xScale: s, yScale: s }); }
    return { blob: new Blob([await fim_.save()], { type: 'application/pdf' }), falhou: falhou };
  }
  var pdfUrl = null;
  async function baixarPDF(id, b) {
    var r = relatorio(id), rot = b.textContent; b.disabled = true; b.textContent = 'Gerando PDF…';
    try {
      var p = await gerarPDF(r); if (pdfUrl) URL.revokeObjectURL(pdfUrl); pdfUrl = URL.createObjectURL(p.blob);
      var l = document.createElement('a'); l.href = pdfUrl; l.download = 'Precisamec - Gastos no cartão ' + r.id + '.pdf'; document.body.appendChild(l); l.click(); l.remove();
      avisar(p.falhou.length ? '<b>PDF gerado, mas faltou comprovante de ' + p.falhou.join(', ') + '.</b>' : '<b>PDF gerado.</b> Veja nos downloads.');
    } catch (e) { console.error('[gastos no cartão] PDF', e); mostrarErro('gcErro', 'Não foi possível gerar o PDF. Tente de novo.'); }
    b.disabled = false; b.textContent = rot;
  }

  /* ---------- cliques e filtros ---------- */
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest || !A() || !eu()) return; var b = ev.target.closest('button');
    /* reembolso: clicar em qualquer ponto da linha abre o mesmo que o botão Ver ou Conferir (menos ao selecionar texto) */
    if (!b) { var ln = ev.target.closest('#view table.gc-t tbody tr'); b = ln && !String(window.getSelection()) && ln.querySelector('[data-gc-ver^="RB-"]'); }
    if (!b) return; var s = b.dataset, p;
    if (s.gcNovo) abrirForm('', s.gcNovo); else if (s.gcTit) A().tit(s.gcTit); else if (s.gcEditar) abrirForm(s.gcEditar); else if (s.gcVer) verGasto(s.gcVer);
    else if (s.gcExcluir) { var g = gasto(s.gcExcluir); if (g) perguntar({ titulo: 'Excluir rascunho', kick: g.id, texto: 'O rascunho será apagado. O número ' + g.id + ' não será usado de novo.', botao: 'Excluir', classe: 'btn-danger', acao: TIPO[tipo(g)].acao + '_excluir', dados: { id: g.id }, depois: function () { D.limparPendente(g.id).catch(function () { }); g.comprovantes.forEach(function (c) { Promise.resolve(D.apagar(c.caminho)).catch(function () { }); }); fim('<b>Rascunho excluído.</b>'); } }); }
    else if (s.gcF) { filtroMeus[tipoTela()] = s.gcF; A().F(); } else if (s.gcFr) { filtroRel = s.gcFr; A().F(); } else if (s.gcAba) { aba = s.gcAba; A().F(); }
    else if (s.gcLimpar) { filtros[tipoTela()] = Object.assign({}, F0); A().F(); } else if (s.gcRecarregar) { erroCarga = ''; carregar().then(pinta, pinta); }
    else if (s.gcZoom) { p = s.gcZoom.split('|'); var gz = gasto(p[0]); if (gz) ampliar(gz.comprovantes, +p[1]); }
    else if (s.gcMarca) { p = s.gcMarca.split('|'); marcar(p[0], +p[1], p[2] === '1'); }
    else if (s.gcDec) { p = s.gcDec.split('|'); decidir(p[0], p[1], b); }
    else if (s.gcRel) verRelatorio(s.gcRel); else if (s.gcRed) abrirMontagem(s.gcRed); else if (s.gcRenv) enviarRel(s.gcRenv); else if (s.gcRok) aprovarRel(s.gcRok); else if (s.gcRdev) devolverRel(s.gcRdev);
    else if (s.gcRexc) perguntar({ titulo: 'Excluir rascunho', kick: s.gcRexc, texto: 'Os gastos voltam para "Aprovado · aguardando relatório". O número não será usado de novo.', botao: 'Excluir', classe: 'btn-danger', acao: 'relatorio_excluir', dados: { id: s.gcRexc }, depois: function () { fim('<b>Rascunho excluído.</b>'); } });
    else if (s.gcCartao) abrirCartao(s.gcCartao); else if (s.gcAloc) abrirAlocacao(s.gcAloc); else if (s.gcCver) verCartao(s.gcCver); else if (s.gcCfin) finalizarCartao(s.gcCfin); else if (s.gcCvolta) reativarCartao(s.gcCvolta, b); else if (s.gcCexc) excluirCartao(s.gcCexc); else if (s.gcPdf) baixarPDF(s.gcPdf, b);
  });
  var CAMPO = { gcDe: 'de', gcAte: 'ate', gcFUsuario: 'usuario', gcFCartao: 'cartao', gcFObra: 'obra', gcFCat: 'categoria', gcFSit: 'situacao' };
  document.addEventListener('change', function (e) { var k = CAMPO[e.target.id]; if (!k) return; if (e.target.type === 'date' && e.target.value && e.target.value < '2000') return; filtros[tipoTela()][k] = e.target.value; A().F(); });

  /* com quem está e desde quando: passa o mouse, toca ou navega pelo teclado */
  var dica = null;
  function fecharDica() { if (dica) { dica.remove(); dica = null; } }
  function abrirDica(b) {
    fecharDica(); var r = b.getBoundingClientRect(); dica = document.createElement('div'); dica.className = 'gc-dica'; dica.setAttribute('role', 'tooltip'); dica.textContent = b.dataset.gcDica; document.body.appendChild(dica);
    dica.style.left = Math.max(8, Math.min(r.left, innerWidth - dica.offsetWidth - 8)) + 'px'; dica.style.top = (r.bottom + dica.offsetHeight + 12 > innerHeight ? r.top - dica.offsetHeight - 6 : r.bottom + 6) + 'px';
  }
  ['mouseover', 'focusin', 'click'].forEach(function (t) { document.addEventListener(t, function (e) { var b = e.target.closest && e.target.closest('[data-gc-dica]'); if (b) abrirDica(b); else fecharDica(); }); });
  document.addEventListener('scroll', fecharDica, true);
})();
