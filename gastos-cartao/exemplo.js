/* Dados fictícios da CÓPIA DE TESTE de Gastos no Cartão. Não faz parte do index.html (ver gerar-copia-de-teste.py). */
(function () {
  var NOVOS = [{ u: 'marcos.teixeira', nome: 'Marcos Teixeira', perfil: 'encarregado' }, { u: 'renata.falcao', nome: 'Renata Falcão', perfil: 'supervisor' }];
  var t = setInterval(function () {
    var E = window.__ERP; if (!E || !E.w || !Array.isArray(E.w.usuarios)) return; clearInterval(t);
    NOVOS.forEach(function (n) { if (!E.w.usuarios.some(function (u) { return u.u === n.u; })) E.w.usuarios.push(Object.assign({ senha: 'demo123', ativo: true }, n)); }); E.posSync();
  }, 100);
  function dia(n) { var d = new Date(); d.setDate(d.getDate() - n); return d; }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function moeda(v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
  function cupom(g) {
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 720; c.height = 1000;
    x.fillStyle = '#d9d4cb'; x.fillRect(0, 0, 720, 1000); x.translate(360, 500); x.rotate(-.018); x.translate(-360, -500); x.fillStyle = '#fffef9'; x.fillRect(80, 50, 560, 900);
    x.fillStyle = '#222'; x.textAlign = 'center'; x.font = 'bold 34px monospace'; x.fillText(g.estabelecimento.toUpperCase(), 360, 130, 520); x.font = '22px monospace'; x.fillText('CNPJ 00.000.000/0000-00', 360, 170); x.fillText('COMPROVANTE ILUSTRATIVO', 360, 235);
    x.textAlign = 'left'; ['DATA: ' + g.data.split('-').reverse().join('/'), 'CARTAO: **** ' + g.fin, 'CREDITO A VISTA', '', g.categoria.toUpperCase(), '1 UN x ' + moeda(g.total)].forEach(function (l, i) { x.fillText(l, 120, 310 + i * 42, 480); });
    x.fillRect(120, 590, 480, 2); x.font = 'bold 40px monospace'; x.fillText('TOTAL R$ ' + moeda(g.total), 120, 660, 480);
    x.textAlign = 'center'; x.font = 'bold 30px sans-serif'; x.fillStyle = '#b42318'; x.fillText('EXEMPLO · SEM VALOR FISCAL', 360, 850);
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', .85); });
  }
  window.zzGcExemplo = async function (s, guardar) {
    var obras = (window.__ERP.w.obras || []).map(function (o) { return o.id; }), M = NOVOS[0], R = NOVOS[1], quando = function (n) { return dia(n).toISOString(); };
    s.cartoes = [{ id: 'CTC-001', apelido: 'Cartão Obras 1', bandeira: 'Banco Exemplo · Visa', final: '4821', responsavel: M.u, limite: 3000, ativo: true }, { id: 'CTC-002', apelido: 'Cartão Supervisão', bandeira: 'Banco Exemplo · Mastercard', final: '7305', responsavel: R.u, limite: 2000, ativo: true }];
    s.alocacoes = s.cartoes.map(function (c, i) { var p = [M, R][i]; return { id: i + 1, cartao: c.id, usuario: p.u, nome: p.nome, inicio: iso(dia(90)), fim: null, obs: '', entregue_nome: 'Eduardo Lima', recebido_nome: null, criado_em: quando(90) }; });
    var L = [ // pessoa, valor, dias atrás, estabelecimento, categoria, obra, justificativa, situação, relatório, motivo
      [M, 412.6, 38, 'Posto Trevo', 'Combustível', 0, 'Diesel para a caminhonete da equipe', 'encerrado', 1], [M, 186.9, 37, 'Restaurante Sabor da Serra', 'Alimentação', 0, 'Almoço da equipe, 6 pessoas', 'encerrado', 1], [R, 540, 36, 'Hotel Pantanal', 'Hospedagem', 1, 'Duas diárias na visita à obra', 'encerrado', 1],
      [M, 327.45, 14, 'Ferragens Horizonte', 'Material', 0, 'Discos de corte e eletrodos de urgência', 'em_relatorio', 2], [R, 64.8, 13, 'Concessionária Rota Norte', 'Pedágio/Estacionamento', -1, 'Pedágios da viagem de supervisão', 'em_relatorio', 2], [M, 1290, 12, 'Casa das Ferramentas', 'Ferramenta', 1, 'Esmerilhadeira para substituir a que queimou', 'em_relatorio', 2],
      [R, 238.7, 6, 'Oficina Boa Vista', 'Manutenção de veículo', -1, 'Troca de pneu furado na estrada', 'aprovado'], [M, 158.3, 3, 'Posto Trevo', 'Combustível', 0, 'Gasolina para o gerador', 'conferencia'], [M, 158.3, 3, 'Posto Trevo', 'Combustível', 0, 'Gasolina para o gerador da obra', 'conferencia'],
      [R, 92.5, 4, 'Padaria Central', 'Alimentação', 1, 'Lanche da equipe no turno da noite', 'devolvido', 0, 'A foto não mostra o valor total. Envie outra.'], [M, 75, 5, 'Loja Mix', 'Outros', -1, 'Capa de celular', 'reprovado', 0, 'Compra sem relação com o serviço.'], [M, 210, 0, 'Parafusos & Cia', 'Material', 0, '', 'rascunho']];
    var ev = function (reg, n, acao, quem, motivo) { s.eventos.push({ id: s.eventos.length + 1, registro: reg, acao: acao, motivo: motivo || '', quem: quem, quando: quando(n) }); };
    s.cartoes.forEach(function (c, i) { ev(c.id, 90, 'Cartão cadastrado', 'Eduardo Lima (Financeiro)'); ev(c.id, 90, 'Entregue a ' + [M, R][i].nome + ' em ' + iso(dia(90)).split('-').reverse().join('/'), 'Eduardo Lima (Financeiro)'); });
    for (var i = 0; i < L.length; i++) {
      var l = L[i], p = l[0], id = 'GC-' + String(i + 1).padStart(4, '0'), n = l[2], c = s.cartoes[p === M ? 0 : 1], ras = l[7] === 'rascunho', conf = !ras && l[7] !== 'conferencia', f = 'Eduardo Lima (Financeiro)', eu = p.nome + (p === M ? ' (Encarregado)' : ' (Supervisão)'), nd = Math.max(0, n - 1), rel = l[8] ? 'RGC-000' + l[8] : null;
      var b = await cupom({ estabelecimento: l[3], data: iso(dia(n)), categoria: l[4], total: i === 8 ? 185.3 : l[1], fin: c.final }), k = p.u + '/exemplo-' + (i + 1); await guardar(k, b);
      s.gastos.push({ id: id, chave: 'exemplo-' + i, dono: p.u, usuario: p.u, nome: p.nome, perfil: p.perfil, valor: l[1], justificativa: l[6], data: iso(dia(n)), cartao: c.id, estabelecimento: l[3], categoria: l[4], obra: l[5] < 0 ? null : obras[l[5]] || null, sem_obra: l[5] < 0 || !obras[l[5]], comprovantes: [{ id: 'exemplo-' + (i + 1), nome: 'comprovante-exemplo-' + (i + 1) + '.jpg', tipo: 'image/jpeg', tamanho: b.size, caminho: k }],
        situacao: l[7], desde: quando(rel === 'RGC-0001' ? 33 : rel ? 9 : conf ? nd : n), motivo: l[9] || '', criado_em: quando(n), enviado_em: ras ? null : quando(n), conferido_nome: conf ? 'Eduardo Lima' : null, conferido_em: conf ? quando(nd) : null, relatorio: rel, relatorio_com: l[8] === 2 ? 'direcao' : null });
      /* leitura de exemplo: no GC-0009 a foto mostra outro valor */
      if (!ras) (s.leituras = s.leituras || []).push({ id: id, caminhos: [k], situacao: 'pronta', valor: l[7] === 'devolvido' ? null : i === 8 ? 185.3 : l[1], data: iso(dia(n)), estabelecimento: l[3], erro: '' });
      ev(id, n, 'Gasto criado', eu); if (!ras) ev(id, n, 'Enviado ao Financeiro', eu); if (conf) ev(id, nd, l[7] === 'devolvido' ? 'Devolvido para correção' : l[7] === 'reprovado' ? 'Reprovado pelo Financeiro' : 'Conferido e aprovado pelo Financeiro', f, l[9]); if (rel) ev(id, l[8] === 1 ? 34 : 9, 'Incluído no relatório ' + rel, f);
      if (l[8] === 1) ev(id, 33, 'Encerrado: relatório RGC-0001 aprovado pela Direção', 'Alisson Rosario (Direção)');
    }
    [[1, 40, 35, 34, 'aprovado', 33], [2, 15, 10, 9, 'direcao']].forEach(function (r) {
      var id = 'RGC-000' + r[0], ok = r[4] === 'aprovado';
      s.relatorios.push({ id: id, inicio: iso(dia(r[1])), fim: iso(dia(r[2])), filtro: {}, observacoes: ok ? '' : 'A esmerilhadeira foi comprada na hora para não parar a obra.', situacao: r[4], desde: quando(ok ? r[5] : r[3]), motivo: '', em_questao: [], criado_nome: 'Eduardo Lima', criado_em: quando(r[3]), enviado_nome: 'Eduardo Lima', enviado_em: quando(r[3]), decidido_nome: ok ? 'Alisson Rosario' : null, decidido_em: ok ? quando(r[5]) : null });
      ev(id, r[3], 'Relatório criado', 'Eduardo Lima (Financeiro)'); ev(id, r[3], 'Enviado para aprovação da Direção', 'Eduardo Lima (Financeiro)'); if (ok) ev(id, r[5], 'Relatório aprovado pela Direção', 'Alisson Rosario (Direção)');
    });
    s.num = { GC: L.length, RGC: 2, CTC: 2 }; return s;
  };
})();
