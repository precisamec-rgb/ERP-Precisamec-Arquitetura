/* GASTOS-CARTAO · DADOS: único lugar que grava e lê os gastos no cartão e os reembolsos. As telas só usam window.zzGcDados.
   - nuvem: tabelas e bucket próprios no Supabase. Toda gravação passa pela função cartao_acao do banco, que
     confere perfil, dono e situação e escreve o histórico (supabase/migrations/20261222000100_gastos_cartao.sql e 20261222000200_cartoes_direcao.sql e 20261223000100_cartao_financeiro_lanca.sql e 20261230000100_cartao_finalizar_excluir.sql).
     Os reembolsos usam a função irmã reembolso_acao (20261223000400_reembolsos.sql e 20261224000100_reembolso_itens.sql), que também cria o título A pagar;
   - local: sem Supabase configurado (cópia de teste). As mesmas regras rodam aqui e tudo fica no IndexedDB. */
(function () {
  var BUCKET = 'comprovantes-cartao';
  function eu() { var a = window.__zzPrgApi; return a && a.T(); }
  function sb() { return window.ERP_SUPABASE_CLIENTE; }
  function copia(v) { return JSON.parse(JSON.stringify(v)); }
  function novoId() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); }

  /* ---------- IndexedDB: pendentes (o que foi digitado e ainda não foi salvo), arquivos e estado do modo local ---------- */
  var abrindo = null;
  function banco() {
    return abrindo || (abrindo = new Promise(function (ok, erro) {
      var r = indexedDB.open('precisamec-gastos-cartao', 1);
      r.onupgradeneeded = function () { ['pendentes', 'arquivos', 'estado'].forEach(function (n) { r.result.createObjectStore(n); }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { abrindo = null; erro(r.error); };
    }));
  }
  function idb(loja, modo, fn) {
    return banco().then(function (d) {
      return new Promise(function (ok, erro) {
        var t = d.transaction(loja, modo), q = fn(t.objectStore(loja));
        t.oncomplete = function () { ok(q && q.result); };
        t.onerror = t.onabort = function () { erro(t.error || new Error('Falha ao gravar neste aparelho')); };
      });
    });
  }
  function ler(loja, k) { return idb(loja, 'readonly', function (s) { return s.get(k); }); }
  function por(loja, k, v) { return idb(loja, 'readwrite', function (s) { return s.put(v, k); }); }
  function tirar(loja, k) { return idb(loja, 'readwrite', function (s) { return s.delete(k); }); }

  /* ---------- Supabase ---------- */
  function falha(e) {
    var m = String((e && e.message) || e);
    return new Error(/fetch|network|load failed|timeout/i.test(m) ? 'Sem conexão com o banco de dados.' : m);
  }
  async function todos(tabela) {
    for (var out = [], de = 0; ; de += 1000) {
      var r = await sb().from(tabela).select('*').order('id').range(de, de + 999);
      if (r.error) throw falha(r.error);
      out = out.concat(r.data); if (r.data.length < 1000) return out;
    }
  }
  var nuvem = {
    carregar: async function () {
      var fd = /^(financeiro|diretoria)$/.test(eu().perfil);
      var r = await Promise.all([todos('gastos_cartao'), fd ? todos('relatorios_cartao') : [], todos('cartoes_credito'), todos('cartao_alocacoes'), todos('reembolsos')]);
      return { gastos: r[0], relatorios: r[1], cartoes: r[2], alocacoes: r[3], reembolsos: r[4] };
    },
    eventos: async function (id) {
      var r = await sb().from('cartao_eventos').select('*').eq('registro', id).order('id');
      if (r.error) throw falha(r.error); return r.data;
    },
    acao: async function (acao, dados) {
      var r = await sb().rpc(/^reembolso_/.test(acao) ? 'reembolso_acao' : 'cartao_acao', { p_acao: acao, p_dados: dados });
      if (r.error) throw falha(r.error); return r.data;
    },
    /* itens [{valor,data}] que já existem em outro lançamento enviado: [{i, tipo, id}]; id vazio = é de outra pessoa */
    duplicados: async function (itens, id) {
      var r = await sb().rpc('cartao_duplicados', { p_itens: itens, p_id: id || '' });
      if (r.error) throw falha(r.error); return r.data;
    },
    subir: async function (arq) {
      var s = await sb().auth.getSession(), u = s.data && s.data.session && s.data.session.user;
      if (!u) throw new Error('Sua sessão terminou. Entre de novo; o que você digitou fica guardado neste aparelho.');
      var caminho = u.id + '/' + arq.id + (arq.tipo === 'application/pdf' ? '.pdf' : arq.tipo === 'image/png' ? '.png' : '.jpg');
      var r = await sb().storage.from(BUCKET).upload(caminho, arq.blob, { contentType: arq.tipo, upsert: false });
      /* já existe = a tentativa anterior chegou; o nome é único por arquivo */
      if (r.error && !/exist|duplicate/i.test(r.error.message || '')) throw falha(r.error);
      return caminho;
    },
    arquivo: async function (caminho) { var r = await sb().storage.from(BUCKET).download(caminho); if (r.error) throw falha(r.error); return r.data; },
    apagar: function (caminho) { return sb().storage.from(BUCKET).remove([caminho]); },
    ouvir: function (cb) {
      var c = sb().channel('gastos-cartao-' + novoId());
      ['gastos_cartao', 'relatorios_cartao', 'cartoes_credito', 'cartao_alocacoes', 'reembolsos'].forEach(function (t) { c.on('postgres_changes', { event: '*', schema: 'public', table: t }, cb); });
      c.subscribe(); return function () { sb().removeChannel(c); };
    }
  };

  /* ---------- modo local: as mesmas regras do banco ---------- */
  var PERFIL = { diretoria: 'Direção', financeiro: 'Financeiro', encarregado: 'Encarregado', supervisor: 'Supervisão', comercial: 'Comercial', administrativo: 'Administrativo', almoxarife: 'Almoxarifado', rh: 'Recursos Humanos' };
  var CATEGORIAS = ['Combustível', 'Alimentação', 'Hospedagem', 'Material', 'Ferramenta', 'Manutenção de veículo', 'Pedágio/Estacionamento', 'Outros'], FORMAS = ['PIX', 'Transferência', 'Dinheiro'];
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function txt(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }
  function nega(cond, msg) { if (cond) throw new Error(msg); }
  function regras(s, u, acao, d) {
    var agora = new Date().toISOString(), quem = u.nome + ' (' + (PERFIL[u.perfil] || u.perfil) + ')', fin = /^(financeiro|diretoria)$/.test(u.perfil); /* a Direção tem todos os acessos */
    var numero = function (p, n) { s.num[p] = (s.num[p] || 0) + 1; return p + '-' + String(s.num[p]).padStart(n, '0'); };
    var log = function (reg, a, motivo) { s.eventos.push({ id: s.eventos.length + 1, registro: reg, acao: a, motivo: motivo || '', quem: quem, quando: agora }); };
    var achar = function (l, id) { return s[l].find(function (x) { return x.id === id; }); };
    var mudou = function (x) { nega(d.desde && d.desde !== x.desde, 'O registro mudou enquanto a tela estava aberta. Confira de novo.'); };
    var dele = function (r) { return s.gastos.filter(function (g) { return g.relatorio === r.id; }); };
    var motivo = txt(d.motivo, 2000), g, r;

    if (acao === 'gasto_salvar') {
      nega(!/^(encarregado|supervisor|financeiro|diretoria)$/.test(u.perfil), 'Só Encarregado, Supervisão, Financeiro e Direção lançam gastos no cartão.');
      g = d.id ? s.gastos.find(function (x) { return x.id === d.id && x.usuario === u.u; }) : s.gastos.find(function (x) { return x.chave === d.chave && x.usuario === u.u; });
      nega(d.id && !g, 'Gasto não encontrado.');
      if (g && !d.id && d.enviar && g.situacao === 'conferencia') return { id: g.id };
      nega(g && !/^(rascunho|devolvido)$/.test(g.situacao), 'Este gasto já foi enviado e não pode ser editado.');
      var n = { valor: Number(d.valor) > 0 ? Math.round(Number(d.valor) * 100) / 100 : null, justificativa: txt(d.justificativa, 2000), data: d.data || null, cartao: d.cartao || null, estabelecimento: txt(d.estabelecimento), categoria: d.categoria || '', sem_obra: !!d.sem_obra, obra: d.sem_obra ? null : d.obra || null, comprovantes: d.comprovantes || [] };
      nega(n.data && n.data > hoje(), 'A data da compra não pode ser futura.');
      nega(n.categoria && CATEGORIAS.indexOf(n.categoria) < 0, 'Categoria inválida.');
      nega(n.cartao && !s.alocacoes.some(function (a) { return a.cartao === n.cartao && a.usuario === u.u && (!n.data || (n.data >= a.inicio && (!a.fim || n.data <= a.fim))); }), 'Este cartão não estava com você na data da compra.');
      if (d.enviar) {
        var falta = [[!n.comprovantes.length, 'comprovante'], [!n.valor, 'valor'], [!n.justificativa, 'justificativa'], [!n.data, 'data da compra'], [!n.cartao, 'cartão'], [!n.estabelecimento, 'estabelecimento'], [!n.categoria, 'categoria'], [!n.obra && !n.sem_obra, 'obra']].filter(function (x) { return x[0]; });
        nega(falta.length, 'Falta preencher: ' + falta.map(function (x) { return x[1]; }).join(', ') + '.');
      }
      var criou = !g;
      if (criou) { g = { id: numero('GC', 4), chave: d.chave, dono: u.u, usuario: u.u, nome: u.nome, perfil: u.perfil, situacao: 'rascunho', desde: agora, motivo: '', criado_em: agora, enviado_em: null, conferido_nome: null, conferido_em: null, relatorio: null, relatorio_com: null }; s.gastos.push(g); log(g.id, 'Gasto criado'); }
      Object.assign(g, n);
      if (d.enviar) { log(g.id, g.enviado_em ? 'Corrigido e reenviado ao Financeiro' : 'Enviado ao Financeiro'); Object.assign(g, { situacao: 'conferencia', desde: agora, enviado_em: agora, motivo: '' }); }
      else if (!criou) log(g.id, g.situacao === 'devolvido' ? 'Correção salva, ainda não reenviada' : 'Rascunho alterado');
      return { id: g.id };
    }
    if (acao === 'gasto_excluir') {
      g = achar('gastos', d.id); nega(!g || g.usuario !== u.u, 'Gasto não encontrado.');
      nega(g.situacao !== 'rascunho' || g.enviado_em, 'Só rascunhos nunca enviados podem ser excluídos.');
      s.gastos.splice(s.gastos.indexOf(g), 1); log(g.id, 'Rascunho excluído'); return { id: g.id };
    }
    if (acao === 'gasto_objeto') {
      nega(!fin, 'Só o Financeiro e a Direção trocam o objeto de custo.');
      g = achar('gastos', d.id); nega(!g || !/^(aprovado|em_relatorio|encerrado)$/.test(g.situacao), 'O objeto de custo é escolhido na conferência.'); mudou(g);
      nega(!d.objeto, 'Escolha o objeto de custo.');
      if (d.objeto !== g.objeto) { log(g.id, 'Objeto de custo trocado: ' + (window.zzObjNome(g.objeto) || 'nenhum') + ' → ' + window.zzObjNome(d.objeto)); g.objeto = d.objeto; }
      return { id: g.id };
    }
    if (acao === 'gasto_conferir') {
      nega(!fin, 'Só o Financeiro e a Direção conferem os gastos.');
      g = achar('gastos', d.id); nega(!g || !g.enviado_em, 'Gasto não encontrado.'); mudou(g);
      nega(g.usuario === u.u, 'Ninguém pode conferir um gasto lançado por si mesmo.');
      if (d.decisao === 'aprovar') {
        nega(g.situacao !== 'conferencia', 'Este gasto não está aguardando conferência.');
        nega(!d.objeto, 'Escolha o objeto de custo.');
        Object.assign(g, { situacao: 'aprovado', objeto: d.objeto, desde: agora, motivo: '', conferido_nome: u.nome, conferido_em: agora }); log(g.id, 'Conferido e aprovado; objeto de custo ' + window.zzObjNome(d.objeto));
      } else {
        nega(!/^(devolver|reprovar)$/.test(d.decisao), 'Decisão inválida.'); nega(!motivo, 'Informe o motivo.');
        r = g.relatorio && achar('relatorios', g.relatorio);
        nega(!(/^(conferencia|aprovado)$/.test(g.situacao) || (r && /^(rascunho|devolvido)$/.test(r.situacao))), 'Este gasto não pode ser devolvido nem reprovado agora.');
        if (r) { r.em_questao = r.em_questao.filter(function (x) { return x !== g.id; }); log(r.id, 'Gasto ' + g.id + ' retirado do relatório'); log(g.id, 'Retirado do relatório ' + r.id); }
        Object.assign(g, { situacao: d.decisao === 'devolver' ? 'devolvido' : 'reprovado', desde: agora, motivo: motivo, relatorio: null, relatorio_com: null, conferido_nome: u.nome, conferido_em: agora });
        log(g.id, d.decisao === 'devolver' ? 'Devolvido para correção' : 'Reprovado na conferência', motivo);
      }
      return { id: g.id };
    }
    if (acao === 'reembolso_salvar') {
      var bs = s.reembolsos;
      g = d.id ? bs.find(function (x) { return x.id === d.id && x.usuario === u.u; }) : bs.find(function (x) { return x.chave === d.chave && x.usuario === u.u; });
      nega(d.id && !g, 'Reembolso não encontrado.');
      if (g && !d.id && d.enviar && g.situacao === 'conferencia') return { id: g.id };
      nega(g && !/^(rascunho|devolvido)$/.test(g.situacao), 'Este reembolso já foi enviado e não pode ser editado.');
      var lista = d.itens && d.itens.length ? d.itens : [d], fal = []; nega(lista.length > 40, 'São no máximo 40 itens por reembolso.');
      var its = lista.map(function (x, i) {
        var y = { valor: Number(x.valor) > 0 ? Math.round(Number(x.valor) * 100) / 100 : null, data: x.data || null, descricao: txt(x.descricao, 300), estabelecimento: txt(x.estabelecimento), categoria: x.categoria || '', comprovantes: x.comprovantes || [] };
        nega(y.data && y.data > hoje(), 'A data da compra não pode ser futura.');
        nega(y.categoria && CATEGORIAS.indexOf(y.categoria) < 0, 'Categoria inválida.');
        [[!y.comprovantes.length, 'comprovante'], [!y.valor, 'valor'], [!y.data, 'data da compra'], [!y.descricao, 'o que foi comprado'], [!y.categoria, 'categoria']].forEach(function (f) { if (f[0]) fal.push(f[1] + (lista.length > 1 ? ' (item ' + (i + 1) + ')' : '')); });
        return y;
      });
      var unico = function (c) { return its.map(function (x) { return x[c]; }).filter(function (x, i, l) { return x && l.indexOf(x) === i; }); };
      var cs = unico('categoria'), nomes = its.map(function (x) { return x.descricao; }).filter(Boolean);
      /* o resumo da solicitação sai sempre dos itens */
      var m = { itens: its, valor: its.reduce(function (t, x) { return t + Math.round((x.valor || 0) * 100); }, 0) / 100 || null, data: unico('data').sort().pop() || null, descricao: (nomes[0] || '') + (nomes[0] && its.length > 1 ? ' e mais ' + (its.length - 1) + (its.length > 2 ? ' itens' : ' item') : ''),
        estabelecimento: txt(unico('estabelecimento').join(', ')), categoria: cs.length > 1 ? 'Várias categorias' : cs[0] || '', comprovantes: its.reduce(function (l, x) { return l.concat(x.comprovantes); }, []), justificativa: txt(d.justificativa, 2000), sem_obra: !!d.sem_obra, obra: d.sem_obra ? null : d.obra || null, pix: txt(d.pix, 120) };
      nega(m.comprovantes.length > 40, 'São no máximo 40 comprovantes por reembolso.');
      if (d.enviar) {
        [[!m.obra && !m.sem_obra, 'obra'], [!m.pix, 'chave Pix'], [!m.justificativa, 'justificativa']].forEach(function (f) { if (f[0]) fal.push(f[1]); });
        nega(fal.length, 'Falta preencher: ' + fal.join(', ') + '.');
      }
      var nasceu = !g;
      if (nasceu) { g = { id: numero('RB', 4), chave: d.chave, dono: u.u, usuario: u.u, nome: u.nome, perfil: u.perfil, situacao: 'rascunho', desde: agora, motivo: '', criado_em: agora, enviado_em: null, conferido_nome: null, conferido_em: null, titulo: null }; bs.push(g); log(g.id, 'Reembolso criado'); }
      Object.assign(g, m);
      if (d.enviar) { log(g.id, g.enviado_em ? 'Corrigido e reenviado ao Financeiro' : 'Enviado ao Financeiro'); Object.assign(g, { situacao: 'conferencia', desde: agora, enviado_em: agora, motivo: '' }); }
      else if (!nasceu) log(g.id, g.situacao === 'devolvido' ? 'Correção salva, ainda não reenviada' : 'Rascunho alterado');
      return { id: g.id };
    }
    if (acao === 'reembolso_excluir') {
      g = achar('reembolsos', d.id); nega(!g || g.usuario !== u.u, 'Reembolso não encontrado.');
      nega(g.situacao !== 'rascunho' || g.enviado_em, 'Só rascunhos nunca enviados podem ser excluídos.');
      s.reembolsos.splice(s.reembolsos.indexOf(g), 1); log(g.id, 'Rascunho excluído'); return { id: g.id };
    }
    if (acao === 'reembolso_conferir') {
      nega(!fin, 'Só o Financeiro e a Direção conferem os reembolsos.');
      g = achar('reembolsos', d.id); nega(!g || !g.enviado_em, 'Reembolso não encontrado.'); mudou(g);
      nega(g.usuario === u.u, 'Ninguém pode conferir um reembolso lançado por si mesmo.');
      nega(g.situacao !== 'conferencia', 'Este reembolso não está aguardando conferência.');
      if (d.marcas) {
        nega(d.marcas.length !== g.itens.length, 'Este reembolso mudou enquanto a tela estava aberta. Confira de novo.');
        d.marcas.forEach(function (m, i) { nega(m && !m.ok && !txt(m.motivo), 'Justifique por que o item ' + (i + 1) + ' não está conforme.'); });
        nega(d.decisao === 'aprovar' && d.marcas.some(function (m) { return m && !m.ok; }), 'Há item não conforme.');
        nega(d.decisao === 'aprovar' && d.marcas.indexOf(null) >= 0, 'Marque todos os itens antes de aprovar.');
        nega(d.decisao !== 'aprovar' && !txt(d.motivo), 'Informe o motivo.');
        g.itens.forEach(function (x, i) { var m = d.marcas[i]; delete x.conferencia; if (m) x.conferencia = { ok: !!m.ok, motivo: m.ok ? '' : txt(m.motivo, 500) }; });
      }
      if (d.decisao === 'aprovar') {
        nega(!d.vencimento, 'Informe até quando pagar.'); nega(d.vencimento < hoje(), 'A data para pagar não pode ser anterior a hoje.');
        nega(FORMAS.indexOf(d.forma) < 0, 'Escolha a forma de pagamento.'); nega(!d.categoria, 'Escolha a categoria do título.');
        nega(!d.objeto, 'Escolha o objeto de custo do título.');
        var tit = window.__zzPrgApi.reeTitulo({ descricao: 'Reembolso ' + g.id + ' · ' + g.descricao, parte: g.nome, valor: g.valor, vencimento: d.vencimento, competencia: g.data.slice(0, 7), forma: d.forma, categoria: d.categoria, obra: g.obra || '', objeto: d.objeto, reembolso: g.id });
        Object.assign(g, { situacao: 'aprovado', desde: agora, motivo: '', titulo: tit, conferido_nome: u.nome, conferido_em: agora });
        log(g.id, 'Conferido e aprovado; título ' + tit + ' criado para pagar até ' + d.vencimento.split('-').reverse().join('/')); return { id: g.id, titulo: tit };
      }
      nega(!/^(devolver|reprovar)$/.test(d.decisao), 'Decisão inválida.'); nega(!motivo, 'Informe o motivo.');
      Object.assign(g, { situacao: 'devolvido', desde: agora, motivo: motivo, conferido_nome: u.nome, conferido_em: agora });
      log(g.id, 'Reprovado na conferência; voltou para correção', motivo); return { id: g.id };
    }
    if (acao === 'relatorio_salvar') {
      nega(!fin, 'Só o Financeiro e a Direção montam relatórios.');
      nega(!d.inicio || !d.fim || d.fim < d.inicio, 'Informe um período válido.');
      if (d.id) { r = achar('relatorios', d.id); nega(!r, 'Relatório não encontrado.'); nega(!/^(rascunho|devolvido)$/.test(r.situacao), 'Este relatório não pode ser alterado agora.'); mudou(r); }
      var ids = (d.gastos || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
      var ruins = ids.filter(function (id) { var x = achar('gastos', id); return !x || !(x.situacao === 'aprovado' || (r && x.situacao === 'em_relatorio' && x.relatorio === r.id)); });
      nega(ruins.length, 'Gasto já incluído em outro relatório ou não aprovado: ' + ruins.join(', ') + '.');
      nega(ids.some(function (id) { var x = achar('gastos', id); return x.data < d.inicio || x.data > d.fim; }), 'Há gasto fora do período do relatório.');
      nega(d.enviar && !ids.length, 'Inclua pelo menos um gasto no relatório.');
      if (!r) { r = { id: numero('RGC', 4), situacao: 'rascunho', desde: agora, motivo: '', em_questao: [], criado_nome: u.nome, criado_em: agora, enviado_nome: null, enviado_em: null, decidido_nome: null, decidido_em: null }; s.relatorios.push(r); log(r.id, 'Relatório criado'); }
      dele(r).forEach(function (x) { if (ids.indexOf(x.id) < 0) { Object.assign(x, { situacao: 'aprovado', desde: agora, relatorio: null, relatorio_com: null }); log(x.id, 'Retirado do relatório ' + r.id); log(r.id, 'Gasto ' + x.id + ' retirado do relatório'); } });
      ids.forEach(function (id) { var x = achar('gastos', id); if (!x.relatorio) { Object.assign(x, { situacao: 'em_relatorio', desde: agora, relatorio: r.id, relatorio_com: 'financeiro' }); log(id, 'Incluído no relatório ' + r.id); log(r.id, 'Gasto ' + id + ' incluído no relatório'); } });
      Object.assign(r, { inicio: d.inicio, fim: d.fim, filtro: d.filtro || {}, observacoes: txt(d.observacoes, 4000), em_questao: r.em_questao.filter(function (x) { return ids.indexOf(x) >= 0; }) });
      if (d.enviar) {
        log(r.id, r.enviado_em ? 'Reenviado para aprovação da Direção' : 'Enviado para aprovação da Direção');
        Object.assign(r, { situacao: 'direcao', desde: agora, enviado_em: agora, enviado_nome: u.nome, motivo: '', em_questao: [] });
        dele(r).forEach(function (x) { x.relatorio_com = 'direcao'; x.desde = agora; });
      }
      return { id: r.id };
    }
    if (acao === 'relatorio_excluir') {
      nega(!fin, 'Só o Financeiro e a Direção excluem rascunhos de relatório.');
      r = achar('relatorios', d.id); nega(!r, 'Relatório não encontrado.');
      nega(r.situacao !== 'rascunho' || r.enviado_em, 'Só rascunhos nunca enviados podem ser excluídos.');
      dele(r).forEach(function (x) { Object.assign(x, { situacao: 'aprovado', desde: agora, relatorio: null, relatorio_com: null }); log(x.id, 'Retirado do relatório ' + r.id + ' (rascunho excluído)'); });
      s.relatorios.splice(s.relatorios.indexOf(r), 1); log(r.id, 'Rascunho excluído'); return { id: r.id };
    }
    if (acao === 'relatorio_decidir') {
      nega(u.perfil !== 'diretoria', 'Só a Direção decide os relatórios.');
      r = achar('relatorios', d.id); nega(!r, 'Relatório não encontrado.'); nega(r.situacao !== 'direcao', 'Este relatório não está aguardando a Direção.'); mudou(r);
      if (d.decisao === 'aprovar') {
        nega(dele(r).some(function (x) { return x.usuario === u.u; }), 'Ninguém pode aprovar gasto lançado por si mesmo.');
        Object.assign(r, { situacao: 'aprovado', desde: agora, decidido_nome: u.nome, decidido_em: agora, motivo: '' }); log(r.id, 'Relatório aprovado pela Direção');
        dele(r).forEach(function (x) { Object.assign(x, { situacao: 'encerrado', desde: agora, relatorio_com: null }); log(x.id, 'Encerrado: relatório ' + r.id + ' aprovado pela Direção'); });
      } else {
        nega(d.decisao !== 'devolver', 'Decisão inválida.'); nega(!motivo, 'Informe o motivo.');
        var q = dele(r).map(function (x) { return x.id; }).filter(function (x) { return (d.gastos || []).indexOf(x) >= 0; }).sort();
        Object.assign(r, { situacao: 'devolvido', desde: agora, decidido_nome: u.nome, decidido_em: agora, motivo: motivo, em_questao: q });
        log(r.id, 'Devolvido ao Financeiro pela Direção' + (q.length ? ' (gastos em questão: ' + q.join(', ') + ')' : ''), motivo);
        dele(r).forEach(function (x) { x.relatorio_com = 'financeiro'; x.desde = agora; }); q.forEach(function (x) { log(x, 'Marcado pela Direção no relatório ' + r.id, motivo); });
      }
      return { id: r.id };
    }
    if (acao === 'cartao_salvar') {
      nega(!fin, 'Só o Financeiro e a Direção cadastram cartões.');
      var c = { apelido: txt(d.apelido, 80), bandeira: txt(d.bandeira, 80), final: String(d.final || ''), limite: d.limite ? Number(d.limite) : null, ativo: d.ativo !== false };
      nega(!c.apelido || !c.bandeira, 'Informe o apelido e o banco/bandeira do cartão.');
      nega(!/^\d{4}$/.test(c.final), 'Informe somente os 4 últimos dígitos do cartão.');
      nega(/\d{8}/.test(c.apelido.replace(/[\s.-]/g, '')) || /\d{8}/.test(c.bandeira.replace(/[\s.-]/g, '')), 'Não escreva o número do cartão. Use somente os 4 últimos dígitos.');
      var k = d.id && achar('cartoes', d.id); nega(d.id && !k, 'Cartão não encontrado.');
      nega(k && k.finalizado_em, 'Este cartão está finalizado. Reative antes de editar.');
      nega(k && !c.ativo && k.responsavel, 'Este cartão ainda está com alguém. Registre a devolução antes de inativar.');
      if (k) { Object.assign(k, c); log(k.id, 'Cadastro alterado: ' + (c.ativo ? 'ativo' : 'inativo') + (c.limite ? ', limite R$ ' + c.limite.toFixed(2) : ', sem limite')); }
      else { k = Object.assign({ id: numero('CTC', 3), responsavel: null }, c); s.cartoes.push(k); log(k.id, 'Cartão cadastrado'); }
      return { id: k.id };
    }
    if (/^cartao_(finalizar|reativar|excluir)$/.test(acao)) {
      nega(!fin, 'Só o Financeiro e a Direção finalizam, reativam ou excluem cartões.');
      var kf = achar('cartoes', d.id), dela = function (x) { return x.cartao === d.id; }; nega(!kf, 'Cartão não encontrado.');
      if (acao === 'cartao_finalizar') {
        nega(kf.finalizado_em, 'Este cartão já está finalizado.');
        nega('de' in d && (d.de || null) !== kf.responsavel, 'Este cartão mudou de mão enquanto a tela estava aberta. Confira de novo.');
        nega(!d.data || d.data > hoje(), 'Informe a data, que não pode ser futura.');
        nega(s.alocacoes.some(function (x) { return dela(x) && (x.fim || x.inicio) > d.data; }), 'A data é anterior à última movimentação deste cartão.');
        nega(s.gastos.some(function (x) { return dela(x) && x.data > d.data; }), 'Há gasto lançado neste cartão depois desta data.');
        var ab = s.alocacoes.find(function (x) { return dela(x) && !x.fim; }); if (ab) { ab.fim = d.data; ab.recebido_nome = u.nome; }
        Object.assign(kf, { ativo: false, responsavel: null, finalizado_em: d.data, finalizado_motivo: motivo.slice(0, 500), finalizado_nome: u.nome });
        log(kf.id, 'Cartão finalizado em ' + d.data.split('-').reverse().join('/') + (ab ? ', devolvido por ' + ab.nome : ''), motivo.slice(0, 500));
      } else if (acao === 'cartao_reativar') {
        nega(!kf.finalizado_em, 'Este cartão não está finalizado.');
        Object.assign(kf, { ativo: true, finalizado_em: null, finalizado_motivo: '', finalizado_nome: null }); log(kf.id, 'Cartão reativado');
      } else {
        nega(s.gastos.some(dela), 'Este cartão já tem gasto lançado e não pode ser excluído. Use Finalizar para guardar o histórico.');
        s.alocacoes = s.alocacoes.filter(function (x) { return !dela(x); }); s.cartoes.splice(s.cartoes.indexOf(kf), 1); log(kf.id, 'Cartão excluído: ' + kf.apelido + ' •••• ' + kf.final);
      }
      return { id: d.id };
    }
    if (acao === 'cartao_alocar') {
      nega(!fin, 'Só o Financeiro e a Direção alocam cartões.');
      var kk = achar('cartoes', d.id), para = d.usuario || null; nega(!kk, 'Cartão não encontrado.');
      nega(!d.data || d.data > hoje(), 'Informe a data, que não pode ser futura.');
      nega('de' in d && (d.de || null) !== kk.responsavel, 'Este cartão mudou de mão enquanto a tela estava aberta. Confira de novo.');
      nega(para === kk.responsavel, 'O cartão já está com esta pessoa.');
      nega(s.alocacoes.some(function (x) { return x.cartao === kk.id && (x.fim || x.inicio) > d.data; }), 'A data é anterior à última movimentação deste cartão.');
      nega(para && !kk.ativo, 'Cartão inativo não pode ser entregue.');
      var pes = para && (/^COL-/.test(para) ? (window.__ERP.w.colaboradores || []).find(function (x) { return x.id === para; }) : (window.__ERP.w.usuarios || []).find(function (x) { return x.u === para && x.ativo !== false; })); nega(para && !pes, 'Escolha um colaborador do cadastro ou uma pessoa com acesso ativo.');
      s.alocacoes.forEach(function (x) { if (x.cartao === kk.id && !x.fim) { x.fim = d.data; x.recebido_nome = u.nome; } });
      if (para) s.alocacoes.push({ id: s.alocacoes.length + 1, cartao: kk.id, usuario: para, nome: pes.nome, inicio: d.data, fim: null, obs: txt(d.obs, 500), entregue_nome: u.nome, recebido_nome: null, criado_em: agora });
      kk.responsavel = para;
      log(kk.id, (para ? 'Entregue a ' + pes.nome : 'Devolvido, cartão disponível') + ' em ' + d.data.split('-').reverse().join('/'), txt(d.obs, 500));
      return { id: kk.id };
    }
    throw new Error('Ação desconhecida.');
  }
  async function estado() {
    var s = await ler('estado', 'dados');
    if (!s) {
      s = { gastos: [], relatorios: [], cartoes: [], alocacoes: [], eventos: [], num: {} };
      /* só a cópia de teste tem dados de exemplo (gastos-cartao/gerar-copia-de-teste.py) */
      if (window.zzGcExemplo) { s = await window.zzGcExemplo(s, function (k, b) { return por('arquivos', k, b); }); await por('estado', 'dados', s); }
    }
    s.reembolsos = s.reembolsos || [];
    return s;
  }
  function veGasto(u, g) { return u.perfil === 'diretoria' || g.usuario === u.u || (u.perfil === 'financeiro' && !!g.enviado_em); }
  var local = {
    carregar: async function () {
      var s = await estado(), u = eu(), fd = /^(financeiro|diretoria)$/.test(u.perfil);
      var gs = s.gastos.filter(function (g) { return veGasto(u, g); });
      return copia({ gastos: gs, reembolsos: s.reembolsos.filter(function (b) { return veGasto(u, b); }), relatorios: fd ? s.relatorios : [], alocacoes: s.alocacoes.filter(function (a) { return fd || a.usuario === u.u; }),
        cartoes: s.cartoes.filter(function (c) { return fd || s.alocacoes.some(function (a) { return a.cartao === c.id && a.usuario === u.u; }) || gs.some(function (g) { return g.cartao === c.id; }); }) });
    },
    eventos: async function (id) {
      var s = await estado(), u = eu(), g = s.gastos.concat(s.reembolsos).find(function (x) { return x.id === id; });
      if (u.perfil !== 'diretoria' && !(g ? veGasto(u, g) : u.perfil === 'financeiro')) return [];
      return s.eventos.filter(function (e) { return e.registro === id; });
    },
    acao: async function (acao, dados) { var s = await estado(), r = regras(s, eu(), acao, copia(dados)); await por('estado', 'dados', s); return r; },
    duplicados: async function (itens, id) {
      var s = await estado(), u = eu(), out = [];
      s.gastos.concat(s.reembolsos).forEach(function (g) {
        if (g.id === id || !g.enviado_em || g.situacao === 'reprovado') return;
        itens.forEach(function (x, i) { if (x.valor && x.data && (g.itens || [g]).some(function (y) { return y.data === x.data && Number(y.valor) === Number(x.valor); })) out.push({ i: i, tipo: g.id.slice(0, 2), id: veGasto(u, g) ? g.id : null }); });
      });
      return out;
    },
    subir: async function (arq) { var k = eu().u + '/' + arq.id; await por('arquivos', k, arq.blob); return k; },
    arquivo: async function (caminho) {
      var s = await estado(), u = eu(), meu = caminho.split('/')[0] === u.u;
      if (!meu && !s.gastos.concat(s.reembolsos).some(function (g) { return veGasto(u, g) && g.comprovantes.some(function (c) { return c.caminho === caminho; }); })) throw new Error('Sem acesso ao comprovante.');
      var b = await ler('arquivos', caminho); if (!b) throw new Error('Comprovante não encontrado neste aparelho.'); return b;
    },
    apagar: function (caminho) { return tirar('arquivos', caminho); },
    ouvir: function () { return function () { }; }
  };

  function meio() { return sb() ? nuvem : local; }
  var api = { novoId: novoId, CATEGORIAS: CATEGORIAS, FORMAS: FORMAS, hoje: hoje };
  Object.keys(nuvem).forEach(function (k) { api[k] = function (a, b) { return meio()[k](a, b); }; });
  /* o que foi digitado e ainda não foi salvo: fica neste aparelho, por usuário */
  /* o navegador do celular pode parar de responder ao armazenamento do aparelho: a cópia é um extra e não pode travar o formulário nem o salvar */
  function prazo(p) { return Promise.race([p, new Promise(function (ok, erro) { setTimeout(function () { erro(new Error('O armazenamento do aparelho não respondeu')); }, 3000); })]); }
  api.pendente = function (id) { return prazo(ler('pendentes', eu().u + '|' + (id || 'novo'))); };
  api.guardarPendente = function (id, v) { return prazo(por('pendentes', eu().u + '|' + (id || 'novo'), v)); };
  api.limparPendente = function (id) { return prazo(tirar('pendentes', eu().u + '|' + (id || 'novo'))); };
  window.zzGcDados = api;
})();
