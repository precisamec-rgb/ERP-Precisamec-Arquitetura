/* =====================================================================
   ERP PRECISAMEC · CAMADA SUPABASE (banco, login e tempo real)
   ---------------------------------------------------------------------
   Este bloco NÃO muda fluxos, fórmulas, status nem numeração.
   Ele só troca ONDE os dados ficam:
     - login: Supabase Auth (e-mail e senha) + tabela "perfis";
     - dados: cada coleção do ERP vira uma tabela (id + registro em jsonb);
     - o navegador continua com uma cópia local (localStorage) como reserva;
     - alterações de outros usuários chegam em tempo real.
   Sem configuração (window.ERP_SUPABASE vazio) o sistema funciona como antes.
   ===================================================================== */
(function () {
  'use strict';
  var CFG = window.ERP_SUPABASE || {};
  if (!CFG.url || !CFG.chave || !window.supabase) return; // modo local (como antes)

  /* ---------- Mapeamento coleção do ERP -> tabela no banco ---------- */
  var TABELAS = {
    usuarios: 'usuarios', solicitacoesCompra: 'solicitacoes_compra', contratacoes: 'contratacoes',
    colaboradores: 'colaboradores', propostas: 'propostas', estoque: 'estoque', requisicoes: 'requisicoes',
    epis: 'epis', ferramentas: 'ferramentas', valores: 'valores', empresas: 'empresas', clientes: 'clientes',
    funil: 'funil', listasReposicao: 'listas_reposicao', recebimentos: 'recebimentos', cartao: 'cartao',
    folhas: 'folhas', dbv: 'dbv', custos: 'custos', horas: 'horas', fiscais: 'fiscais',
    ocorrencias: 'ocorrencias', desvios: 'desvios', titulos: 'titulos', ordensCompra: 'ordens_compra',
    compras: 'compras', obras: 'obras', pendencias: 'pendencias', anexos: 'anexos',
    aprovacoes: 'aprovacoes', cargos: 'cargos', escalas: 'escalas',
    programacoes: 'programacoes', veiculos: 'veiculos', comentarios: 'comentarios', horasHH: 'horas_hh', objetosCusto: 'objetos_custo'
  };
  var COLECAO_DA_TABELA = {};
  Object.keys(TABELAS).forEach(function (c) { COLECAO_DA_TABELA[TABELAS[c]] = c; });
  // Contadores: no banco nunca diminuem (dois usuários ao mesmo tempo não "voltam" a numeração)
  var CONTADORES = { seq: 1, seqObra: 1, escalaSeq: 1 };
  var CHAVE_ORDEM = '__ordem';
  // Login por usuário (ex.: andriw.oliveira). O Supabase Auth exige e-mail, então o usuário
  // vira um e-mail interno (andriw.oliveira@DOMINIO). Quem digitar um e-mail completo também entra.
  var DOMINIO = CFG.dominio || 'usuarios.precisamec.com.br';
  function paraEmail(login) {
    login = String(login || '').trim().toLowerCase();
    return login.indexOf('@') >= 0 ? login : login + '@' + DOMINIO;
  }

  var sb = window.supabase.createClient(CFG.url, CFG.chave, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'precisamec-erp-sessao' }
  });
  window.ERP_SUPABASE_CLIENTE = sb;

  var E = null;            // ponte para o ERP (window.__ERP)
  var foto = null;         // última versão sincronizada: {colecao: {id: json}}, logs, config
  var ativo = false;       // true depois do login e da carga
  var timer = null, enviando = false, pendente = false, canal = null, renderPendente = false;
  var meuPerfil = null;
  var conflitos = {};
  var meusInseridos = {}; // registros novos que eu já gravei (para não acusar duplicidade numa nova tentativa)

  /* ---------- utilidades ---------- */
  function js(v) { return JSON.stringify(v === undefined ? null : v); }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function semSenha(c, reg) {
    if (c !== 'usuarios' || !reg) return reg;
    var r = clone(reg); delete r.senha; return r;
  }
  function idDe(c, reg) { return c === 'usuarios' ? reg && reg.u : reg && reg.id; }
  function ehColecaoComId(c, v) {
    return TABELAS[c] && Array.isArray(v) && v.every(function (x) { return x && typeof x === 'object' && typeof idDe(c, x) === 'string'; });
  }
  function numeroDoId(id) { var m = /(\d+)\s*$/.exec(String(id || '')); return m ? Number(m[1]) : NaN; }
  // A lista está em ordem decrescente de número (mais novo primeiro)?
  function maisNovoPrimeiro(arr, c) {
    if (!arr || arr.length < 2) return true;
    var a = numeroDoId(idDe(c, arr[0])), b = numeroDoId(idDe(c, arr[arr.length - 1]));
    return !(a < b);
  }
  function aviso(html) { try { E.N(html); } catch (e) { console.warn(html); } }

  /* ---------- indicador discreto de sincronização ---------- */
  var selo = null;
  // Fica na barra do topo, ao lado do sino, para não cobrir nenhum botão.
  function status(txt, cor) {
    if (!selo) {
      selo = document.createElement('span');
      selo.id = 'nuvemStatus';
      var css = document.createElement('style');
      css.textContent = '#nuvemStatus{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:1;color:var(--muted,#5b6b70);' +
        'white-space:nowrap;padding:6px 10px;border-radius:999px;background:rgba(15,92,110,.06);margin-right:6px}' +
        '#nuvemStatus i{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}' +
        '#nuvemStatus.solto{position:fixed;right:12px;bottom:12px;z-index:250;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.08)}' +
        '@media (max-width:760px){#nuvemStatus b{display:none}#nuvemStatus{padding:6px}}';
      document.head.appendChild(css);
    }
    var barra = document.querySelector('.top-actions');
    if (barra && selo.parentNode !== barra) { selo.classList.remove('solto'); barra.insertBefore(selo, barra.firstChild); }
    else if (!barra && !selo.parentNode) { selo.classList.add('solto'); document.body.appendChild(selo); }
    selo.style.display = ativo ? '' : 'none';
    selo.title = 'Banco de dados: ' + txt;
    selo.innerHTML = '<i style="background:' + cor + '"></i><b style="font-weight:500">' + txt + '</b>';
  }

  /* ---------- foto (estado sincronizado) ---------- */
  function tirarFoto(db) {
    var f = { col: {}, logs: {}, config: {} };
    Object.keys(db).forEach(function (k) {
      var v = db[k];
      if (k === 'logs' && v && typeof v === 'object') {
        Object.keys(v).forEach(function (id) { f.logs[id] = js(v[id]); });
      } else if (ehColecaoComId(k, v)) {
        f.col[k] = {};
        v.forEach(function (r) { f.col[k][idDe(k, r)] = js(semSenha(k, r)); });
      } else {
        f.config[k] = js(v);
      }
    });
    f.config[CHAVE_ORDEM] = js(ordemAtual(db));
    return f;
  }
  function ordemAtual(db) {
    var o = {};
    Object.keys(TABELAS).forEach(function (c) { if (ehColecaoComId(c, db[c])) o[c] = db[c].map(function (r) { return idDe(c, r); }); });
    return o;
  }

  /* ---------- carregar do banco ---------- */
  async function lerTabela(t) {
    var out = [], de = 0, passo = 1000;
    for (;;) {
      var r = await sb.from(t).select(t === 'config' ? 'chave,valor' : 'id,dados').range(de, de + passo - 1);
      if (r.error) throw r.error;
      out = out.concat(r.data);
      if (r.data.length < passo) return out;
      de += passo;
    }
  }
  async function carregarDoBanco() {
    var nomes = Object.keys(TABELAS);
    var res = await Promise.all(nomes.map(function (c) { return lerTabela(TABELAS[c]); })
      .concat([lerTabela('logs'), lerTabela('config')]));
    var cfgRows = res[nomes.length + 1];
    if (!cfgRows.length) return null; // banco vazio
    var db = {}, ordem = {};
    cfgRows.forEach(function (r) { if (r.chave === CHAVE_ORDEM) ordem = r.valor || {}; else db[r.chave] = r.valor; });
    nomes.forEach(function (c, i) {
      var regs = res[i].map(function (r) { return r.dados; });
      var pos = {}; (ordem[c] || []).forEach(function (id, j) { pos[id] = j; });
      var conhecidos = regs.filter(function (r) { return pos[idDe(c, r)] !== undefined; })
        .sort(function (a, b) { return pos[idDe(c, a)] - pos[idDe(c, b)]; });
      var novos = regs.filter(function (r) { return pos[idDe(c, r)] === undefined; })
        .sort(function (a, b) { return numeroDoId(idDe(c, a)) - numeroDoId(idDe(c, b)); });
      db[c] = maisNovoPrimeiro(conhecidos, c) ? novos.reverse().concat(conhecidos) : conhecidos.concat(novos);
    });
    db.logs = {};
    res[nomes.length].forEach(function (r) { db.logs[r.id] = r.dados; });
    return db;
  }

  /* ---------- enviar alterações (só o que mudou) ---------- */
  function agendar() {
    if (!ativo) return;
    pendente = true;
    status('Salvando…', '#e0a100');
    clearTimeout(timer);
    timer = setTimeout(enviar, 700);
  }
  async function enviar() {
    if (!ativo || enviando) { if (pendente) { clearTimeout(timer); timer = setTimeout(enviar, 700); } return; }
    enviando = true; pendente = false;
    var db = E.w;
    var nova = tirarFoto(db);
    var erros = [];
    try {
      // Coleções
      var tarefas = [];
      Object.keys(nova.col).forEach(function (c) {
        var t = TABELAS[c], antes = foto.col[c] || {}, agora = nova.col[c];
        var novos = [], alterados = [], removidos = [];
        Object.keys(agora).forEach(function (id) {
          if (conflitos[t + ':' + id]) return;
          if (antes[id] === undefined && !meusInseridos[t + ':' + id]) novos.push({ id: id, dados: JSON.parse(agora[id]) });
          else if (antes[id] !== agora[id] || antes[id] === undefined) alterados.push({ id: id, dados: JSON.parse(agora[id]) });
        });
        Object.keys(antes).forEach(function (id) { if (agora[id] === undefined) removidos.push(id); });
        if (alterados.length) tarefas.push(sb.from(t).upsert(alterados).then(function (r) { if (r.error) erros.push(r.error); }));
        if (novos.length) tarefas.push(inserirNovos(t, c, novos, erros));
        if (removidos.length) tarefas.push(sb.from(t).delete().in('id', removidos).then(function (r) { if (r.error) erros.push(r.error); }));
      });
      // Logs (um registro por processo)
      var logsMud = [], logsRem = [];
      Object.keys(nova.logs).forEach(function (id) { if (foto.logs[id] !== nova.logs[id]) logsMud.push({ id: id, dados: JSON.parse(nova.logs[id]) }); });
      Object.keys(foto.logs).forEach(function (id) { if (nova.logs[id] === undefined) logsRem.push(id); });
      if (logsMud.length) tarefas.push(sb.from('logs').upsert(logsMud).then(function (r) { if (r.error) erros.push(r.error); }));
      if (logsRem.length) tarefas.push(sb.from('logs').delete().in('id', logsRem).then(function (r) { if (r.error) erros.push(r.error); }));
      // Configurações e contadores
      var cfgMud = [];
      Object.keys(nova.config).forEach(function (k) {
        if (foto.config[k] === nova.config[k]) return;
        if (CONTADORES[k]) tarefas.push(sb.rpc('mesclar_contador', { p_chave: k, p_valor: JSON.parse(nova.config[k]) }).then(function (r) { if (r.error) erros.push(r.error); }));
        else cfgMud.push({ chave: k, valor: JSON.parse(nova.config[k]) });
      });
      if (cfgMud.length) tarefas.push(sb.from('config').upsert(cfgMud).then(function (r) { if (r.error) erros.push(r.error); }));
      await Promise.all(tarefas);
      if (erros.length) throw erros[0];
      foto = nova;
      if (!pendente) status('Sincronizado', '#1f9d6b');
      else { clearTimeout(timer); timer = setTimeout(enviar, 700); } // houve alteração durante o envio
    } catch (e) {
      console.error('[Supabase] falha ao salvar', e);
      status('Sem conexão · tentando de novo', '#c0392b');
      pendente = true;
      clearTimeout(timer); timer = setTimeout(enviar, 8000);
    } finally {
      enviando = false;
    }
  }
  // Registro novo: se o número já foi usado por outro usuário no mesmo instante, avisa (não sobrescreve).
  async function inserirNovos(t, c, linhas, erros) {
    var r = await sb.from(t).insert(linhas);
    if (!r.error) { linhas.forEach(function (l) { meusInseridos[t + ':' + l.id] = 1; }); return; }
    if (r.error.code !== '23505') { erros.push(r.error); return; }
    for (var i = 0; i < linhas.length; i++) {
      var x = await sb.from(t).insert(linhas[i]);
      if (x.error && x.error.code === '23505') {
        conflitos[t + ':' + linhas[i].id] = 1;
        aviso('<b>Atenção:</b> o número <b>' + linhas[i].id + '</b> acabou de ser criado também por outro usuário. ' +
          'Os dois registros não foram misturados: recarregue a página e confira antes de continuar.');
        console.warn('[Supabase] número duplicado', t, linhas[i].id);
      } else if (x.error) erros.push(x.error);
      else meusInseridos[t + ':' + linhas[i].id] = 1;
    }
  }

  /* ---------- tempo real ---------- */
  function ouvir() {
    if (canal) sb.removeChannel(canal);
    canal = sb.channel('erp-precisamec')
      .on('postgres_changes', { event: '*', schema: 'public' }, receber)
      .subscribe(function (s) { if (s === 'SUBSCRIBED') status('Sincronizado', '#1f9d6b'); });
  }
  function receber(p) {
    if (!ativo) return;
    var t = p.table, db = E.w, mudou = false;
    var novo = p.new || {}, velho = p.old || {};
    if (t === 'config') {
      var k = novo.chave || velho.chave;
      if (!k || k === CHAVE_ORDEM) return;
      // A Direção reorganizou a base (ex.: limpeza, numeração reiniciada): recarrega do banco.
      if (k === 'versaoBase' && foto.config[k] !== js(novo.valor)) {
        ativo = false;
        aviso('<b>A base de dados foi atualizada.</b> Recarregando o sistema…');
        setTimeout(function () { location.reload(); }, 1500);
        return;
      }
      var v = js(novo.valor);
      if (p.eventType === 'DELETE' || foto.config[k] === v) return;
      if (CONTADORES[k] && typeof novo.valor === 'object' && novo.valor && db[k] && typeof db[k] === 'object') {
        Object.keys(novo.valor).forEach(function (n) { if (typeof novo.valor[n] === 'number') db[k][n] = Math.max(Number(db[k][n]) || 0, novo.valor[n]); else db[k][n] = novo.valor[n]; });
      } else if (CONTADORES[k] && typeof novo.valor === 'number') db[k] = Math.max(Number(db[k]) || 0, novo.valor);
      else db[k] = novo.valor;
      foto.config[k] = js(db[k]); mudou = true;
    } else if (t === 'logs') {
      var lid = novo.id || velho.id;
      if (p.eventType === 'DELETE') { if (db.logs && db.logs[lid]) { delete db.logs[lid]; delete foto.logs[lid]; mudou = true; } }
      else if (foto.logs[lid] !== js(novo.dados)) { db.logs = db.logs || {}; db.logs[lid] = novo.dados; foto.logs[lid] = js(novo.dados); mudou = true; }
    } else {
      var c = COLECAO_DA_TABELA[t];
      if (!c) return;
      var id = novo.id || velho.id;
      db[c] = db[c] || [];
      foto.col[c] = foto.col[c] || {};
      var i = db[c].findIndex(function (r) { return idDe(c, r) === id; });
      if (p.eventType === 'DELETE') {
        if (i >= 0) { db[c].splice(i, 1); mudou = true; }
        delete foto.col[c][id];
      } else {
        var j = js(novo.dados);
        if (foto.col[c][id] === j) return; // é o eco do que eu mesmo salvei
        var reg = novo.dados;
        if (c === 'usuarios' && i >= 0 && db[c][i].senha) reg.senha = db[c][i].senha;
        if (i >= 0) db[c][i] = reg;
        else if (maisNovoPrimeiro(db[c], c)) db[c].unshift(reg); else db[c].push(reg);
        foto.col[c][id] = j; mudou = true;
      }
    }
    if (mudou) { try { E.posSync(); } catch (e) { } redesenhar(); }
  }
  // Redesenha a tela atual sem atrapalhar quem está digitando num formulário aberto.
  function redesenhar() {
    var modal = document.getElementById('modalRoot');
    if (modal && modal.children.length) { renderPendente = true; return; }
    // Lista de obras aberta na tabela de colaboradores: espera a escolha para não fechar a lista.
    if (document.querySelector('.zz-obra-pop')) { renderPendente = true; return; }
    renderPendente = false;
    var y = window.scrollY;
    try { E.render(); } catch (e) { console.warn(e); }
    window.scrollTo(0, y);
  }
  setInterval(function () {
    var modal = document.getElementById('modalRoot');
    if (ativo && renderPendente && !(modal && modal.children.length)) redesenhar();
  }, 1500);

  /* ---------- migração inicial (banco vazio) ---------- */
  function perguntarMigracao() {
    return new Promise(function (ok) {
      var d = document.createElement('div');
      d.setAttribute('style', 'position:fixed;inset:0;background:rgba(15,35,42,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px');
      d.innerHTML = '<div style="background:#fff;max-width:460px;width:100%;border-radius:14px;padding:22px;font:14px/1.5 system-ui,sans-serif;color:#1d2f35;box-shadow:0 10px 40px rgba(0,0,0,.25)">' +
        '<h3 style="margin:0 0 8px;font-size:18px">Migrar dados para o banco</h3>' +
        '<p style="margin:0 0 14px">O banco de dados do Supabase ainda está vazio. Deseja enviar os dados que estão neste navegador ' +
        '(propostas, obras, clientes, estoque e demais cadastros) para o banco? Isso é feito uma única vez.</p>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end"><button id="migNao" style="padding:8px 14px;border-radius:8px;border:1px solid #cfdadd;background:#fff;cursor:pointer">Agora não</button>' +
        '<button id="migSim" style="padding:8px 14px;border-radius:8px;border:0;background:#0f5c6e;color:#fff;cursor:pointer">Migrar dados</button></div></div>';
      document.body.appendChild(d);
      d.querySelector('#migSim').onclick = function () { d.remove(); ok(true); };
      d.querySelector('#migNao').onclick = function () { d.remove(); ok(false); };
    });
  }

  /* ---------- login ---------- */
  function erroLogin(msg) {
    var el = document.getElementById('loginError');
    if (el) { el.textContent = msg; el.classList.remove('hidden'); }
  }
  // Guarda no banco o detalhe técnico de um erro de login (para o suporte achar a causa).
  function registrarErro(e, onde) {
    try {
      var agora = new Date();
      var txt = 'Erro no ' + onde + ': ' + String(e && e.message || e) + ' | ' +
        String(e && e.stack || '').slice(0, 4000) + ' | ' + navigator.userAgent;
      sb.from('logs').insert([{ id: 'ERRO-' + agora.getTime(), dados: [{ quem: (meuPerfil && meuPerfil.usuario) || 'login', acao: txt, quando: agora.toISOString() }] }])
        .then(function () {}, function () {});
    } catch (x) {}
  }
  async function aposLogin(user) {
    var pr = await sb.from('perfis').select('usuario,nome,perfil,ativo').eq('user_id', user.id).maybeSingle();
    if (pr.error) throw pr.error;
    if (!pr.data || !pr.data.ativo) {
      await sb.auth.signOut();
      erroLogin('Seu acesso ainda não foi liberado. Peça à Direção para cadastrar seu perfil.');
      return;
    }
    meuPerfil = pr.data;
    var db = await carregarDoBanco();
    if (!db) {
      var migrar = meuPerfil.perfil === 'diretoria' && await perguntarMigracao();
      if (!migrar) {
        await sb.auth.signOut();
        erroLogin(meuPerfil.perfil === 'diretoria'
          ? 'O banco está vazio. Entre de novo e escolha "Migrar dados" para começar.'
          : 'O banco ainda está vazio. A Direção precisa entrar primeiro e migrar os dados.');
        return;
      }
      foto = { col: {}, logs: {}, config: {} }; // tudo será enviado como novo
      ativo = true;
      status('Migrando dados…', '#e0a100');
      await enviar();
      if (pendente) throw new Error('A migração não terminou. Verifique a internet e tente de novo.');
      await migrarAnexos();
      aviso('<b>Dados migrados.</b> A partir de agora tudo fica salvo no banco do Supabase.');
    } else {
      E.carregar(db);
      foto = tirarFoto(E.w);
      ativo = true;
      E.salvarLocal(); // cópia de reserva no navegador
    }
    ouvir();
    status('Sincronizado', '#1f9d6b');
    garantirUsuarioNaLista();
    E.entrar(meuPerfil.usuario, { u: meuPerfil.usuario, nome: meuPerfil.nome, perfil: meuPerfil.perfil, ativo: true });
  }
  function garantirUsuarioNaLista() {
    var db = E.w; db.usuarios = db.usuarios || [];
    var u = db.usuarios.find(function (x) { return x.u === meuPerfil.usuario; });
    if (!u) { db.usuarios.push({ u: meuPerfil.usuario, nome: meuPerfil.nome, perfil: meuPerfil.perfil, ativo: true, criado: new Date().toISOString().slice(0, 10) }); E.salvar(); }
  }

  /* ---------- cadastro de usuários pela Direção (Edge Function) ---------- */
  async function salvarUsuarioNaNuvem(btn) {
    var nome = (document.getElementById('usrNome') || {}).value || '';
    var login = ((document.getElementById('usrLogin') || {}).value || '').trim().toLowerCase().replace(/\s+/g, '.');
    var perfil = (document.getElementById('usrPerfil') || {}).value;
    var senha = (document.getElementById('usrSenha') || {}).value || '';
    var senha2 = (document.getElementById('usrSenha2') || {}).value || '';
    var ativoU = (document.getElementById('usrAtivo') || {}).value === '1';
    var editando = document.getElementById('usrLogin').hasAttribute('readonly');
    nome = nome.trim();
    if (!nome || !login) return aviso('Nome e usuário são obrigatórios.');
    if (!/^[a-z0-9._@-]+$/.test(login)) return aviso('O usuário deve ter só letras sem acento, números, ponto, hífen ou sublinhado.');
    if ((!editando || senha) && senha.length < 6) return aviso('A senha precisa de ao menos 6 caracteres.');
    if (senha !== senha2) return aviso('As senhas não conferem.');
    btn.disabled = true;
    try {
      var r = await sb.functions.invoke('gerenciar-usuario', { body: { email: paraEmail(login), usuario: login, nome: nome, perfil: perfil, ativo: ativoU, senha: senha || undefined } });
      var err = r.error || (r.data && r.data.erro);
      if (err) {
        var msg = typeof err === 'string' ? err : (err.message || 'erro');
        try { var ctx = err.context && await err.context.json(); if (ctx && ctx.erro) msg = ctx.erro; } catch (e) { }
        return aviso('<b>Não foi possível salvar o acesso:</b> ' + msg);
      }
      // segue o fluxo original do ERP (log, atividade, lista de usuários)
      btn.__nuvemOk = true; btn.disabled = false; btn.click();
      (E.w.usuarios || []).forEach(function (u) { delete u.senha; });
      E.salvar();
    } finally { btn.disabled = false; }
  }
  async function trocarSenhaNaNuvem(btn) {
    var atual = document.getElementById('pwAtual').value, nova = document.getElementById('pwNova').value, nova2 = document.getElementById('pwNova2').value;
    if (nova.length < 6) return aviso('A nova senha precisa de ao menos 6 caracteres.');
    if (nova !== nova2) return aviso('A confirmação não confere com a nova senha.');
    if (nova === atual) return aviso('A nova senha precisa ser diferente da anterior.');
    var s = await sb.auth.getUser();
    var email = s.data && s.data.user && s.data.user.email;
    var chk = await sb.auth.signInWithPassword({ email: email, password: atual });
    if (chk.error) return aviso('A senha anterior não confere.');
    var up = await sb.auth.updateUser({ password: nova });
    if (up.error) return aviso('Não foi possível trocar a senha: ' + up.error.message);
    E.log('USR-' + meuPerfil.usuario, 'Senha alterada pelo próprio usuário');
    E.atividade('Senha do usuário ' + meuPerfil.usuario + ' alterada', 'o');
    E.salvar(); E.fecharModal();
    aviso('<b>Senha alterada.</b> Use a nova senha no próximo acesso.');
  }

  /* ---------- ligação com a tela ---------- */
  // Enquanto a sessão salva é conferida, esconde o formulário de login e mostra "Carregando…"
  function carregando(sim) {
    var box = document.querySelector('.login-box');
    var el = document.getElementById('erpCarregando');
    if (sim) {
      if (box) box.style.visibility = 'hidden';
      if (!el) {
        el = document.createElement('div'); el.id = 'erpCarregando';
        el.setAttribute('style', 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#f4f7f8;z-index:9999;font:15px system-ui,sans-serif;color:#33424a');
        el.innerHTML = '<div style="width:34px;height:34px;border-radius:50%;border:3px solid #cfdde1;border-top-color:#0f5f6b;animation:erpGira 0.8s linear infinite"></div><div>Carregando…</div><style>@keyframes erpGira{to{transform:rotate(360deg)}}</style>';
        document.body.appendChild(el);
      }
    } else {
      if (box) box.style.visibility = '';
      if (el) el.remove();
    }
  }
  function adaptarTelaDeLogin() {
    var demo = document.querySelector('.login-box .demo'); if (demo) demo.style.display = 'none';
  }
  function instalar() {
    E = window.__ERP;
    adaptarTelaDeLogin();
    // Login: troca a conferência local pela do Supabase Auth
    document.addEventListener('submit', async function (ev) {
      if (!ev.target || ev.target.id !== 'loginForm') return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      var email = paraEmail(document.getElementById('userIn').value);
      var senha = document.getElementById('passIn').value;
      var b = ev.target.querySelector('button[type=submit]'); if (b) b.disabled = true;
      try {
        var r = await sb.auth.signInWithPassword({ email: email, password: senha });
        if (r.error) { erroLogin('Usuário ou senha inválidos.'); return; }
        document.getElementById('loginError').classList.add('hidden');
        await aposLogin(r.data.user);
      } catch (e) {
        console.error(e); registrarErro(e, 'login'); erroLogin('Não foi possível entrar: ' + (e.message || e));
      } finally { if (b) b.disabled = false; }
    }, true);
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('#logoutBtn')) {
        ativo = false; if (canal) { sb.removeChannel(canal); canal = null; }
        sb.auth.signOut(); status('', '#999');
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
        return; // o ERP segue com a saída normal
      }
      var bu = t.closest('#btnUser');
      if (bu) {
        if (bu.__nuvemOk) { bu.__nuvemOk = false; return; }
        ev.preventDefault(); ev.stopImmediatePropagation();
        salvarUsuarioNaNuvem(bu); return;
      }
      var bp = t.closest('#btnPw');
      if (bp) { ev.preventDefault(); ev.stopImmediatePropagation(); trocarSenhaNaNuvem(bp); }
    }, true);
    // Sessão ainda válida (ex.: F5): entra direto, sem mostrar a tela de login enquanto carrega
    var temSessao = false;
    try { temSessao = !!localStorage.getItem('precisamec-erp-sessao'); } catch (e) { }
    if (temSessao) carregando(true);
    sb.auth.getSession().then(function (r) {
      var u = r.data && r.data.session && r.data.session.user;
      if (!u) { carregando(false); return; }
      aposLogin(u).catch(function (e) { console.error(e); registrarErro(e, 'sessao'); erroLogin('Não foi possível carregar os dados: ' + (e.message || e)); })
        .then(function () { carregando(false); });
    }, function () { carregando(false); });
    window.addEventListener('online', function () { if (ativo) agendar(); });
  }

  /* ---------- anexos: Storage do Supabase (bucket privado "anexos") ---------- */
  // Cada anexo é guardado como está no navegador ({id, nome, tipo, tamanho, base64}).
  var BUCKET = 'anexos';
  function caminhoAnexo(id) { return String(id).replace(/[^A-Za-z0-9._-]/g, '_') + '.json'; }
  async function enviarAnexo(reg) {
    if (!reg || !reg.id) return;
    var blob = new Blob([JSON.stringify(reg)], { type: 'application/json' });
    var r = await sb.storage.from(BUCKET).upload(caminhoAnexo(reg.id), blob, { upsert: true, contentType: 'application/json' });
    if (r.error) throw r.error;
  }
  var filaAnexos = [];
  function anexoSalvo(reg) {
    if (!ativo) return;
    enviarAnexo(reg).catch(function (e) {
      console.error('[Supabase] anexo não enviado', e);
      filaAnexos.push(reg); status('Anexo pendente · tentando de novo', '#c0392b');
      setTimeout(reenviarAnexos, 10000);
    });
  }
  function reenviarAnexos() {
    var fila = filaAnexos.splice(0);
    fila.forEach(anexoSalvo);
  }
  function anexoRemovido(id) {
    if (ativo) sb.storage.from(BUCKET).remove([caminhoAnexo(id)]).catch(function () { });
  }
  // Lê do navegador; se não estiver aqui (anexo de outro computador), baixa do banco e guarda uma cópia.
  async function lerAnexo(id, lerLocal, gravarLocal) {
    var local = await lerLocal(id).catch(function () { return null; });
    if (local) return local;
    var r = await sb.storage.from(BUCKET).download(caminhoAnexo(id));
    if (r.error || !r.data) return null;
    var reg = JSON.parse(await r.data.text());
    try { await gravarLocal(reg); } catch (e) { }
    return reg;
  }
  // Na migração: envia todos os anexos que estão no IndexedDB deste navegador.
  function lerTodosAnexosLocais() {
    return new Promise(function (ok) {
      if (!window.indexedDB) return ok([]);
      var req = indexedDB.open('precisamec-maestro', 1);
      req.onupgradeneeded = function () { var d = req.result; if (!d.objectStoreNames.contains('anexos')) d.createObjectStore('anexos', { keyPath: 'id' }); };
      req.onerror = function () { ok([]); };
      req.onsuccess = function () {
        try {
          var g = req.result.transaction('anexos', 'readonly').objectStore('anexos').getAll();
          g.onsuccess = function () { ok(g.result || []); }; g.onerror = function () { ok([]); };
        } catch (e) { ok([]); }
      };
    });
  }
  async function migrarAnexos() {
    var todos = await lerTodosAnexosLocais(), falhas = 0;
    for (var i = 0; i < todos.length; i++) {
      status('Enviando anexos ' + (i + 1) + '/' + todos.length + '…', '#e0a100');
      try { await enviarAnexo(todos[i]); } catch (e) { falhas++; filaAnexos.push(todos[i]); }
    }
    if (falhas) { setTimeout(reenviarAnexos, 10000); aviso(falhas + ' anexo(s) não foram enviados agora; o sistema tenta de novo sozinho.'); }
    return todos.length - falhas;
  }

  // Chamado pelo ERP a cada gravação (função D) e nas funções de anexos
  window.ERP_NUVEM = {
    salvou: agendar, ativo: function () { return ativo; }, cliente: sb,
    anexoSalvo: anexoSalvo, anexoRemovido: anexoRemovido, lerAnexo: lerAnexo
  };

  (function esperar() {
    if (window.__ERP && document.getElementById('loginForm')) instalar();
    else setTimeout(esperar, 50);
  })();
})();
