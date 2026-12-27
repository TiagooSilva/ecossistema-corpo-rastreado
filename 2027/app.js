'use strict';
(() => {
const CFG = window.CR_CONFIG;
// Guarda antes de o supabase-js limpar o endereço: o link do e-mail volta com o resultado depois do #
const VOLTA = new URLSearchParams(location.hash.slice(1));
const sb = supabase.createClient(CFG.url, CFG.chave, { auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
const $ = id => document.getElementById(id);
let EU = null, LISTAS = null, vez = 0;

// ---------- montar a tela (texto sempre entra como texto, nunca como código) ----------
function h(tag, at, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'open') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat(9).filter(f => f !== null && f !== undefined && f !== false && f !== '').map(f => f instanceof Node ? f : String(f)));
  return e;
}
const brl = n => n === null || n === undefined ? '–' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const data = d => d ? d.slice(0, 10).split('-').reverse().join('/') : '';
const quando = t => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
// Na fase de testes dá para simular datas futuras; no uso de verdade, o que já aconteceu não pode estar no futuro
const ATE = () => CFG.teste ? null : hoje(), AJUDA_DATA = CFG.teste ? 'Na fase de testes, vale qualquer data.' : null;
const periodo = c => !c.data_inicio ? 'Sem data' : c.data_fim && c.data_fim !== c.data_inicio ? data(c.data_inicio) + ' a ' + data(c.data_fim) : data(c.data_inicio);
// Mesma ordem dos grupos de itens da PCAP
const GRUPOS_SESC = ['Cachê', 'Equipe', 'Licenças e direitos autorais', 'Serviço especializado', 'Comunicação', 'Documentação obrigatória', 'Transporte e logística', 'Alimentação', 'Materiais'];
const plural = (n, um, varios) => n + ' ' + (Number(n) === 1 ? um : varios);
const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
let relogio;
function aviso(t, ruim) { const a = $('aviso'); a.textContent = t; a.className = ruim ? 'ruim' : ''; clearTimeout(relogio); relogio = setTimeout(() => { a.textContent = ''; }, ruim ? 9000 : 4000); }

// "1.500" e "1.500,00" valem mil e quinhentos. O que deixar dúvida é recusado.
function dinheiro(t) {
  t = String(t).replace(/r\$|\s/gi, '').replace(/,$/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d+(,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+\.\d{1,2}$/.test(t)) return Number(t);
  return null;
}

const comCentavos = n => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Põe os pontos enquanto a pessoa digita (1.500) e os centavos quando ela sai do campo (1.500,00)
function campoDinheiro(el) {
  let ponto = false;  // a vírgula de agora veio da tecla "."? Então "1.500" ainda pode virar mil e quinhentos
  const arrumar = () => { const n = dinheiro(el.value); if (n !== null) el.value = comCentavos(n); };
  arrumar();
  el.addEventListener('input', ev => {
    if (!ev.inputType || /Paste|Drop|Replacement/.test(ev.inputType)) { ponto = false; if (dinheiro(el.value) !== null) return arrumar(); }
    let t = el.value, i = el.selectionStart ?? t.length;
    const tecla = ev.data ? ev.data.slice(-1) : '';
    if (tecla === '.' && i > 0) { const outra = t.includes(','); t = t.slice(0, i - 1) + (outra ? '' : ',') + t.slice(i); if (outra) i--; else ponto = true; } else if (tecla === ',') ponto = false;
    const direita = t.slice(i).replace(/[^\d,]/g, '').length, limpo = t.replace(/[^\d,]/g, ''), v = limpo.indexOf(',');
    let int = v < 0 ? limpo : limpo.slice(0, v), cent = v < 0 ? null : limpo.slice(v + 1).replace(/,/g, '');
    if (cent !== null && cent.length > 2) { if (ponto) { int += cent; cent = null; ponto = false; } else cent = cent.slice(0, 2); }
    int = int.replace(/^0+(?=\d)/, '');
    const novo = (int || (cent !== null ? '0' : '')).replace(/\B(?=(\d{3})+$)/g, '.') + (cent !== null ? ',' + cent : '');
    let p = novo.length; for (let falta = direita; falta > 0 && p > 0; p--) if (/[\d,]/.test(novo[p - 1])) falta--;
    el.value = novo; el.setSelectionRange(p, p);
  });
  el.addEventListener('blur', arrumar);
}

// ---------- falar com o banco ----------
function traduz(e) {
  const m = (e && e.message) || '', c = e && e.code;
  if (c === 'P0001') return m;
  if (/fetch|network|load failed/i.test(m)) return 'Sem conexão. O que você preencheu continua aqui; tente de novo.';
  if (c === 'PGRST301' || c === 'PGRST303' || /jwt/i.test(m)) return 'Sua entrada venceu. Recarregue a página e entre de novo.';
  if (c === '42501') return 'Você não tem permissão para fazer isso.';
  if (c === '23505') return 'Isto já está cadastrado.';
  if (c === '23514' || c === '22P02' || c === '22007' || c === '22003') return 'Algum campo está em formato errado. Confira e tente de novo.';
  console.error(e);
  return 'Não consegui salvar. Tente de novo.' + (c ? ' (código ' + c + ')' : '');
}
async function q(p) { let r; try { r = await p; } catch (e) { throw new Error(traduz(e)); } if (r.error) throw new Error(traduz(r.error)); return r.data; }
const rpc = (f, a) => q(sb.rpc(f, a));
async function mudou(p) { const r = await q(p.select('id')); if (!r.length) throw new Error('Nada foi salvo. Talvez você não tenha permissão, ou o registro mudou. Recarregue a página.'); return r; }
const fin = () => EU && (EU.perfil === 'financeiro' || EU.perfil === 'administrador');
async function listas() {
  if (!LISTAS) {
    const [rubricas, empresas, usuarios, tipos, atividades] = await Promise.all([
      q(sb.from('rubricas').select('*').eq('ativa', true).order('id')), q(sb.from('empresas_pagadoras').select('id,nome,cnpj').eq('ativa', true).order('nome')),
      q(sb.from('usuarios').select('id,nome').eq('ativo', true).order('nome')), q(sb.from('tipos_documento').select('*').order('nome')), q(sb.from('tipos_atividade').select('*').eq('ativo', true).order('ordem'))]);
    LISTAS = { rubricas, empresas, usuarios, tipos, atividades };
  }
  return LISTAS;
}

// ---------- formulário padrão: confere, guarda o que foi digitado e só limpa depois de salvo ----------
const memo = { ler(k) { try { return JSON.parse(sessionStorage.getItem('cr:' + k)); } catch { return null; } }, por(k, v) { try { sessionStorage.setItem('cr:' + k, JSON.stringify(v)); } catch { } }, tirar(k) { try { sessionStorage.removeItem('cr:' + k); } catch { } } };
let nid = 0;
function form({ id, campos, botao, enviar, principal = true, extra, aoMudar, semMemo }) {
  const antes = (!semMemo && memo.ler(id)) || {}, els = {}, erro = h('p', { class: 'erro oculto', role: 'alert' });
  const guardar = () => { erro.classList.add('oculto'); const v = {}; for (const c of campos) v[c.nome] = els[c.nome].type === 'checkbox' ? els[c.nome].checked : els[c.nome].value; if (!semMemo) memo.por(id, v); if (aoMudar) aoMudar(v, els); };
  const linhas = campos.map(c => {
    const i = 'c' + (++nid), v = antes[c.nome] ?? c.valor ?? '';
    let el;
    if (c.tipo === 'pessoa') { const b = buscaPessoa(i, antes[c.nome] || c.valor || '', antes[c.nome + '_t'] || c.texto || ''); els[c.nome] = b.valor; b.valor.addEventListener('change', guardar); return h('div', { class: 'campo larga' }, h('label', { for: i }, c.rot), b.no); }
    if (c.tipo === 'lista') { el = h('select', { id: i }, h('option', { value: '' }, c.vazio || 'Escolha'), c.opcoes.map(o => h('option', { value: o.id }, o.nome))); el.value = v; if (el.selectedIndex < 0) el.value = ''; }
    else if (c.tipo === 'texto') el = h('textarea', { id: i, value: v, maxlength: c.limite || 1000, rows: c.limite === 8000 ? 14 : null });
    else if (c.tipo === 'marca') el = h('input', { id: i, type: 'checkbox', checked: antes[c.nome] ?? !!c.valor });
    else el = h('input', { id: i, value: v, type: c.tipo === 'data' ? 'date' : c.tipo === 'link' ? 'url' : c.tipo === 'numero' ? 'number' : 'text', inputmode: c.tipo === 'dinheiro' ? 'decimal' : null, min: c.min ?? (c.tipo === 'numero' ? 1 : null), max: c.max, step: c.passo, placeholder: c.dica, maxlength: 300, autocomplete: 'off' });
    if (c.tipo === 'dinheiro') campoDinheiro(el);
    els[c.nome] = el; el.addEventListener('input', guardar); el.addEventListener('change', guardar);
    if (c.tipo === 'marca') return h('div', { class: 'campo marca larga' }, h('label', { for: i }, el, c.rot));
    return h('div', { class: 'campo' + (c.larga || c.tipo === 'texto' ? ' larga' : '') }, h('label', { for: i }, c.rot, c.obrig === false && c.tipo !== 'lista' && !c.quieto ? ' (se tiver)' : ''), el, c.ajuda && h('small', null, c.ajuda));
  });
  const b = h('button', { class: principal ? 'pri' : '', type: 'submit' }, botao);
  const falha = (t, el) => { erro.textContent = t; erro.classList.remove('oculto'); if (el) el.focus(); };
  const f = h('form', { novalidate: true, onsubmit: async ev => {
    ev.preventDefault(); erro.classList.add('oculto');
    const v = {};
    for (const c of campos) {
      const el = els[c.nome], t = el.type === 'checkbox' ? el.checked : el.value.trim();
      if (c.tipo === 'marca') { v[c.nome] = t; continue; }
      if (el.validity && el.validity.badInput) return falha(c.rot + ': valor incompleto ou errado.', el);
      if (!t) { if (c.obrig !== false) return falha('Preencha: ' + c.rot + '.', el); v[c.nome] = null; continue; }
      if (c.tipo === 'dinheiro') { v[c.nome] = dinheiro(t); if (v[c.nome] === null) return falha(c.rot + ': escreva como 1.500,00.', el); }
      else if (c.tipo === 'numero') { const n = Number(t); if (!(n >= (c.min ?? 1)) || n > (c.max ?? 999) || (!c.passo && !Number.isInteger(n))) return falha(c.rot + ': confira o número.', el); v[c.nome] = n; }
      else if (c.tipo === 'data') { const a = Number(hoje().slice(0, 4)), y = Number(t.slice(0, 4)); if (c.antiga ? y < 1900 || t > hoje() : y < a - 2 || y > a + 3) return falha(c.rot + ': confira o ano.', el); if (c.max && t > c.max) return falha(c.rot + ': a data não pode ser no futuro.', el); v[c.nome] = t; }
      else if (c.tipo === 'link') { if (!/^https:\/\/[^\s<>"']+$/i.test(t)) return falha(c.rot + ': cole o endereço completo, começando com https://', el); v[c.nome] = t; }
      else v[c.nome] = t;
    }
    b.disabled = true;
    try { await enviar(v); memo.tirar(id); } catch (e) { falha(e.message); } finally { b.disabled = false; }
  } }, h('div', { class: 'grade' }, linhas), erro, h('div', { class: 'linha' }, b, extra));
  f.els = els;
  return f;
}
// Limpa o que ficou guardado do formulário antes de redesenhar a tela
const pronto = (id, texto) => { memo.tirar(id); if (texto) aviso(texto); };

function buscaPessoa(id, idAntes, nomeAntes) {
  const valor = h('input', { type: 'hidden', value: idAntes }), achados = h('div', { class: 'achados' });
  const escolher = p => { valor.value = p.id; campo.value = p.nome; achados.replaceChildren(); valor.dispatchEvent(new Event('change')); };
  let n = 0, tempo;
  const campo = h('input', { id, type: 'text', value: nomeAntes, autocomplete: 'off', placeholder: 'Digite o nome', maxlength: 120, oninput: () => {
    valor.value = ''; clearTimeout(tempo); const eu = ++n, t = campo.value.trim();
    if (t.length < 2) return achados.replaceChildren();
    tempo = setTimeout(async () => {
      try {
        const [a, b] = await Promise.all([q(sb.from('pessoas').select('id,nome,nome_artistico').eq('ativa', true).ilike('nome_busca', '%' + semAcento(t) + '%').order('nome').limit(8)), rpc('pessoas_parecidas', { p_nome: t })]);
        if (eu !== n) return;
        const vistos = new Set(), todos = [...a, ...b].filter(p => !vistos.has(p.id) && vistos.add(p.id)), igual = todos.some(p => semAcento(p.nome) === semAcento(t));
        achados.replaceChildren(...todos.map(p => h('button', { type: 'button', onclick: () => escolher(p) }, p.nome, p.nome_artistico ? ' (' + p.nome_artistico + ')' : '')),
          !igual && t.length > 4 ? h('button', { type: 'button', onclick: async ev => { ev.target.disabled = true; try { const [p] = await q(sb.from('pessoas').insert({ nome: t }).select('id,nome')); escolher(p); aviso(p.nome + ' entrou no cadastro. Falta a ficha de associado: peça na tela Pessoas.'); } catch (e) { aviso(e.message, true); ev.target.disabled = false; } } }, h('b', null, '+ Cadastrar “' + t + '” como pessoa nova')) : '',
          todos.length ? '' : h('p', null, 'Ninguém com esse nome no cadastro.'));
      } catch (e) { if (eu === n) achados.replaceChildren(h('p', null, e.message)); }
    }, 250);
  } });
  return { valor, no: h('div', { class: 'busca' }, campo, valor, achados) };
}

// Janela própria, para pedir motivo ou confirmar
function janela(titulo, texto, campos, botao, enviar, aoMudar) {
  const fora = document.activeElement, d = h('dialog', null);
  const fechar = () => { d.close(); };
  const f = form({ id: 'janela', semMemo: true, campos, botao, aoMudar: aoMudar && ((v, els) => aoMudar(els)), enviar: async v => { await enviar(v); fechar(); }, extra: h('button', { type: 'button', onclick: fechar }, 'Voltar') });
  if (aoMudar) aoMudar(f.els);
  d.append(h('h2', null, titulo), texto ? h('p', null, texto) : '', f);
  d.addEventListener('close', () => { d.remove(); if (fora && fora.isConnected) fora.focus(); });
  document.body.append(d); d.showModal(); return d;
}
const motivo = (rot = 'Motivo') => ({ nome: 'motivo', rot, tipo: 'texto' });
function acao(rotulo, fazer, classe = 'peq') {
  return h('button', { type: 'button', class: classe, onclick: async ev => { const b = ev.currentTarget; b.disabled = true; try { await fazer(); } catch (e) { aviso(e.message, true); } finally { b.disabled = false; } } }, rotulo);
}

const diasUteis = (d, n) => { while (n) { d = maisDias(d, 1); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w && w !== 6) n--; } return d; };

// ---------- entrada ----------
function mostrar(...n) { $('tela').replaceChildren(...n); }
function topo() {
  const r = location.hash;
  $('topo').replaceChildren(...(EU ? [h('a', { class: 'logo', href: '#/' }, 'corpo rastreado'), h('nav', null,
    h('a', { href: '#/', class: r === '#/' || r === '' ? 'at' : '' }, 'Contratações'), h('a', { href: '#/nova', class: r.startsWith('#/nova') ? 'at' : '' }, 'Nova contratação'),
    fin() ? h('a', { href: '#/conferir', class: r === '#/conferir' || r === '#/cartao' ? 'at' : '' }, 'Conferir gastos') : '', h('a', { href: '#/pessoas', class: r.startsWith('#/pessoa') ? 'at' : '' }, 'Pessoas'), h('span', { class: 'mut' }, EU.nome), h('button', { class: 'peq', type: 'button', onclick: sair }, 'Sair'))] : []));
}
async function sair() { try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('cr:')) sessionStorage.removeItem(k); } catch { } EU = null; LISTAS = null; await sb.auth.signOut({ scope: 'local' }); history.replaceState(null, '', location.pathname); entrada(); }
function erroEntrada(e) {
  const c = e.code || '', m = e.message || '';
  if (c === 'over_email_send_rate_limit' || /rate limit|security purposes/i.test(m)) return 'Muitos e-mails pedidos em pouco tempo. Espere um pouco: na fase de testes são só 2 por hora.';
  if (c === 'otp_expired' || /expired|invalid/i.test(m)) return 'Código errado ou vencido. Confira os números ou peça outro e-mail.';
  if (/fetch|network|load failed/i.test(m)) return 'Sem conexão. Tente de novo.';
  return 'Não consegui enviar agora. Tente de novo em alguns minutos.';
}
function entrada(recado) {
  topo(); const bloco = h('section', { class: 'bloco entrada' }); mostrar(bloco);
  const pedir = () => {
    bloco.replaceChildren(h('h1', null, 'Entrar'), h('p', { class: 'mut' }, 'Escreva seu e-mail. Você recebe uma mensagem para entrar, sem senha.'), recado ? h('p', { class: 'erro' }, recado) : '',
      form({ id: 'entrar', campos: [{ nome: 'email', rot: 'E-mail', larga: true }], botao: 'Enviar e-mail para entrar', enviar: async v => {
        const email = v.email.toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Confira o e-mail.');
        const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
        // Não conta se o e-mail tem ou não cadastro
        if (error && error.code !== 'otp_disabled' && !/signups not allowed/i.test(error.message)) throw new Error(erroEntrada(error));
        recado = ''; conferir(email);
      } }));
    const i = bloco.querySelector('input'); i.type = 'email'; i.autocomplete = 'email'; i.focus();
  };
  const conferir = email => {
    const f = form({ id: 'codigo', semMemo: true, campos: [{ nome: 'codigo', rot: 'Código', larga: true }], botao: 'Entrar', enviar: async v => {
      const token = v.codigo.replace(/\D/g, ''); if (token.length < 6) throw new Error('O código tem pelo menos 6 números.');
      const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' }); if (error) throw new Error(erroEntrada(error));
      await iniciar();
    }, extra: h('button', { class: 'txt', type: 'button', onclick: pedir }, 'Usar outro e-mail') });
    const i = f.els.codigo; i.className = 'codigo'; i.inputMode = 'numeric'; i.autocomplete = 'one-time-code'; i.maxLength = 10;
    bloco.replaceChildren(h('h1', null, 'Veja seu e-mail'), h('p', null, 'Se ', h('b', null, email), ' tiver acesso, a mensagem chega em instantes. Olhe também o spam.'),
      h('p', { class: 'nota' }, 'Se vier um link, é só clicar nele. Se vier um código, escreva aqui.'), f); i.focus();
  };
  pedir();
}
const PUBLICO = /^#\/(recibo|gasto)\/([0-9a-f]+)$/;
async function iniciar() {
  if (location.hash.startsWith('#/associado/')) return fichaPublica(location.hash.slice(12));
  const pub = location.hash.match(PUBLICO); if (pub) { const b = h('section', { class: 'bloco' }); $('topo').replaceChildren(h('span', { class: 'logo' }, 'corpo rastreado')); mostrar(b); return pub[1] === 'recibo' ? TR.reciboPublico(pub[2], b) : TR.gastoPublico(pub[2], b); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { EU = null; return entrada(VOLTA.get('error') ? 'O link do e-mail venceu ou já foi usado. Peça outro.' : ''); }
  try { const [u] = await q(sb.from('usuarios').select('id,nome,email,perfil,ativo').eq('id', session.user.id)); EU = u && u.ativo ? u : null; }
  catch (e) { return mostrar(h('section', { class: 'bloco' }, h('p', null, e.message), acao('Tentar de novo', iniciar, 'pri'))); }
  if (!EU) return mostrar(h('section', { class: 'bloco entrada' }, h('h1', null, 'Falta liberar seu acesso'), h('p', null, 'Seu e-mail foi confirmado. Agora uma pessoa administradora precisa ligar o seu acesso.'), h('div', { class: 'linha' }, acao('Já liberaram', iniciar, 'pri'), acao('Sair', sair, ''))));
  if (!location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + '#/');
  rota();
}
async function rota() {
  if (!EU) return;
  const eu = ++vez, r = location.hash; topo(); window.scrollTo(0, 0);
  mostrar(h('p', { class: 'bloco' }, 'Carregando…'));
  try {
    const m = r.match(/^#\/ficha\/(\d+)/), ct = r.match(/^#\/conta\/(\d+)$/), pc = r.match(/^#\/prestacao\/(\d+)$/), pe = r.match(/^#\/pessoa\/(\d+)(\/ficha)?$/), g = r.match(/^#\/gastos\/(\d+)(?:\/(novo|previsto|mudar|envio)(?:\/(\d+))?)?(?:\?(perdiem|reembolso))?$/), au = r.match(/^#\/auditoria\/(\d+)(?:\/(\d+))?$/);
    const n = au ? await TR.auditoria(Number(au[1]), Number(au[2]) || 0) : g ? await (g[2] === 'previsto' ? previstoForm(Number(g[1])) : g[2] ? gastoForm(Number(g[1]), g[2] === 'mudar' ? Number(g[3]) : 0, g[2] === 'envio' ? Number(g[3]) : 0) : gastos(Number(g[1]))) : r === '#/conferir' ? await conferir() : r === '#/cartao' ? await cartao() : r === '#/pessoas' ? await pessoas() : r === '#/textos' ? await textos() : pe ? await pessoa(Number(pe[1])) : pc ? await prestacao(Number(pc[1])) : ct ? await contaParcelas(Number(ct[1])) : m ? await ficha(Number(m[1])) : r.startsWith('#/nova') ? await nova() : await lista();
    if (eu === vez) { mostrar(...[n].flat(9)); if (g && g[4] && $(g[4])) $(g[4]).scrollIntoView(); }
  } catch (e) { if (eu === vez) mostrar(h('section', { class: 'bloco' }, h('p', { class: 'erro' }, e.message), acao('Tentar de novo', rota, 'pri'))); }
}

// ---------- lista ----------
const SIT = { em_risco: ['Em risco: o Sesc ainda não aprovou', 'alerta'], confirmada: ['Confirmada', 'ok'], encerrada: ['Encerrada', ''], cancelada: ['Cancelada', 'ruim'] };
const tag = (t, c) => h('span', { class: 'tag ' + (c || '') }, t);
async function lista() {
  const [cs, abertos, fins] = await Promise.all([q(sb.from('v_contratacoes').select('*').order('data_inicio', { nullsFirst: false }).order('id')), rpc('trabalhos_por_finalizar'), q(sb.from('finalizacoes').select('contratacao_id').is('reaberta_em', null))]);
  const porFim = new Map(abertos.map(a => [a.contratacao_id, a])), prontas = new Set(fins.map(x => x.contratacao_id));
  const ativa = c => !prontas.has(c.id) && c.situacao !== 'cancelada';
  const F = [['Em andamento', ativa], ['Em risco', c => c.situacao === 'em_risco'], ['Com atraso', c => ativa(c) && c.atrasados > 0], ['Não finalizados', c => porFim.has(c.id)], ['Finalizados e cancelados', c => !ativa(c)]];
  let f = memo.ler('filtro') || 0, t = '';
  // Do que está parado há mais tempo para o mais novo
  const resumoFim = a => h('div', { class: 'agora' }, a.dias_parado > 0 ? h('b', null, 'Parado há ' + plural(a.dias_parado, 'dia', 'dias')) : h('b', null, 'Mexido hoje'), a.pendencias.length ? h('ul', { class: 'pend' }, a.pendencias.slice(0, 3).map(p => h('li', null, p.texto, h('small', null, ' Com ' + p.com_quem + '.'))), a.pendencias.length > 3 ? h('li', null, 'e mais ' + (a.pendencias.length - 3)) : '') : ' · nada em aberto');
  const filtros = h('div', { class: 'filtros' }), corpo = h('div', null);
  const desenha = () => {
    filtros.replaceChildren(...F.map(([n, fn], i) => h('button', { type: 'button', class: 'peq', 'aria-pressed': String(i === f), onclick: () => { f = i; memo.por('filtro', i); desenha(); } }, n + ' (' + cs.filter(fn).length + ')')));
    if (!F[f]) f = 0;
    const v = cs.filter(F[f][1]).sort((a, b) => f === 3 ? porFim.get(b.id).dias_parado - porFim.get(a.id).dias_parado : 0).filter(c => semAcento([c.espetaculo, c.local, c.cidade].join(' ')).includes(semAcento(t)));
    corpo.replaceChildren(...(v.length ? v.map(c => h('a', { class: 'cartao', href: '#/ficha/' + c.id, onpointerenter: () => adiantar(c.id), onfocus: () => adiantar(c.id) },
      h('div', { class: 'linha entre' }, h('h3', null, c.espetaculo), prontas.has(c.id) ? tag('Finalizado', 'ok') : porFim.has(c.id) ? tag(porFim.get(c.id).pendencias.length ? (porFim.get(c.id).equipe_paga ? 'Equipe paga, com pendências' : 'Falta finalizar') : 'Pronto para finalizar', porFim.get(c.id).pendencias.length ? 'alerta' : 'ok') : tag(...SIT[c.situacao])),
      h('div', null, c.local, ' · ', periodo(c), c.apresentacoes ? ' · ' + plural(c.apresentacoes, 'apresentação', 'apresentações') : ''),
      ativa(c) && c.passo_atual ? h('div', { class: 'agora' }, h('b', null, 'Agora: ' + c.nome_passo), ' · com ' + c.com_quem, c.ate_quando ? ' · até ' + data(c.ate_quando) : '', c.atrasados ? [' ', tag(plural(c.atrasados, 'passo atrasado', 'passos atrasados'), 'ruim')] : '') : '', porFim.has(c.id) ? resumoFim(porFim.get(c.id)) : ''))
      : [h('p', { class: 'mut' }, cs.length ? f === 3 ? 'Nenhum trabalho esquecido.' : 'Nenhuma contratação aqui.' : 'Ainda não há contratações. Comece pela primeira.')]));
  };
  desenha(); aquecer();
  return h('section', { class: 'bloco' }, h('div', { class: 'linha entre' }, h('h1', null, 'Contratações'), h('a', { class: 'bot pri', href: '#/nova' }, 'Nova contratação')), filtros,
    cs.length > 5 ? h('div', { class: 'campo' }, h('input', { type: 'search', 'aria-label': 'Procurar', placeholder: 'Procurar peça ou unidade', oninput: e => { t = e.target.value; desenha(); } })) : '', corpo);
}

// ---------- agenda: cada atividade com dia, horário e tipo ----------
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaSemana = d => SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()], horaBr = t => t ? Number(t.slice(0, 2)) + 'h' + (t.slice(3, 5) === '00' ? '' : t.slice(3, 5)) : '';
const maisDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const horario = a => !a.inicio ? 'horário a confirmar' : a.fim ? 'das ' + horaBr(a.inicio) + ' às ' + horaBr(a.fim) : horaBr(a.inicio);
const porDia = (a, b) => (a.dia || '9').localeCompare(b.dia || '9') || (a.inicio || '99').localeCompare(b.inicio || '99');
const linhaAgenda = a => diaSemana(a.dia) + ', ' + data(a.dia) + ', ' + horario(a) + ': ' + [a.observacao && a.tipo.startsWith('Outra') ? a.observacao : a.tipo, a.espaco, !a.tipo.startsWith('Outra') && a.observacao].filter(Boolean).join(', ');
const contaTipos = as => [...new Set(as.map(a => a.tipo))].map(t => { const n = as.filter(a => a.tipo === t).length; return t + ': ' + n; }).join(' · ');
const verAgenda = as => h('div', { class: 'agenda' }, as.map(a => h('div', { class: 'item' + (a.classe === 'preparo' ? ' preparo' : '') }, h('div', null, h('b', null, a.tipo), a.espaco || a.observacao ? h('small', null, [a.espaco, a.observacao].filter(Boolean).join(' · ')) : ''),
  h('span', { class: 'quando' }, diaSemana(a.dia) + ', ' + data(a.dia)), a.inicio ? h('b', null, horario(a)) : tag('Horário a confirmar', 'alerta'))));
// Devolve o bloco da tela e uma função que confere e entrega as linhas
function agendaForm(tipos, iniciais, mudou = () => { }) {
  const linhas = [], onde = h('div'), resumo = h('p', { class: 'nota', role: 'status' }), apr = tipos.find(t => t.classe === 'apresentacao');
  const ler = l => ({ id: l.id || null, tipo: Number(l.els.tipo.value) || null, dia: l.els.dia.value, inicio: l.els.inicio.value, fim: l.els.fim.value, espaco: l.els.espaco.value.trim(), observacao: l.els.observacao.value.trim() });
  const vazia = a => !a.dia && !a.inicio && !a.fim && !a.espaco && !a.observacao;
  const somar = () => {
    const as = linhas.map(ler).filter(a => a.dia).map(a => ({ ...a, tipo: (tipos.find(t => t.id === a.tipo) || {}).nome || 'Sem tipo' })).sort(porDia), sem = as.filter(a => !a.inicio).length;
    resumo.replaceChildren(as.length ? h('b', null, contaTipos(as)) : 'Nenhuma data ainda.', sem ? h('small', null, ' Falta o horário em ' + plural(sem, 'linha', 'linhas') + '. Você pode salvar assim e completar depois.') : '');
  };
  const desenha = () => { onde.replaceChildren(...linhas.map(l => l.no)); linhas.forEach((l, i) => { l.titulo.textContent = 'Atividade ' + (i + 1); l.tirar.classList.toggle('oculto', linhas.length === 1); }); somar(); };
  const incluir = (a = {}) => {
    const l = { id: a.id, els: {} }, n = 'ag' + (++nid), explica = h('small'), sem = h('small');
    const campo = (nome, rot, el, extra) => { l.els[nome] = el; el.id = n + nome; el.addEventListener('input', () => { ve(); somar(); mudou(); }); return h('div', { class: 'campo' }, h('label', { for: el.id }, rot), el, extra); };
    const ve = () => { explica.textContent = (tipos.find(t => t.id === Number(l.els.tipo.value)) || {}).explica || ''; sem.textContent = l.els.dia.value ? diaSemana(l.els.dia.value) : ''; };
    const sel = h('select', null, tipos.map(t => h('option', { value: t.id }, t.nome))); sel.value = a.tipo || apr.id;
    l.titulo = h('legend');
    const repetir = (rot, d) => h('button', { type: 'button', class: 'peq', onclick: () => { const v = ler(l); if (!v.dia) return aviso('Primeiro preencha o dia.', true); const ja = new Set(linhas.map(ler).filter(y => y.tipo === v.tipo && y.inicio === v.inicio).map(y => y.dia)); let dia = maisDias(v.dia, d); while (ja.has(dia)) dia = maisDias(dia, d);
      const novo = incluir({ ...v, id: null, dia }); linhas.sort((x, y) => porDia(ler(x), ler(y))); desenha(); novo.els.dia.focus(); mudou(); } }, rot);
    l.tirar = h('button', { type: 'button', class: 'txt', onclick: () => { linhas.splice(linhas.indexOf(l), 1); desenha(); mudou(); } }, 'Tirar');
    l.no = h('fieldset', { class: 'itemorc agendaL' }, l.titulo, campo('tipo', 'Tipo de atividade', sel, explica), campo('dia', 'Dia', h('input', { type: 'date', value: a.dia || '' }), sem), campo('inicio', 'Começa às', h('input', { type: 'time', value: (a.inicio || '').slice(0, 5) })), campo('fim', 'Termina às', h('input', { type: 'time', value: (a.fim || '').slice(0, 5) })),
      campo('espaco', 'Espaço (se souber)', h('input', { type: 'text', value: a.espaco || '', maxlength: 120, placeholder: 'Ex.: teatro, auditório' })), campo('observacao', 'Observação', h('input', { type: 'text', value: a.observacao || '', maxlength: 300 })),
      h('div', { class: 'linha larga' }, repetir('Repetir no dia seguinte', 1), repetir('Repetir na outra semana', 7), l.tirar));
    ve(); linhas.push(l); desenha(); return l;
  };
  for (const a of iniciais.length ? iniciais : [{}]) incluir(a);
  const no = h('div', { class: 'larga' }, h('p', { class: 'mut' }, 'Uma linha para cada atividade, com dia e horário. Se no mesmo dia tem apresentação e bate-papo, são duas linhas. O sistema conta sozinho as apresentações e acha a primeira e a última data.'), onde,
    h('div', { class: 'linha' }, h('button', { type: 'button', class: '', onclick: () => { incluir().els.tipo.focus(); mudou(); } }, '+ Incluir outra atividade')), resumo);
  return { no, rascunho: () => { const as = linhas.map(ler).filter(a => !vazia(a)); return as.length ? as : null; },
    pegar: () => { const as = []; linhas.forEach((l, i) => { const a = ler(l), t = 'Atividade ' + (i + 1) + ': '; if (vazia(a)) return;
      for (const [k, rot] of [['dia', 'dia'], ['inicio', 'horário'], ['fim', 'horário']]) if (l.els[k].validity.badInput) { l.els[k].focus(); throw new Error(t + rot + ' incompleto.'); }
      if (!a.dia) { l.els.dia.focus(); throw new Error(t + 'falta o dia.'); } const y = Number(a.dia.slice(0, 4)), z = Number(hoje().slice(0, 4)); if (y < z - 2 || y > z + 2) { l.els.dia.focus(); throw new Error(t + 'confira o ano.'); }
      if (a.fim && !a.inicio) { l.els.inicio.focus(); throw new Error(t + 'falta o horário de começo.'); } as.push(a); }); return as.sort(porDia); } };
}

// ---------- nova contratação ----------
async function nova() {
  const FORM = 'nova_contratacao';
  const L = await listas();
  const [pecas, locais, antigas, ras] = await Promise.all([q(sb.from('espetaculos').select('id,nome').eq('ativo', true).order('nome')), q(sb.from('locais').select('id,nome,cidade').eq('ativo', true).order('nome')),
    q(sb.from('v_contratacoes').select('id,espetaculo,local,data_inicio,data_fim').neq('situacao', 'cancelada').order('id', { ascending: false })), q(sb.from('rascunhos').select('dados,versao,atualizado_em').eq('formulario', FORM).eq('referencia', ''))]);
  let r = ras[0], versao = r ? r.versao : 0, chave = (r && r.dados.chave) || crypto.randomUUID(), tempo, fila = Promise.resolve(), acabou = false, conflito = false;
  // O rascunho do servidor vale mais: pode ter vindo de outro aparelho
  memo.tirar(FORM);
  const estado = h('p', { class: 'mut', role: 'status' }, r ? 'Continuando de onde você parou, em ' + quando(r.atualizado_em) + '.' : 'O que você preencher fica guardado sozinho.');
  const lado = h('div', null), temConteudo = v => Object.values(v).some(x => x);
  const salvar = v => { fila = fila.then(async () => {
    if (acabou || conflito) return;
    try {
      const s = await rpc('salvar_rascunho', { p_formulario: FORM, p_dados: { ...v, chave }, p_versao: versao });
      if (s.salvo) { versao = s.versao; estado.textContent = 'Guardado às ' + new Date(s.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '. Você pode continuar em outro aparelho.'; }
      else { conflito = true; estado.replaceChildren('Este rascunho mudou em outro aparelho. ', h('button', { class: 'txt', type: 'button', onclick: rota }, 'Abrir a versão mais nova')); }
    } catch (e) { estado.textContent = 'Ainda não consegui guardar: ' + e.message; }
  }); return fila; };
  let peca = null, nn = 0;
  const equipe = async (v, els) => {
    if (v.espetaculo === peca) return; peca = v.espetaculo; const eu = ++nn;
    const nome = (pecas.find(p => String(p.id) === peca) || {}).nome, ops = antigas.filter(c => c.espetaculo === nome), antes = els.repetir.value;
    els.repetir.replaceChildren(h('option', { value: '' }, ops.length ? 'Não, começar com a equipe fixa' : 'Ainda não há outra desta peça'), ...ops.map(c => h('option', { value: c.id }, c.local + ', ' + periodo(c)))); els.repetir.value = ops.some(c => String(c.id) === String(antes)) ? antes : '';
    if (!peca) return lado.replaceChildren();
    try {
      const eq = await q(sb.from('espetaculo_equipe').select('id,funcao,valor_referencia,pessoas(nome),rubricas(nome)').eq('espetaculo_id', peca).eq('ativo', true).order('id'));
      if (eu !== nn) return;
      lado.replaceChildren(h('h3', null, 'Equipe fixa desta peça'), eq.length ? h('div', null, eq.map(e => h('div', { class: 'item' }, h('div', null, h('b', null, e.pessoas.nome), h('small', null, e.funcao || e.rubricas.nome)), h('span', { class: 'valor' }, brl(e.valor_referencia)))), h('p', { class: 'mut' }, 'Entra sozinha na contratação. Se alguém não puder ir, você troca na ficha.')) : h('p', { class: 'mut' }, 'Esta peça ainda não tem equipe fixa. Você inclui as pessoas na ficha.'));
    } catch (e) { if (eu === nn) lado.replaceChildren(h('p', { class: 'erro' }, e.message)); }
  };
  const v0 = r ? r.dados : {}, ag = agendaForm(L.atividades, v0.agenda || [...new Set([v0.inicio, v0.fim])].filter(Boolean).map(dia => ({ dia })), () => f.els.local.dispatchEvent(new Event('change'))), conta = h('p', { class: 'nota larga', role: 'status' });
  const f = form({ id: FORM, semMemo: true, campos: [
    { nome: 'espetaculo', rot: 'Peça', tipo: 'lista', opcoes: pecas, valor: v0.espetaculo, larga: true },
    { nome: 'local', rot: 'Unidade ou lugar', tipo: 'lista', opcoes: locais.map(l => ({ id: l.id, nome: l.nome + (l.cidade ? ' (' + l.cidade + ')' : '') })), valor: v0.local, larga: true },
    { nome: 'empresa', rot: 'CNPJ previsto', tipo: 'lista', vazio: 'Ainda não sei', opcoes: L.empresas.filter(e => e.cnpj), valor: v0.empresa, obrig: false, ajuda: 'Serve para calcular o imposto. O administrativo confirma depois.' },
    { nome: 'repetir', rot: 'Repetir orçamento e equipe de outra vez?', tipo: 'lista', vazio: 'Não', opcoes: antigas.map(c => ({ id: c.id, nome: c.local + ', ' + periodo(c) })), valor: v0.repetir, obrig: false, larga: true }, ...camposGastos(L, id => v0['g' + id])],
    botao: 'Criar contratação', aoMudar: (v, els) => { somaGastos(L, els, conta); equipe(v, els); clearTimeout(tempo); tempo = setTimeout(() => { const tudo = { ...v, agenda: ag.rascunho() }; if (versao || temConteudo(tudo)) salvar(tudo); }, 700); },
    enviar: async v => {
      const agenda = ag.pegar(); clearTimeout(tempo);
      // A mesma chave impede criar duas vezes, mesmo se a internet cair no meio
      const id = await rpc('criar_com_agenda', { p_local: Number(v.local), p_agenda: agenda, p_chave: chave, ...(v.repetir ? { p_origem: Number(v.repetir) } : { p_espetaculo: Number(v.espetaculo) }) });
      acabou = true; await fila;
      if (v.empresa) { try { await rpc('prever_cnpj', { p_contratacao: id, p_empresa: Number(v.empresa) }); } catch { aviso('Criada, mas o CNPJ previsto não foi salvo. Escolha de novo no passo 2.', true); } }
      try { await orcamentoDaEquipe(id); } catch { aviso('Criada, mas o orçamento não foi preenchido. Use o botão “Preencher com a equipe” no passo 2.', true); }
      const gs = linhasGastos(L, v).filter(x => x.valor > 0); if (gs.length) { try { await rpc('prever_gastos', { p_contratacao: id, p_linhas: gs }); } catch { aviso('Criada, mas a previsão de gastos não foi salva. Preencha de novo no passo 2.', true); } }
      try { await q(sb.from('rascunhos').delete().eq('formulario', FORM).eq('referencia', '')); } catch { }
      location.hash = '#/ficha/' + id;
    }, extra: r ? acao('Limpar e começar de novo', async () => { acabou = true; clearTimeout(tempo); await fila; await q(sb.from('rascunhos').delete().eq('formulario', FORM).eq('referencia', '')); rota(); }, 'txt') : '' });
  equipe({ espetaculo: f.els.espetaculo.value }, f.els); f.els.local.closest('.campo').after(h('h2', { class: 'larga' }, 'Agenda'), ag.no, h('h2', { class: 'larga' }, 'Empresa e orçamento'));
  const g1 = f.els['g' + tiposDeGasto(L)[0].id].closest('.campo'); g1.before(h('h2', { class: 'larga' }, 'Previsão de gastos'), h('p', { class: 'mut larga' }, 'Cada tipo vira uma linha da PCAP. Deixe em branco o que não vai ter. Dá para completar depois, no passo 2.')); g1.parentElement.append(conta); somaGastos(L, f.els, conta);
  return h('section', { class: 'bloco' }, h('h1', null, 'Nova contratação'), estado, f, lado);
}

// Monta as linhas do orçamento a partir da equipe, sem digitar de novo. Primeiro põe as novas, depois tira as antigas.
async function orcamentoDaEquipe(id) {
  const [ver] = await q(sb.from('orcamento_versoes').select('id,travada').eq('contratacao_id', id).eq('tipo', 'enviado').order('numero', { ascending: false }).limit(1));
  if (!ver || ver.travada) throw new Error('Este orçamento já está travado.');
  const [eq, li] = await Promise.all([q(sb.from('v_equipe').select('*').eq('contratacao_id', id).is('removida_em', null).order('id')), q(sb.from('orcamento_linhas').select('id,rubrica_id,valor_unitario,observacao').eq('versao_id', ver.id))]);
  if (!eq.length) return;
  const g = new Map();
  // Pessoa ainda sem cachê fica com o valor que já estava no orçamento. A observação escrita também continua.
  const antiga = r => li.find(l => l.rubrica_id === r) || {}, comObs = new Set();
  for (const e of eq) {
    const valor = e.valor_unitario ?? antiga(e.rubrica_id).valor_unitario ?? 0, k = [e.rubrica_id, e.quantidade, valor].join('|'), l = g.get(k); if (l) { l.pessoas++; continue; }
    g.set(k, { versao_id: ver.id, rubrica_id: e.rubrica_id, pessoas: 1, quantidade: e.quantidade, valor_unitario: valor, ordem: e.rubrica_id, observacao: comObs.has(e.rubrica_id) ? null : antiga(e.rubrica_id).observacao ?? null }); comObs.add(e.rubrica_id);
  }
  await q(sb.from('orcamento_linhas').insert([...g.values()]));
  // Item sem ninguém na equipe continua na lista, e o passo 2 avisa que falta o nome
  const rub = new Set(eq.map(e => e.rubrica_id)), velhas = li.filter(l => rub.has(l.rubrica_id)).map(l => l.id);
  if (velhas.length) await q(sb.from('orcamento_linhas').delete().in('id', velhas));
}

// Previsão de gastos: cada tipo é uma linha do orçamento que vai para o Sesc
const camposGastos = (L, valor) => tiposDeGasto(L).map(r => ({ nome: 'g' + r.id, rot: r.nome, tipo: 'dinheiro', obrig: false, quieto: true, valor: valor(r.id) }));
const linhasGastos = (L, v) => tiposDeGasto(L).map(r => ({ rubrica: r.id, valor: v['g' + r.id] || 0 }));
const somaCampos = (L, els) => tiposDeGasto(L).reduce((a, r) => a + Math.round((dinheiro(els['g' + r.id].value) || 0) * 100), 0) / 100;
function somaGastos(L, els, onde, junto = 0) {
  const s = somaCampos(L, els), falta = Math.round((junto - s) * 100) / 100;
  onde.className = (junto && falta ? 'falta' : 'nota') + ' larga'; onde.replaceChildren('Total da previsão de gastos: ', h('b', null, brl(s)), junto && falta > 0 ? '. Faltam ' + brl(falta) + ' para chegar ao valor de hoje.' : junto && falta < 0 ? '. Passou ' + brl(-falta) + ' do valor de hoje.' : '');
}

// ---------- textos prontos: o sistema monta, a pessoa revisa e envia pelo e-mail dela. Nada sai sozinho. ----------
// Troca {campo} pelo valor. Linha em que todos os campos estão vazios sai do texto.
function preencher(t, v) {
  return t.split('\n').filter(l => { const c = [...l.matchAll(/\{(\w+)\}/g)]; return !c.length || c.some(m => v[m[1]]); }).join('\n').replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] || '' : m).replace(/\n{3,}/g, '\n\n');
}
async function copiar(t, el) {
  try { await navigator.clipboard.writeText(t); } catch { if (!el) throw new Error('Não consegui copiar. Selecione o texto e copie.'); el.focus(); el.select(); if (!document.execCommand('copy')) throw new Error('Não consegui copiar. Selecione o texto e copie.'); }
  aviso('Copiado. Agora é só colar.');
}
async function carta({ chave, guardar, titulo, vars, para, explica, feito, enviar }) {
  const [[m], [cf]] = await Promise.all([q(sb.from('textos_prontos').select('*').eq('chave', chave)), q(sb.from('configuracoes').select('valor').eq('chave', 'dias_uteis_pagar_equipe'))]);
  const v = { assina: EU.nome, dias_pagar: cf ? String(Number(cf.valor)) : '3', ...vars }, K = 'carta:' + guardar, antes = memo.ler(K) || {}, dest = CFG.teste ? EU.email : para;
  const d = h('dialog', { class: 'carta' }), erro = h('p', { class: 'erro oculto', role: 'alert' }), n = 'k' + (++nid);
  const as = h('input', { id: n + 'a', type: 'text', maxlength: 300, value: antes.as ?? preencher(m.assunto, v) }), tx = h('textarea', { id: n + 't', maxlength: 8000, rows: 16, value: antes.tx ?? preencher(m.corpo, v) });
  const falta = h('p', { class: 'falta' }, 'Falta completar o que está entre colchetes: [complete aqui].'), ver = () => falta.classList.toggle('oculto', !tx.value.includes('[complete aqui'));
  for (const e of [as, tx]) e.addEventListener('input', () => { memo.por(K, { as: as.value, tx: tx.value }); erro.classList.add('oculto'); ver(); });
  const falha = e => { erro.textContent = e.message; erro.classList.remove('oculto'); erro.scrollIntoView({ block: 'nearest' }); }, tenta = (rot, f, cls = '') => acao(rot, async () => { try { await f(); } catch (e) { falha(e); } }, cls);
  const andamento = h('p', { class: 'nota oculto', role: 'status' }), dizer = (t, abrir) => { andamento.replaceChildren(t, ...(abrir ? [' ', h('a', { href: 'https://mail.google.com/mail/#drafts', target: '_blank', rel: 'noopener noreferrer' }, 'Abrir meus rascunhos')] : [])); andamento.classList.toggle('oculto', !t); };
  const rascunho = async () => {
    erro.classList.add('oculto');
    if (tx.value.includes('[complete aqui')) throw new Error('Complete antes o que está entre colchetes.');
    dizer('Criando o rascunho. Leva uns 10 segundos.');
    try {
    const { data: { session } } = await sb.auth.getSession(), r = await fetch(CFG.rascunho, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ entrada: session.access_token, chave, assunto: as.value, corpo: tx.value }), signal: AbortSignal.timeout(60000) }), j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'Não consegui criar o rascunho. Copie o texto.'); dizer(j.anexo ? 'Pronto. O rascunho está no seu e-mail, com o informativo anexado. Revise e envie por lá.' : 'Pronto. O rascunho está no seu e-mail. Revise e envie por lá.', true);
    } catch (e) { dizer(''); throw e.name === 'TimeoutError' ? new Error('Demorou demais. Veja se o rascunho já está no seu e-mail antes de tentar de novo.') : e; }
  };
  ver();
  d.append(h('h2', null, titulo), h('p', { class: 'nota' }, explica || 'O texto já está pronto. Revise, mude o que quiser e envie pelo seu e-mail. O sistema não envia nada sozinho.'),
    h('p', null, 'Para: ', h('b', null, dest || 'falta o e-mail no cadastro desta pessoa'), CFG.teste ? h('small', { class: 'mut' }, ' (na fase de testes, mande só para você)') : ''), falta,
    h('div', { class: 'campo' }, h('label', { for: n + 'a' }, 'Assunto'), as), h('div', { class: 'campo' }, h('label', { for: n + 't' }, 'Mensagem'), tx),
    m.anexo ? h('p', null, CFG.rascunho ? 'Vai anexado sozinho no rascunho: ' : 'Anexe também: ', h('a', { href: m.anexo, target: '_blank', rel: 'noopener noreferrer' }, 'Informativo 001/2026')) : chave === 'acordo' ? h('p', { class: 'mut' }, 'Lembre de anexar o Informativo 001/2026.') : '', erro, andamento,
    h('div', { class: 'linha' }, CFG.rascunho ? tenta('Criar rascunho no meu e-mail', rascunho, 'pri') : '', tenta('Copiar a mensagem', () => copiar(tx.value, tx), CFG.rascunho ? '' : 'pri'), tenta('Copiar o assunto', () => copiar(as.value, as)), h('a', { class: 'bot', href: 'https://mail.google.com/mail/?view=cm&fs=1', target: '_blank', rel: 'noopener noreferrer' }, 'Abrir e-mail novo')),
    h('div', { class: 'linha' }, feito ? tenta(feito, async () => { await enviar(as.value.trim(), tx.value.trim()); memo.tirar(K); d.close(); }) : '', h('button', { type: 'button', class: 'txt', onclick: () => { memo.tirar(K); as.value = preencher(m.assunto, v); tx.value = preencher(m.corpo, v); ver(); } }, 'Voltar ao texto padrão'), h('button', { type: 'button', class: 'txt', onclick: () => d.close() }, 'Fechar')));
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); d.scrollTop = 0; return d;
}
async function textos() {
  if (!fin()) return h('section', { class: 'bloco' }, h('h1', null, 'Textos prontos'), h('p', null, 'Quem muda os textos é o administrativo.'));
  const ts = await q(sb.from('textos_prontos').select('*').order('nome'));
  return [h('section', { class: 'bloco' }, h('a', { href: '#/' }, '← Contratações'), h('h1', null, 'Textos prontos'), h('p', null, 'São os modelos dos e-mails. O que está entre chaves, como {nome} ou {valor}, o sistema troca sozinho. Quem envia ainda pode mudar o texto de cada pessoa.')),
    ts.map(t => h('section', { class: 'bloco' }, h('h2', null, t.nome), form({ id: 'texto:' + t.chave, botao: 'Salvar modelo', campos: [{ nome: 'a', rot: t.chave === 'rodape_ficha' ? 'Primeira linha' : 'Assunto', valor: t.assunto, larga: true }, { nome: 'c', rot: t.chave === 'rodape_ficha' ? 'Segunda linha' : 'Mensagem', tipo: 'texto', limite: 8000, valor: t.corpo }, ...(t.chave === 'acordo' ? [{ nome: 'x', rot: 'Endereço do informativo', tipo: 'link', obrig: false, larga: true, valor: t.anexo, ajuda: 'Cole o endereço de um PDF no Drive, aberto para quem tem o link. Ele vai anexado no rascunho do acordo.' }] : [])],
      enviar: async v => { await q(sb.from('textos_prontos').update({ assunto: v.a, corpo: v.c, ...(t.chave === 'acordo' ? { anexo: v.x } : {}) }).eq('chave', t.chave)); memo.tirar('texto:' + t.chave); await refaz('Modelo salvo.'); } })))];
}

// ---------- ficha ----------
const PCAP = { enviada: ['Esperando resposta', 'alerta'], validada: ['Validada pela unidade', 'alerta'], devolvida: ['Voltou para ajuste', 'ruim'], aprovada: ['Aprovada', 'ok'], recusada: ['Recusada', 'ruim'] };
const DOC = { ok: ['Certo', 'ok'], conferir: ['Falta conferir', 'alerta'], refazer: ['Refazer: a equipe mudou', 'ruim'], vencido: ['Vencido', 'ruim'], vence_antes: ['Vence antes da apresentação', 'ruim'], falta: ['Falta', 'ruim'] };
const ACO = { falta: ['Falta enviar', 'ruim'], mudou: ['Mudou: enviar de novo', 'ruim'], enviado: ['Esperando resposta', 'alerta'], confirmado: ['De acordo', 'ok'] };
const PAG = { a_pedir_nota: ['Pedir a nota', ''], nota_pedida: ['Nota pedida', 'alerta'], nota_recebida: ['Nota recebida', 'alerta'], pago: ['Pago', 'ok'], cancelado: ['Cancelado', ''] };
let aberto = null, fichaId = null;
// Tudo da página vem em duas buscas: os dados e as contas. A primeira depois de uma pausa demora, porque o servidor precisa preparar as contas.
// Então ela começa quando a pessoa aponta para o trabalho, e um pedido vazio mantém tudo pronto enquanto alguém está usando a página.
// Dois pedidos frios ao mesmo tempo disputam o servidor: a busca espera o pedido vazio que já estiver no caminho.
let adiantada = null, mexeu = Date.now(), esquentando = null;
const buscar = id => Promise.all([rpc('ficha_dados', { p_contratacao: id }), rpc('ficha_contas', { p_contratacao: id })]).then(([d, k]) => ({ ...d, ...k, faltas: k.X.pendencias.filter(p => p.conta) }));
const novaBusca = id => esquentando ? esquentando.then(() => buscar(id)) : buscar(id);
const serve = (a, id) => a && a.id === id && (!a.em || Date.now() - a.em < 2000);          // resposta que ainda vem ou que acabou de chegar
const adiantar = id => { if (serve(adiantada, id)) return; const a = adiantada = { id, em: 0, p: novaBusca(id) }; a.p.then(() => { a.em = Date.now(); }, () => { a.em = 1; }); };
const buscaFicha = id => { const a = adiantada; adiantada = null; return serve(a, id) ? a.p.catch(() => novaBusca(id)) : novaBusca(id); };
const aquecer = () => { if (EU && !esquentando && !document.hidden && Date.now() - mexeu < 180000 && /^(#\/(ficha\/.*)?)?$/.test(location.hash)) { const p = esquentando = buscar(0).catch(() => {}).then(() => { if (esquentando === p) esquentando = null; }); } };
for (const e of ['pointerdown', 'keydown', 'pointermove']) addEventListener(e, () => { const parado = Date.now() - mexeu > 180000; mexeu = Date.now(); if (parado) aquecer(); }, { passive: true });
setInterval(aquecer, 25000);
async function ficha(id) {
  if (fichaId !== id) { fichaId = id; aberto = null; }
  const [L, D] = await Promise.all([listas(), buscaFicha(id)]);
  const { c, bruto, passos, equipe, versoes, resumo, linhas, pend, pcap, docs, parcelas, pagos, decisoes, gs, acordos, conta, cacheEq, divisao, agenda, ajustes, adiant, acertos, fec, movs, faltas, X } = D;
  if (!c) return h('section', { class: 'bloco' }, h('h1', null, 'Contratação não encontrada'), h('p', null, 'Ela não existe ou não está com você.'), h('a', { class: 'bot', href: '#/' }, 'Voltar para a lista'));
  for (const p of passos) { if (p.passo === 3 && p.situacao === 'pendente') p.detalhe = 'Pronto para liberar'; if (p.passo === 11 && !parcelas.length) p.detalhe = 'Parcelas não cadastradas'; }
  const time = equipe.filter(e => !e.removida_em), ids = [...new Set(time.map(e => e.pessoa_id))];
  const alvo = ['contratacao_id.eq.' + id]; if (bruto.empresa_id) alvo.push('empresa_id.eq.' + bruto.empresa_id); if (ids.length) alvo.push('pessoa_id.in.(' + ids.join(',') + ')');
  const [enviados, associados, [emp = null]] = await Promise.all([q(sb.from('documentos').select('*').eq('situacao', 'enviado').or(alvo.join(',')).order('id', { ascending: false })),
    ids.length ? q(sb.from('v_associados').select('pessoa_id,situacao').in('pessoa_id', ids)) : [], bruto.empresa_id ? q(sb.from('empresas_pagadoras').select('*').eq('id', bruto.empresa_id)) : []]);
  const assoc = new Map(associados.map(a => [a.pessoa_id, a.situacao]));
  X.local = c.local;
  const pronta = X.finalizacoes.some(x => !x.reaberta_em), parada = c.situacao === 'cancelada' || pronta, F = fin() && !parada, P = !parada, feitos = passos.filter(p => p.situacao === 'feito').length;
  if (aberto === null) aberto = c.passo_atual;
  const tg = totaisGastos(gs);
  const depois = async (texto, fid) => { if (fid) memo.tirar(fid); if (fichaId !== id || !location.hash.startsWith('#/ficha/' + id)) return; const y = scrollY, n = await ficha(id); if (location.hash.startsWith('#/ficha/' + id)) { mostrar(...[n].flat()); scrollTo(0, y); if (texto) aviso(texto); } };
  const k = s => 'f' + id + ':' + s, so = t => h('p', { class: 'mut' }, t);
  const versao = versoes[0], ult = pcap[0], esperando = ult && (ult.situacao === 'enviada' || ult.situacao === 'validada'), livre = P && versao && !versao.travada;

  const preparo = agenda.filter(a => a.classe === 'preparo'), comPublico = agenda.filter(a => a.classe !== 'preparo');
  const blocoAgenda = () => {
    const ini = agenda.length ? agenda.map(a => ({ ...a, tipo: a.tipo_id })) : [...new Set([bruto.data_inicio, bruto.data_fim])].filter(Boolean).map(dia => ({ dia })), ag = P ? agendaForm(L.atividades, ini) : null, sec = h('section', { class: 'bloco', id: 'agenda' });
    const f = P ? form({ id: k('agenda'), semMemo: true, principal: !agenda.length, campos: [], botao: 'Salvar agenda', enviar: async () => { await rpc('salvar_agenda', { p_contratacao: id, p_itens: ag.pegar(), p_versao: bruto.agenda_versao }); const antes = bruto.apresentacoes, [n] = await q(sb.from('contratacoes').select('apresentacoes').eq('id', id));
      await depois(n.apresentacoes !== antes ? 'Agenda salva. O número de apresentações mudou: confira as quantidades da equipe e do orçamento no passo 2.' : 'Agenda salva.'); } }) : '';
    if (f) f.querySelector('.grade').append(ag.no);
    sec.append(h('h2', null, 'Agenda'), ...(agenda.length ? [h('p', { class: 'mut' }, contaTipos(agenda)), agenda.length > 8 ? h('details', null, h('summary', null, 'Ver as ' + agenda.length + ' atividades'), verAgenda(agenda)) : verAgenda(agenda)] : [h('p', { class: 'falta' }, bruto.data_inicio ? 'Falta detalhar: por enquanto só há ' + (bruto.data_fim !== bruto.data_inicio ? 'a primeira e a última data' : 'a data') + '. Ponha cada dia, com horário e tipo de atividade.' : 'Ainda não há datas.')]),
      ...(P ? [h('details', null, h('summary', null, agenda.length ? 'Mudar a agenda' : 'Preencher a agenda'), f)] : []));
    return sec;
  };
  const irAgenda = () => P ? h('button', { type: 'button', class: 'txt', onclick: () => { const x = $('agenda'); x.scrollIntoView(); const d = [...x.querySelectorAll(':scope > details')].pop(); if (d) d.open = true; } }, agenda.length ? 'Mudar a agenda' : 'Preencher a agenda') : '';

  const verEquipe = () => [h('h3', null, 'Equipe'), time.length ? time.map(e => h('div', { class: 'item' }, h('div', null, h('b', null, e.pessoa), assoc.get(e.pessoa_id) && !['aprovada', 'dispensada'].includes(assoc.get(e.pessoa_id)) ? [' ', h('a', { class: 'tag ' + ASS[assoc.get(e.pessoa_id)][1], href: '#/pessoa/' + e.pessoa_id }, ASS[assoc.get(e.pessoa_id)][0])] : '', h('small', null, [e.funcao, e.rubrica].filter(Boolean).join(' · '), ' · ', Number(e.quantidade).toLocaleString('pt-BR'), ' × ', brl(e.valor_unitario))), h('span', { class: 'valor' }, brl(e.total)),
    P ? h('div', { class: 'linha' }, h('button', { type: 'button', class: 'peq', onclick: () => janela('Trocar ' + e.pessoa, 'Quem entra recebe o mesmo valor. Você pode mudar depois.', [{ nome: 'nova', rot: 'Quem entra no lugar', tipo: 'pessoa' }, motivo(), { nome: 'fixa', rot: 'Trocar também na equipe fixa da peça', tipo: 'marca' }], 'Trocar', async v => { await rpc('trocar_na_equipe', { p_equipe: e.id, p_nova_pessoa: Number(v.nova), p_motivo: v.motivo, p_definitiva: v.fixa }); await depois('Troca feita.'); }) }, 'Trocar'),
      h('button', { type: 'button', class: 'peq', onclick: () => janela('Mudar cachê de ' + e.pessoa, 'O valor anterior fica guardado no histórico.', [{ nome: 'valor', rot: 'Novo valor por unidade', tipo: 'dinheiro' }, ...(e.valor_unitario === null ? [] : [motivo()])], 'Salvar valor', async v => { await rpc('definir_valor_equipe', { p_equipe: e.id, p_valor: v.valor, p_motivo: v.motivo || null }); await depois('Valor salvo. Se já montou o orçamento, use “Preencher com a equipe”.'); }) }, 'Cachê'),
      h('button', { type: 'button', class: 'peq', onclick: () => janela('Tirar ' + e.pessoa + ' da equipe', '', [motivo()], 'Tirar', async v => { await rpc('remover_da_equipe', { p_equipe: e.id, p_motivo: v.motivo }); await depois('Saiu da equipe.'); }) }, 'Tirar')) : '')) : so('Ninguém na equipe ainda.'),
    P ? h('details', null, h('summary', null, 'Incluir pessoa'), form({ id: k('pessoa'), principal: false, botao: 'Incluir na equipe', campos: [{ nome: 'p', rot: 'Pessoa', tipo: 'pessoa' }, { nome: 'r', rot: 'Rubrica', tipo: 'lista', opcoes: L.rubricas.filter(r => r.precisa_nome) }, { nome: 'f', rot: 'Função', obrig: false, dica: 'Ex.: atriz' }, { nome: 'q', rot: 'Quantidade', tipo: 'numero', valor: bruto.apresentacoes || 1, passo: '0.5', min: 0.5, ajuda: 'Apresentações ou dias' }, { nome: 'v', rot: 'Valor por unidade', tipo: 'dinheiro' }],
      enviar: async v => { const [n] = await q(sb.from('equipe_projeto').insert({ projeto_id: c.projeto_id, contratacao_id: id, pessoa_id: Number(v.p), rubrica_id: Number(v.r), funcao: v.f, quantidade: v.q }).select('id')); memo.tirar(k('pessoa')); try { await rpc('definir_valor_equipe', { p_equipe: n.id, p_valor: v.v }); } catch (e) { await depois(); aviso('A pessoa entrou, mas o cachê não foi salvo. Use o botão “Cachê”.', true); return; } await depois('Pessoa incluída.', k('pessoa')); } })) : ''];

  const nomePrevisto = (L.empresas.find(e => e.id === bruto.empresa_prevista_id) || {}).nome;
  const verPrevisto = () => bruto.empresa_id ? h('p', null, 'CNPJ liberado: ', h('b', null, c.empresa)) : !P ? '' : [h('h3', null, 'CNPJ previsto'), nomePrevisto ? h('p', null, h('b', null, nomePrevisto), '. O administrativo confirma no passo 3.') : so('Escolha para o imposto entrar na conta. O administrativo confirma no passo 3.'),
    h('details', { open: !nomePrevisto }, h('summary', null, nomePrevisto ? 'Mudar o CNPJ previsto' : 'Escolher o CNPJ previsto'), form({ id: k('previsto'), principal: false, botao: 'Salvar CNPJ previsto', campos: [{ nome: 'e', rot: 'Empresa', tipo: 'lista', opcoes: L.empresas.filter(e => e.cnpj), valor: bruto.empresa_prevista_id, larga: true }], enviar: async v => { await rpc('prever_cnpj', { p_contratacao: id, p_empresa: Number(v.e) }); await depois('CNPJ previsto salvo. O total já foi recalculado.', k('previsto')); } }))];
  const ehGasto = l => (L.rubricas.find(r => r.id === l.rubrica_id) || {}).aceita_gasto, pais = new Set(L.rubricas.map(r => r.dentro_de).filter(Boolean));
  const temDesp = !versao || linhas.some(l => l.versao_id === versao.id && Number(l.total) > 0 && ehGasto(l));
  // A PCAP em duas partes, equipe e gastos, com a soma de cada grupo do Sesc
  const grupos = ls => [...new Set([...GRUPOS_SESC, ...ls.map(l => l.grupo_sesc || 'Outros')])].map(g => [g, ls.filter(l => (l.grupo_sesc || 'Outros') === g)]).filter(([, x]) => x.length);
  const separada = (li, linha) => [['Equipe e outros custos', li.filter(l => !ehGasto(l))], ['Previsão de gastos', li.filter(ehGasto)]].map(([t, ls]) => ls.length ? [h('h4', { class: 'linha entre' }, h('span', null, t), h('span', { class: 'valor' }, brl(soma(ls, 'total')))),
    grupos(ls).map(([g, x]) => [h('p', { class: 'grupo linha entre' }, h('span', null, g), h('span', null, brl(soma(x, 'total')))), x.map(linha)])] : '');
  const nomesDe = l => { const n = time.filter(e => e.rubrica_id === l.rubrica_id).map(e => e.pessoa); return n.length && linhas.filter(x => x.versao_id === l.versao_id && x.rubrica_id === l.rubrica_id).length === 1 ? n.join(', ') : ''; };
  const contaLinha = (l, nomes) => h('div', null, h('b', null, l.rubrica), h('small', null, ehGasto(l) && Number(l.pessoas) === 1 && Number(l.quantidade) === 1 ? 'Verba' : [ehGasto(l) ? Number(l.pessoas).toLocaleString('pt-BR') : plural(Number(l.pessoas).toLocaleString('pt-BR'), 'pessoa', 'pessoas'), ' × ', Number(l.quantidade).toLocaleString('pt-BR'), ' × ', brl(l.valor_unitario)]),
    l.nome_sesc && l.nome_sesc !== l.rubrica ? h('small', null, 'No site do Sesc: ' + l.nome_sesc) : '', l.observacao || nomes ? h('small', null, 'Observação: ' + (l.observacao || nomes)) : '');
  // Tudo o que costuma entrar numa PCAP e ainda não está neste orçamento, para preencher de uma vez
  const completarForm = li => {
    const tem = new Set(li.map(l => l.rubrica_id)), faltam = L.rubricas.filter(r => !r.aceita_gasto && !tem.has(r.id)); if (!faltam.length) return '';
    const conta = h('p', { role: 'status' }), num = t => Number(t) || 0;
    const somar = els => { const s = faltam.reduce((a, r) => a + Math.round(num(els['p' + r.id].value) * num(els['q' + r.id].value) * (dinheiro(els['v' + r.id].value) || 0) * 100), 0) / 100; conta.replaceChildren('Soma do que vai entrar: ', h('b', null, brl(s))); };
    const f = form({ id: k('completar') + versao.id, principal: false, botao: 'Incluir os itens preenchidos', aoMudar: (v, els) => somar(els),
      campos: faltam.flatMap(r => [{ nome: 'p' + r.id, rot: 'Pessoas', tipo: 'numero', valor: 1 }, { nome: 'q' + r.id, rot: { apresentacoes: 'Apresentações', dias: 'Dias', verba: 'Vezes' }[r.unidade], tipo: 'numero', valor: r.unidade === 'apresentacoes' ? bruto.apresentacoes || 1 : 1, passo: '0.5', min: 0.5 }, { nome: 'v' + r.id, rot: 'Valor', tipo: 'dinheiro', obrig: false, quieto: true }]),
      enviar: async v => {
        const novas = faltam.filter(r => v['v' + r.id] > 0).map(r => ({ versao_id: versao.id, rubrica_id: r.id, pessoas: v['p' + r.id], quantidade: v['q' + r.id], valor_unitario: v['v' + r.id], ordem: r.id }));
        if (!novas.length) throw new Error('Escreva o valor de pelo menos um item.');
        await q(sb.from('orcamento_linhas').insert(novas)); await depois(novas.length === 1 ? 'Item incluído no orçamento.' : novas.length + ' itens incluídos no orçamento.', k('completar') + versao.id);
      } });
    f.querySelector('.grade').replaceWith(h('div', null, grupos(faltam).map(([g, rs]) => [h('p', { class: 'grupo' }, g), rs.map(r => h('fieldset', { class: 'itemorc' }, h('legend', null, r.nome), ['p', 'q', 'v'].map(x => f.els[x + r.id].closest('.campo'))))]), conta)); somar(f.els);
    return h('details', null, h('summary', null, 'Completar com outros itens da PCAP'), h('p', { class: 'mut' }, 'Escreva o valor só do que vai ter. O que ficar sem valor não entra. Quem precisa de nome na equipe aparece depois na lista do que falta.'), f);
  };
  const preverForm = li => {
    const gs = li.filter(ehGasto), num = gs.filter(l => pais.has(l.rubrica_id)), junto = soma(num, 'total'), total = id => soma(gs.filter(l => l.rubrica_id === id), 'total'), conta = h('p', { role: 'status' }), hoje1 = junto ? soma(gs, 'total') : 0;
    const f = form({ id: k('gastos') + versao.id, principal: false, botao: 'Salvar previsão de gastos', campos: camposGastos(L, id => total(id) ? comCentavos(total(id)) : ''), aoMudar: (v, els) => somaGastos(L, els, conta, hoje1),
      enviar: async v => { const ls = linhasGastos(L, v); if (junto && !ls.some(x => x.valor > 0)) throw new Error('Divida o valor entre os tipos de gasto.'); await rpc('prever_gastos', { p_contratacao: id, p_linhas: [...ls, ...new Set(num.map(l => l.rubrica_id))].map(x => x.rubrica ? x : { rubrica: x, valor: 0 }) }); await depois('Previsão de gastos salva no orçamento da PCAP.', k('gastos') + versao.id); } });
    f.querySelector('.grade').append(conta); somaGastos(L, f.els, conta, hoje1);
    return h('details', { open: !temDesp || !!junto, class: temDesp && !junto ? '' : 'falta' }, h('summary', null, !temDesp ? 'Falta a previsão de gastos' : junto ? 'Falta separar ' + brl(junto) + ' de “' + num[0].rubrica + '”' : 'Mudar a previsão de gastos'),
      h('p', { class: 'mut' }, 'Escreva quanto prevê para cada tipo. Cada um vira uma linha da PCAP e já aparece em “Previsto”. Se a conta for por pessoa ou por dia, salve e use “Mudar” na linha.'), f);
  };
  const verOrc = () => {
    if (!versao) return so('Sem orçamento.');
    const li = linhas.filter(l => l.versao_id === versao.id), r = resumo.find(x => x.versao_id === versao.id);
    const campos = l => [{ nome: 'r', rot: 'Rubrica', tipo: 'lista', opcoes: L.rubricas.filter(r => !pais.has(r.id) || (l && l.rubrica_id === r.id)), valor: l && l.rubrica_id }, { nome: 'p', rot: 'Pessoas', tipo: 'numero', valor: l ? l.pessoas : 1 }, { nome: 'q', rot: 'Quantidade', tipo: 'numero', valor: l ? l.quantidade : 1, passo: '0.5', min: 0.5, ajuda: 'Apresentações, dias ou 1 se for verba' }, { nome: 'v', rot: 'Valor', tipo: 'dinheiro', valor: l ? String(l.valor_unitario).replace('.', ',') : '' }, { nome: 'o', rot: 'Observação para o Sesc', obrig: false, larga: true, valor: (l && l.observacao) || '' }];
    const dados = v => ({ rubrica_id: Number(v.r), pessoas: v.p, quantidade: v.q, valor_unitario: v.v, observacao: v.o });
    return [h('div', { class: 'linha entre' }, h('h3', null, 'Orçamento para o Sesc' + (versoes.length > 1 ? ', versão ' + versao.numero : '')), versao.travada ? tag('Travado: já foi enviado') : ''),
      separada(li, l => h('div', { class: 'item' }, contaLinha(l, nomesDe(l)), h('span', { class: 'valor' }, brl(l.total)),
        livre ? h('div', { class: 'linha' }, h('button', { type: 'button', class: 'peq', onclick: () => janela('Mudar ' + l.rubrica, '', campos(l), 'Salvar', async v => { await mudou(sb.from('orcamento_linhas').update(dados(v)).eq('id', l.id)); await depois('Linha salva.'); }) }, 'Mudar'), acao('Apagar', async () => { await mudou(sb.from('orcamento_linhas').delete().eq('id', l.id)); await depois('Linha apagada.'); })) : '')),
      r ? h('div', { class: 'totais' }, [['Soma', r.subtotal], ['Produção (' + Number(r.producao_pct).toLocaleString('pt-BR') + '%)', r.producao], [r.imposto_pct === null ? 'Impostos' : 'Impostos (' + Number(r.imposto_pct).toLocaleString('pt-BR') + '%)', r.imposto_pct === null ? null : r.impostos]].map(([a, b]) => h('div', null, h('span', null, a), h('span', { class: 'valor' }, b === null ? (bruto.empresa_id || bruto.empresa_prevista_id ? 'falta cadastrar' : 'escolha o CNPJ previsto') : brl(b)))), h('div', { class: 't' }, h('span', null, r.imposto_pct === null ? 'Total sem impostos' : 'Total'), h('span', { class: 'valor' }, brl(r.total)))) : '',
      livre ? completarForm(li) : '',
      livre ? preverForm(li) : '',
      livre ? [h('div', { class: 'linha' }, time.length ? acao('Preencher com a equipe', async () => { await orcamentoDaEquipe(id); await depois('Orçamento atualizado com a equipe.'); }, '') : ''), h('details', null, h('summary', null, 'Incluir linha no orçamento'), form({ id: k('linha'), principal: false, botao: 'Incluir linha', campos: campos(), enviar: async v => { await q(sb.from('orcamento_linhas').insert({ versao_id: versao.id, ordem: Number(v.r), ...dados(v) })); await depois('Linha incluída.', k('linha')); } }))] : '',
      P && versao.travada && !esperando ? acao('Criar nova versão para mudar', async () => { await rpc('nova_versao_orcamento', { p_versao: versao.id }); await depois('Nova versão criada. A anterior continua guardada.'); }, 'pri') : ''];
  };

  const verDoc = (d, ajustar) => {
    const t = L.tipos.find(x => x.id === d.tipo_id), dono = d.de_quem === 'pessoa' ? { pessoa_id: d.pessoa_id } : d.de_quem === 'empresa' ? { empresa_id: bruto.empresa_id } : { contratacao_id: id };
    const env = enviados.find(e => e.tipo_id === d.tipo_id && Object.entries(dono).every(([a, b]) => b && e[a] === b)), marcar = async ate => { await rpc('marcar_documento', { p_contratacao: id, p_tipo: d.tipo_id, p_pessoa: d.pessoa_id, p_valido_ate: ate }); await depois('Documento conferido.'); };
    const validade = { nome: 'ate', rot: 'Vale até', tipo: 'data' };
    return h('div', { class: 'item' }, h('div', null, h('b', null, d.documento), h('small', null, [d.pessoa, d.valido_ate && 'vale até ' + data(d.valido_ate), d.situacao === 'ok' && d.conferido_em && 'conferido por ' + (d.conferido_por || 'outra pessoa') + ' em ' + quando(d.conferido_em), d.situacao === 'falta' && t.quando, !d.confirmada && 'a confirmar com a unidade'].filter(Boolean).join(' · '))), tag(...DOC[d.situacao]), P ? h('div', { class: 'linha' }, F ? [
      d.situacao === 'conferir' && env ? [h('a', { class: 'bot', href: /^https:\/\//i.test(env.arquivo) ? env.arquivo : null, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir'),
        h('button', { type: 'button', class: 'peq', onclick: () => janela('Conferir ' + d.documento, 'Você abriu o arquivo e está tudo certo?', t.tem_validade ? [{ ...validade, valor: env.valido_ate }] : [], 'Está certo', async v => { await rpc('conferir_documento', { p_id: env.id, p_aceitar: true, p_valido_ate: v.ate || null }); await depois('Documento conferido.'); }) }, 'Está certo'),
        h('button', { type: 'button', class: 'peq', onclick: () => janela('Recusar ' + d.documento, '', [motivo('O que está errado')], 'Recusar', async v => { await rpc('conferir_documento', { p_id: env.id, p_aceitar: false, p_motivo: v.motivo }); await depois('Documento recusado.'); }) }, 'Recusar')]
        : [d.situacao !== 'ok' || d.vence_em_breve ? (d.de_quem === 'empresa' && !bruto.empresa_id ? h('small', null, 'Primeiro confirme o CNPJ') : t.tem_validade
          ? h('button', { type: 'button', class: 'peq', onclick: () => janela(d.documento, 'Este documento vence. Até quando ele vale?', [validade], 'Está conferido', async v => { await marcar(v.ate); }) }, 'Conferido') : acao('Conferido', () => marcar(null))) : '',
          d.conferido_em ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Desmarcar ' + d.documento, 'A conferência anterior fica guardada no histórico.', [motivo()], 'Desmarcar', async v => { await rpc('desmarcar_documento', { p_contratacao: id, p_tipo: d.tipo_id, p_pessoa: d.pessoa_id, p_motivo: v.motivo }); await depois('Documento desmarcado.'); }) }, 'Desmarcar') : '']] : '',
      d.situacao === 'falta' ? d.pessoa_id ? h('button', { type: 'button', class: 'txt', onclick: () => janela(d.documento + ' não foi pedido', 'Vale só para ' + d.pessoa + ' ou para a equipe toda?', [{ nome: 'todos', rot: 'Não foi pedido para ninguém da equipe', tipo: 'marca' }], 'Tirar da lista', async v => { await ajustar(d.tipo_id, false, 'Saiu da lista.', v.todos ? null : d.pessoa_id); }) }, 'Não foi pedido') : acao('Não foi pedido', () => ajustar(d.tipo_id, false, 'Saiu da lista. Se foi engano, está em “Não pedidos”.'), 'txt') : '') : '');
  };
  const manual = (p, txt, rotulo = 'Marcar como feito') => { const f = p.situacao === 'feito', pode = P && (p.passo !== 7 || fin()); return [so(txt), p.observacao ? h('p', null, p.observacao) : '', pode && p.situacao !== 'travado' ? f ? h('button', { type: 'button', class: 'peq', onclick: () => janela('Desmarcar ' + p.nome, '', [motivo()], 'Desmarcar', async v => { await rpc('marcar_passo', { p_contratacao: id, p_passo: p.passo, p_feito: false, p_observacao: v.motivo }); await depois('Passo desmarcado.'); }) }, 'Desmarcar') : acao(rotulo, async () => { await rpc('marcar_passo', { p_contratacao: id, p_passo: p.passo, p_feito: true }); await depois('Feito.'); }, 'pri') : ''];
  };
  const soFin = p => p.situacao === 'feito' ? '' : so('Quem faz este passo é o administrativo ou o financeiro.');
  const jaRecebeu = parcelas.some(p => p.recebido_em), semPag = time.filter(e => !pagos.some(g => g.equipe_id === e.id && g.situacao !== 'cancelado')), prontos = semPag.filter(e => Number(e.total) > 0);
  // Parcelas que já podem virar pagamento: as da divisão combinada ou, sem divisão, a que paga todo mundo
  const temAberto = cacheEq.some(e => Number(e.aberto) > 0), umaPaga = conta.length && conta[0].imposto !== null && Number(conta[0].cache_acumulado) >= soma(cacheEq, 'total') - soma(cacheEq, 'fora');
  const criaveis = !temAberto ? [] : divisao ? conta.filter(x => divisao.divisao_itens.some(i => i.parcela_id === x.parcela_id && time.some(e => e.id === i.equipe_id) && !pagos.some(g => g.equipe_id === i.equipe_id && g.parcela_id === x.parcela_id && g.situacao !== 'cancelado'))) : umaPaga ? [conta[0]] : [];
  const faltaDividir = temAberto && (divisao ? cacheEq.some(e => Number(e.total) - Number(e.fora) - soma(divisao.divisao_itens.filter(i => i.equipe_id === e.equipe_id), 'valor') > 0.004) : !criaveis.length);
  const datasEscritas = !bruto.data_inicio ? 'data a confirmar' : bruto.data_fim && bruto.data_fim !== bruto.data_inicio ? 'de ' + data(bruto.data_inicio) + ' a ' + data(bruto.data_fim) : 'dia ' + data(bruto.data_inicio);
  const varsDe = (nome, funcao, valor) => ({ nome, primeiro_nome: nome.split(' ')[0], peca: c.espetaculo, local: c.local, local_cidade: c.local + (c.cidade ? ' – ' + c.cidade : ''), datas: datasEscritas, agenda: comPublico.length ? comPublico.map(linhaAgenda).join('\n') : [datasEscritas, c.apresentacoes ? plural(c.apresentacoes, 'apresentação', 'apresentações') : ''].filter(Boolean).join('\n'), montagem: preparo.length ? preparo.map(linhaAgenda).join('\n') : '[complete aqui: dia e horário, ou "não se aplica"]', apresentacoes: c.apresentacoes ? plural(c.apresentacoes, 'apresentação', 'apresentações') : '', funcao, valor: brl(valor),
    ...(emp ? { empresa: emp.nome, cnpj: docBonito(emp.cnpj), inscricao_municipal: emp.inscricao_municipal, inscricao_estadual: emp.inscricao_estadual, endereco: emp.endereco, telefone: emp.telefone, email_financeiro: emp.email_financeiro } : { empresa: '', cnpj: '', inscricao_municipal: '', inscricao_estadual: '', endereco: '', telefone: '', email_financeiro: '' }) });
  const cartaAcordo = a => carta({ chave: 'acordo', guardar: 'acordo:' + id + ':' + a.pessoa_id + ':' + a.valor + ':' + bruto.agenda_versao, titulo: 'Acordo com ' + a.pessoa, para: a.email, vars: varsDe(a.pessoa, a.funcoes, a.valor), feito: 'Já enviei', enviar: async (as, tx) => { await rpc('registrar_acordo', { p_contratacao: id, p_pessoa: a.pessoa_id, p_assunto: as, p_corpo: tx }); await depois('Anotado. Agora falta ' + a.pessoa + ' responder.'); } });
  const varsPag = g => { const e = equipe.find(x => x.id === g.equipe_id) || {}; return { ...varsDe(g.pessoas.nome, e.funcao || g.rubricas.nome, g.valor), previsao: data(diasUteis(g.nota_recebida_em || hoje(), 3)) }; }, mailDe = g => (acordos.find(x => x.pessoa_id === g.pessoa_id) || {}).email;
  const cartaChegou = g => carta({ chave: 'nota_recebida', guardar: 'chegou:' + g.id + ':' + g.nota_numero, titulo: 'Recebemos a nota de ' + g.pessoas.nome, para: mailDe(g), vars: varsPag(g) });
  const cartaNota = g => { const e = equipe.find(x => x.id === g.equipe_id) || {}, a = acordos.find(x => x.pessoa_id === g.pessoa_id) || {}; return carta({ chave: 'pedido_nota', guardar: 'nota:' + g.id, titulo: 'Pedido de nota para ' + g.pessoas.nome, para: a.email, vars: varsDe(g.pessoas.nome, e.funcao || g.rubricas.nome, g.valor), feito: g.situacao === 'a_pedir_nota' ? 'Já enviei' : null,
    explica: recebida(g) ? null : 'O dinheiro do Sesc ainda não entrou. Pelo informativo, a nota da pessoa só é pedida depois. Você pode ver e preparar o texto, mas espere para enviar.', enviar: async () => { await rpc('nota_foi_pedida', { p_pagamento: g.id }); await depois('Anotado. Agora falta a nota de ' + g.pessoas.nome + ' chegar.'); } }); };
  // O que a parcela espera, e se já aconteceu
  const passoFeito = n => (passos.find(x => x.passo === n) || {}).situacao === 'feito';
  const esperaDe = x => x.nota_a_partir_de && x.nota_a_partir_de > hoje() ? [false, 'Nota a partir de ' + data(x.nota_a_partir_de)] : x.espera === 'contrato' ? [passoFeito(7), 'Nota depois do contrato assinado'] : x.espera === 'apresentacao' ? [passoFeito(8), 'Nota depois da última apresentação'] : x.espera === 'prestacao' ? [passoFeito(9), 'Nota depois da prestação aprovada'] : [true, 'Nota ainda não emitida'];
  // Todas as parcelas de uma vez. A última se completa sozinha com o que falta.
  const parcelasForm = () => {
    const fixas = parcelas.filter(x => x.nota_emitida_em), livres = parcelas.filter(x => !x.nota_emitida_em), certo = Math.round((Number(c.valor_aprovado) - soma(fixas, 'valor')) * 100) / 100, prontas = parcelas.length && Number(c.falta_parcelar) === 0;
    if (fixas.length === parcelas.length && prontas) return ''; if (certo <= 0) return h('p', { class: 'falta' }, 'As parcelas com nota já passam do valor aprovado.');
    const onde = h('div'), desenhar = (n, antes) => {
      const ini = i => antes[i] || {}, conta = h('p', { role: 'status' }), cent = els => [...Array(n)].map((_, i) => Math.round((dinheiro(els['v' + i].value) || 0) * 100)), total = Math.round(certo * 100); let mexeu = !!ini(n - 1).valor;
      const refazer = els => { const v = cent(els); if (!mexeu) { const r = total - v.slice(0, -1).reduce((a, b) => a + b, 0); els['v' + (n - 1)].value = r > 0 ? comCentavos(r / 100) : ''; v[n - 1] = Math.max(r, 0); } const f = total - v.reduce((a, b) => a + b, 0); conta.className = f ? 'falta' : 'mut'; conta.replaceChildren(f > 0 ? 'Falta pôr ' + brl(f / 100) + '.' : f < 0 ? 'Passou ' + brl(-f / 100) + ' do valor aprovado.' : 'Fecha com o valor aprovado.', !X.edital && parcelas.length + n > 1 && n > 1 && v[n - 1] > 0 && v[n - 1] < Math.round(Number(c.valor_aprovado) * 100) * .2 ? ' Atenção: pelo guia do Sesc, a última parcela é de pelo menos 20% (' + brl(Number(c.valor_aprovado) * .2) + ') e a nota dela só sai depois da prestação aprovada.' : ''); };
      const f = form({ id: k('parcelas') + n, semMemo: true, botao: 'Salvar parcelas', principal: !parcelas.length, aoMudar: (v, els) => refazer(els), campos: [...Array(n)].flatMap((_, i) => [{ nome: 'v' + i, rot: 'Valor', tipo: 'dinheiro', valor: ini(i).valor ? comCentavos(ini(i).valor) : '' },
        { nome: 'e' + i, rot: 'A nota sai depois de', tipo: 'lista', vazio: 'Sem condição', obrig: false, opcoes: ESPERA, valor: ini(i).espera }, { nome: 'd' + i, rot: 'Nota só a partir de', tipo: 'data', quieto: true, obrig: false, valor: ini(i).nota_a_partir_de }, { nome: 'p' + i, rot: 'Previsão de receber', tipo: 'data', quieto: true, obrig: false, valor: ini(i).previsao }]),
        enviar: async v => { const novas = [...Array(n)].map((_, i) => ({ valor: v['v' + i], espera: v['e' + i], a_partir: v['d' + i], previsao: v['p' + i] })), nums = fixas.map(x => x.numero), tudo = []; for (let i = 1; tudo.length < nums.length + n; i++) tudo.push(nums.includes(i) ? { valor: fixas.find(x => x.numero === i).valor } : novas.shift());
          await rpc('salvar_parcelas', { p_contratacao: id, p_parcelas: tudo }); await depois('Parcelas salvas.'); } });
      f.addEventListener('input', ev => { if (ev.target === f.els['v' + (n - 1)]) mexeu = true; }, true);
      const vals = () => [...Array(n)].map((_, i) => ({ valor: i === n - 1 && !mexeu ? null : dinheiro(f.els['v' + i].value), espera: f.els['e' + i].value, nota_a_partir_de: f.els['d' + i].value, previsao: f.els['p' + i].value }));
      const qtd = h('select', { id: 'qtdparc' + id, onchange: () => { const m = Number(qtd.value), vs = vals(); if (m !== n) { if (m < n) vs.length = m; if (vs[m - 1]) vs[m - 1].valor = null; if (m > n && vs[n - 1]) vs[n - 1].valor = null; desenhar(m, vs); } } }, [...Array(12)].map((_, i) => h('option', { value: i + 1 }, i + 1))); qtd.value = n;
      let num = 0; const rot = [...Array(n)].map(() => { do num++; while (fixas.some(x => x.numero === num)); return num; });
      f.querySelector('.grade').replaceWith(h('div', null, rot.map((r, i) => h('fieldset', { class: 'itemorc quatro' }, h('legend', null, 'Parcela ' + r), ['v', 'e', 'd', 'p'].map(x => f.els[x + i].closest('.campo')))), conta)); refazer(f.els);
      onde.replaceChildren(h('div', { class: 'campo' }, h('label', { for: 'qtdparc' + id }, fixas.length ? 'Quantas parcelas faltam' : 'Em quantas parcelas o Sesc paga'), qtd), f);
    };
    desenhar(Math.max(livres.length, 1), livres);
    return prontas ? h('details', null, h('summary', null, 'Mudar as parcelas'), onde) : h('div', null, h('p', null, 'Valor aprovado: ', h('b', null, brl(c.valor_aprovado)), '. Ponha todas de uma vez, como está no contrato. A última se completa sozinha.'), onde);
  };
  const recebida = g => g.parcela_id ? !!(parcelas.find(x => x.id === g.parcela_id) || {}).recebido_em : jaRecebeu, semFicha = g => assoc.get(g.pessoa_id) && !['assinada', 'aprovada', 'dispensada'].includes(assoc.get(g.pessoa_id));
  const CORPO = {
    1: () => [so('Criada em ' + quando(bruto.criado_em) + '.' + (bruto.repetida_de ? ' Repetida de outra contratação.' : '')), agenda.length ? so(contaTipos(agenda) + '.') : so('Falta detalhar a agenda, dia por dia.'), irAgenda()],
    2: () => [pend.length && !(versao && versao.travada) ? h('div', { class: 'falta' }, h('b', null, 'Para completar'), h('ul', null, pend.map(x => h('li', null, x.pendencia ?? x)))) : '', verPrevisto(), verEquipe(), verOrc()],
    3: p => [c.empresa ? h('p', null, 'CNPJ desta contratação: ', h('b', null, c.empresa)) : '', !F ? soFin(p) : p.situacao === 'travado' ? so('Complete o orçamento e os nomes no passo 2. Depois o CNPJ pode ser confirmado.') : esperando || c.valor_aprovado !== null ? so('A PCAP já foi enviada com este CNPJ, então ele não muda mais.') : [!c.empresa && nomePrevisto ? h('p', null, 'Previsto: ', h('b', null, nomePrevisto), '. Confirme ou escolha outro. Se trocar, o total muda sozinho.') : '', form({ id: k('cnpj'), botao: c.empresa ? 'Trocar CNPJ' : 'Confirmar CNPJ', campos: [{ nome: 'e', rot: 'Empresa', tipo: 'lista', opcoes: L.empresas.filter(e => e.cnpj), valor: bruto.empresa_id || bruto.empresa_prevista_id, larga: true }, { nome: 'm', rot: 'Observação', obrig: false, larga: true }], enviar: async v => { await rpc('liberar_cnpj', { p_contratacao: id, p_empresa: Number(v.e), p_motivo: v.m }); await depois('CNPJ liberado.', k('cnpj')); } })]],
    4: p => [pcap.map(v => h('div', { class: 'item' }, h('div', null, h('b', null, 'Versão ' + v.numero), h('small', null, 'Enviada em ' + quando(v.enviada_em), v.resposta ? ' · ' + v.resposta : '')), h('span', { class: 'valor' }, brl(v.valor_enviado)), tag(...PCAP[v.situacao]), h('details', null, h('summary', null, 'Ver os itens'), separada(linhas.filter(l => l.versao_id === v.orcamento_id), l => h('div', { class: 'item' }, contaLinha(l), h('span', { class: 'valor' }, brl(l.total))))))), !F ? soFin(p) : p.situacao === 'travado' ? so('Primeiro libere o CNPJ no passo 3.') : esperando ? so('Esperando a resposta. Registre no passo 5.') : versao && versao.travada ? so(ult && ult.situacao === 'aprovada' ? 'Aprovada. Só crie outra versão, no passo 2, se o Sesc pedir mudança.' : 'Crie uma nova versão do orçamento no passo 2, ajuste e envie de novo.') : [temDesp ? '' : h('p', { class: 'falta' }, h('b', null, 'Atenção: '), 'este orçamento não tem despesas de produção. Se houver gastos, inclua no passo 2 antes de enviar.'), so('Ao registrar, o orçamento desta versão fica travado. Isto não manda nada ao Sesc: o envio continua sendo feito por vocês.'), form({ id: k('pcap'), botao: 'Registrar que a PCAP foi enviada', campos: [{ nome: 'm', rot: 'Motivo do envio', obrig: !!(ult && ult.situacao === 'aprovada'), larga: true }], enviar: async v => { await rpc('enviar_pcap', { p_contratacao: id, p_motivo: v.m }); await depois('Envio registrado.', k('pcap')); } })]],
    5: p => [c.valor_aprovado !== null ? h('p', null, 'Valor aprovado: ', h('b', null, brl(c.valor_aprovado))) : '', !F ? soFin(p) : !esperando ? (p.situacao === 'feito' ? '' : so('Não há PCAP esperando resposta.')) : form({ id: k('resp'), botao: 'Registrar resposta do Sesc', campos: [{ nome: 's', rot: 'O que o Sesc respondeu', tipo: 'lista', opcoes: [{ id: 'aprovada', nome: 'Aprovou' }, { id: 'validada', nome: 'A unidade validou, falta a central' }, { id: 'devolvida', nome: 'Devolveu para ajuste' }, { id: 'recusada', nome: 'Recusou' }], larga: true }, { nome: 'v', rot: 'Valor aprovado', tipo: 'dinheiro', obrig: false, ajuda: 'Só se for diferente de ' + brl(ult.valor_enviado) }, { nome: 'r', rot: 'Resposta ou observação', tipo: 'texto', obrig: false }],
      enviar: async v => { await rpc('responder_pcap', { p_contratacao: id, p_situacao: v.s, p_resposta: v.r, p_valor_aprovado: v.s === 'aprovada' ? v.v : null }); await depois('Resposta registrada.', k('resp')); } })],
    6: p => {
      const fora = ajustes.filter(a => !a.pedido), tem = new Set(docs.map(d => d.tipo_id)), outros = L.tipos.filter(t => t.ativo && !tem.has(t.id)), conf = bruto.documentos_conferidos_em;
      const ajustar = async (tipo, pedido, texto, pessoa = null, m = null) => { await rpc('ajustar_documento', { p_contratacao: id, p_tipo: tipo, p_pedido: pedido, p_pessoa: pessoa, p_motivo: m }); await depois(texto); };
      return [conf ? h('p', { class: 'nota' }, 'Lista conferida com o e-mail da unidade por ' + ((L.usuarios.find(u => u.id === bruto.documentos_conferidos_por) || {}).nome || 'outra pessoa') + ', em ' + quando(conf) + '.', P ? [' ', acao('Desfazer', async () => { await rpc('conferir_lista_documentos', { p_contratacao: id, p_conferida: false }); await depois('A lista voltou a ficar a confirmar.'); }, 'txt')] : '')
        : h('div', { class: 'falta' }, h('b', null, 'Compare esta lista com o e-mail da unidade.'), h('p', null, 'Ela traz o que o Sesc costuma pedir, mas cada unidade e cada peça pede de um jeito. Tire o que não foi pedido, inclua o que faltar e confirme.'), P ? acao('A lista está igual ao e-mail', async () => { await rpc('conferir_lista_documentos', { p_contratacao: id }); await depois('Lista confirmada.'); }) : ''),
        docs.length ? F ? so('Marque o que você já conferiu. Não precisa pôr link.') : soFin(p) : so('Nenhum documento na lista.'), docs.map(d => verDoc(d, ajustar)),
        fora.length ? h('details', null, h('summary', null, 'Não pedidos nesta contratação (' + fora.length + ')'), fora.map(a => h('div', { class: 'item' }, h('div', null, h('b', null, a.documento), h('small', null, [a.pessoa, 'tirado por ' + (a.feito_por || 'outra pessoa') + ' em ' + quando(a.feito_em), a.motivo].filter(Boolean).join(' · '))), P ? acao('Voltar a pedir', () => ajustar(a.tipo_id, true, 'O documento voltou para a lista.', a.pessoa_id)) : ''))) : '',
        P ? h('details', null, h('summary', null, 'A unidade pediu outro documento'), outros.filter(t => !fora.some(a => a.tipo_id === t.id && !a.pessoa_id)).map(t => h('div', { class: 'item' }, h('div', null, h('b', null, t.nome), h('small', null, [t.quando, t.de_quem === 'pessoa' && 'Um de cada pessoa da equipe.'].filter(Boolean).join(' '))), acao('Incluir', () => ajustar(t.id, true, t.nome + ' entrou na lista.')))),
          fin() ? h('details', null, h('summary', null, 'Não está aqui: cadastrar novo tipo'), form({ id: k('tipodoc'), principal: false, botao: 'Cadastrar e incluir', campos: [{ nome: 'n', rot: 'Nome do documento', larga: true }, { nome: 'q', rot: 'É de quem', tipo: 'lista', opcoes: [{ id: 'contratacao', nome: 'Desta contratação' }, { id: 'pessoa', nome: 'De cada pessoa da equipe' }, { id: 'empresa', nome: 'Da empresa' }] }, { nome: 'v', rot: 'Tem data de validade', tipo: 'marca' }],
            enviar: async v => { const igual = L.tipos.find(t => semAcento(t.nome) === semAcento(v.n)); if (igual) throw new Error('Já existe “' + igual.nome + '” na lista. Use o que está cadastrado.'); const [t] = await q(sb.from('tipos_documento').insert({ nome: v.n, de_quem: v.q, tem_validade: v.v, depende_da_equipe: false }).select('id')); LISTAS = null; memo.tirar(k('tipodoc')); await ajustar(t.id, true, 'Documento cadastrado e incluído.'); } })) : so('Se não estiver aqui, peça ao administrativo para cadastrar.')) : ''];
    },
    7: p => [manual(p, p.situacao === 'travado' ? 'Só depois que o Sesc aprovar.' : 'Marque quando o contrato estiver assinado pelas duas partes.'), !fin() ? soFin(p) : ''],
    8: p => [c.valor_aprovado === null ? so('Só depois que o Sesc aprovar.') : p.situacao === 'feito' && bruto.data_fim < hoje() ? so('Marcado sozinho: a última data já passou.')
      : CFG.teste || bruto.data_fim === hoje() || p.situacao === 'feito' ? manual(p, p.situacao === 'feito' ? 'Marcado à mão.' : 'Marque quando todas as atividades terminarem. Se ninguém marcar, o sistema marca sozinho depois de ' + (data(bruto.data_fim) || 'passar a última data') + '.' + (CFG.teste ? ' Na fase de testes você pode marcar antes da data.' : ''), 'Tudo aconteceu')
      : so(bruto.data_fim ? 'O sistema marca sozinho depois de ' + data(bruto.data_fim) + ', a última data.' : 'Falta a data das apresentações.'), comPublico.length ? verAgenda(comPublico) : '', irAgenda()],
    13: p => [p.situacao === 'travado' ? so('Abre depois que o Sesc aprovar o valor.') : [so('Cada pessoa recebe por e-mail o cachê, as datas e as regras de pagamento, com o informativo em anexo. O texto já vem pronto: você revisa e envia. Quando ela responder que está de acordo, marque aqui.'),
      acordos.map(a => { const st = ACO[a.situacao], tem = Number(a.valor) > 0; return h('div', { class: 'item' }, h('div', null, h('b', null, a.pessoa), h('small', null, a.funcoes, a.enviado_em ? ' · enviado em ' + quando(a.enviado_em) : '', a.confirmado_em ? ' · respondeu em ' + quando(a.confirmado_em) : ''), a.situacao === 'mudou' ? h('small', null, h('b', null, 'O cachê, os dias ou os horários mudaram depois do acordo. Envie de novo.')) : ''), h('span', { class: 'valor' }, brl(a.valor)), tag(...st),
        P ? h('div', { class: 'linha' }, a.situacao === 'falta' || a.situacao === 'mudou' ? tem ? acao('Ver o e-mail pronto', () => cartaAcordo(a), 'peq pri') : h('small', null, 'Defina o cachê no passo 2') : '',
          a.situacao === 'enviado' ? [acao('Respondeu: está de acordo', async () => { await rpc('confirmar_acordo', { p_id: a.acordo_id }); await depois('Acordo fechado com ' + a.pessoa + '.'); }, 'peq pri'), acao('Enviar de novo', () => cartaAcordo(a))] : '',
          a.acordo_id ? h('button', { type: 'button', class: 'txt', onclick: () => { const d = h('dialog', { class: 'carta' }, h('h2', null, 'O que foi combinado com ' + a.pessoa), h('p', { class: 'mut' }, 'Enviado em ' + quando(a.enviado_em)), h('b', null, a.assunto), h('p', { class: 'texto' }, a.corpo), h('button', { type: 'button', onclick: () => d.close() }, 'Fechar')); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); d.scrollTop = 0; } }, 'Ver o que foi enviado') : '') : ''); }),
      acordos.length ? '' : so('Ninguém na equipe. Inclua as pessoas no passo 2.'), fin() ? h('p', { class: 'mut' }, h('a', { href: '#/textos' }, 'Mudar o texto padrão dos e-mails')) : '']],
    9: p => [h('p', null, h('a', { class: 'bot', href: '#/prestacao/' + id }, 'Abrir a prestação de contas')), TR.verPrestacao(id, X, F, depois), p.situacao === 'feito' ? manual(p, 'Prestação aprovada.') : so(F ? 'O passo fecha quando a prestação for aprovada.' : 'O administrativo registra o andamento. O passo fecha quando a prestação for aprovada.')],
    10: p => [parcelas.map(x => h('div', { class: 'item' }, h('div', null, h('b', null, 'Parcela ' + x.numero), h('small', null, x.nota_emitida_em ? ['Nota ' + x.nota_numero + ', de ' + data(x.nota_emitida_em)] : [esperaDe(x)[1], x.previsao ? ' · previsão ' + data(x.previsao) : ''])), h('span', { class: 'valor' }, brl(x.valor)), x.nota_emitida_em ? tag('Nota emitida', 'ok') : [esperaDe(x)[0] ? tag('Já pode emitir', 'alerta') : tag('Ainda não'),
        F && esperaDe(x)[0] ? btNota(x) : ''])),
      parcelas.length && c.valor_aprovado !== null ? h('p', null, h('a', { href: '#/conta/' + id }, 'Ver quanto cada parcela paga de cachê')) : '',
      !F ? soFin(p) : c.valor_aprovado === null ? so('As parcelas entram depois que o Sesc aprovar o valor.') : parcelasForm()],
    11: p => [parcelas.map(x => h('div', { class: 'item' }, h('div', null, h('b', null, 'Parcela ' + x.numero), h('small', null, x.recebido_em ? 'Recebida em ' + data(x.recebido_em) : x.previsao ? 'Previsão ' + data(x.previsao) : 'Sem previsão')), h('span', { class: 'valor' }, brl(x.valor)), x.recebido_em ? tag('Recebida', 'ok') : !x.nota_emitida_em ? tag('Falta a nota') : F ? btRecebido(x) : tag('A receber', 'alerta'))), !parcelas.length ? so('Cadastre as parcelas no passo “Nota emitida”.') : !F ? soFin(p) : ''],
    12: p => [!jaRecebeu && P ? so('O pagamento da equipe abre depois que o dinheiro entrar. Para pagar antes, é preciso registrar uma exceção com motivo.') : '', pagos.map(g => h('div', { class: 'item' }, h('div', null, h('b', null, g.pessoas.nome), h('small', null, g.rubricas.nome, g.parcela_id ? ' · parcela ' + (parcelas.find(x => x.id === g.parcela_id) || {}).numero : '', g.nota_numero ? ' · nota ' + g.nota_numero : '', g.pago_em ? ' · pago em ' + data(g.pago_em) + (g.direto ? ', direto pelo contratante' : g.moeda ? ', ' + Number(g.valor_moeda).toLocaleString('pt-BR') + ' ' + g.moeda : '') : '', devolvidas(g), g.excecao_id ? ' · exceção autorizada' : '')), h('span', { class: 'valor' }, brl(g.valor)), tag(...PAG[g.situacao]),
      P && g.situacao !== 'pago' && g.situacao !== 'cancelado' ? h('div', { class: 'linha' }, g.situacao === 'a_pedir_nota' ? acao('Ver o pedido de nota pronto', () => cartaNota(g), 'peq pri') : g.situacao === 'nota_pedida' ? acao('Ver o pedido de novo', () => cartaNota(g)) : '',
        F && g.situacao !== 'nota_recebida' ? btChegou(g) : '', F && g.situacao === 'nota_recebida' ? [acao('E-mail “recebemos a sua nota”', () => cartaChegou(g)), h('button', { type: 'button', class: 'txt', onclick: () => TR.devolverNota(g, varsPag(g), mailDe(g), depois) }, 'Devolver a nota')] : '', F && g.situacao !== 'nota_recebida' ? h('button', { type: 'button', class: 'txt', onclick: () => pagar(g) }, 'O contratante pagou direto') : '',
        F && g.situacao === 'nota_recebida' && (recebida(g) || g.excecao_id) ? semFicha(g) ? h('a', { class: 'tag alerta', href: '#/pessoa/' + g.pessoa_id }, 'Só paga com a ficha assinada') : btPago(g) : '',
        F && !recebida(g) && !g.excecao_id ? h('button', { type: 'button', class: 'peq', onclick: () => janela('Pagar antes de o dinheiro entrar', 'Fica registrado quem autorizou e por quê.', [motivo()], 'Autorizar exceção', async v => { await rpc('autorizar_pagar_antes', { p_pagamento: g.id, p_motivo: v.motivo }); await depois('Exceção autorizada.'); }) }, 'Pagar antes') : '') : '')),
      !F ? soFin(p) : !parcelas.length ? so('Cadastre as parcelas no passo “Nota emitida”.') : criaveis.length ? [so('Libere quem já pode emitir a nota, com os valores combinados. Em cada pessoa aparece o pedido já escrito, para revisar e enviar.'), criaveis.map(x => h('button', { type: 'button', class: pagos.length ? '' : 'pri', onclick: () => liberar(x) }, 'Liberar pedido de notas da parcela ' + x.numero))] : '',
      F && parcelas.length && faltaDividir ? h('p', { class: 'falta' }, 'Falta dividir o cachê entre as parcelas. ', h('a', { href: '#/conta/' + id }, 'Dividir agora')) : '', semPag.length > prontos.length ? h('p', { class: 'falta' }, 'Sem cachê definido: ' + semPag.filter(e => !(Number(e.total) > 0)).map(e => e.pessoa).join(', ') + '. Defina no passo 2.') : '']
  };
  // Botões do financeiro: os mesmos nos passos e no quadro do financeiro
  const btNota = x => h('button', { type: 'button', class: 'peq', onclick: () => janela('Nota da parcela ' + x.numero, x.espera === 'prestacao' ? 'Confirme antes se o Sesc já aprovou a prestação de contas.' : '', [{ nome: 'n', rot: 'Número da nota' }, { nome: 'd', rot: 'Data', tipo: 'data', valor: hoje(), max: ATE(), ajuda: AJUDA_DATA }, { nome: 'l', rot: 'Endereço do arquivo', tipo: 'link', obrig: false, larga: true }], 'Salvar nota', async v => { await mudou(sb.from('parcelas').update({ nota_numero: v.n, nota_emitida_em: v.d, nota_link: v.l }).eq('id', x.id)); await depois('Nota salva.'); }) }, 'Registrar nota');
  const btRecebido = x => h('button', { type: 'button', class: 'pri', onclick: () => janela('Recebeu ' + brl(x.valor) + '?', 'Depois de confirmar, esta parcela não muda mais.', [{ nome: 'd', rot: 'Dia em que caiu', tipo: 'data', valor: hoje(), max: ATE(), ajuda: AJUDA_DATA || 'Pode ser um dia que já passou.' }], 'Confirmar recebimento', async v => { await mudou(sb.from('parcelas').update({ recebido_em: v.d }).eq('id', x.id)); await depois('Recebimento registrado.'); }) }, 'Recebido');
  const btChegou = g => h('button', { type: 'button', class: 'peq', onclick: () => janela('Nota de ' + g.pessoas.nome, '', [{ nome: 'n', rot: 'Número da nota' }, { nome: 'l', rot: 'Endereço do arquivo', tipo: 'link', obrig: false, larga: true }], 'Salvar', async v => { await mudou(sb.from('pagamentos').update({ situacao: 'nota_recebida', nota_numero: v.n, nota_link: v.l, nota_recebida_em: hoje() }).eq('id', g.id)); await depois('Nota guardada.'); }) }, 'A nota chegou');
  const devolvidas = g => { const l = X.devolvidas.filter(x => x.pagamento_id === g.id); return l.length ? ' · nota devolvida em ' + data(l[0].devolvida_em) + ': ' + l[0].motivo : ''; };
  const pagar = g => TR.pagarPessoa(g, X, gs.find(x => x.rubrica_id === g.rubrica_id), depois);
  const btPago = g => h('button', { type: 'button', class: 'pri', onclick: () => pagar(g) }, 'Pago');
  // Só entra quem tem valor nesta parcela e ainda não foi liberado
  const liberar = x => {
    const ja = e => pagos.some(g => g.equipe_id === e && g.situacao !== 'cancelado' && (!divisao || g.parcela_id === x.parcela_id)), gente = cacheEq.filter(e => !ja(e.equipe_id) && (divisao ? divisao.divisao_itens.some(i => i.equipe_id === e.equipe_id && i.parcela_id === x.parcela_id) : Number(e.aberto) > 0)).map(e => ({ id: e.equipe_id, nome: e.pessoa + ', ' + brl(divisao ? soma(divisao.divisao_itens.filter(i => i.equipe_id === e.equipe_id && i.parcela_id === x.parcela_id), 'valor') : e.aberto) }));
    const p = parcelas.find(y => y.id === x.parcela_id);
    return TR.escolher('Quem já pode emitir a nota da parcela ' + x.numero + '?', 'Nesta parcela dá para pagar ' + brl(x.cache) + ' de cachê. ' + (p && p.recebido_em ? 'O dinheiro já entrou.' : 'O dinheiro ainda não entrou: a nota só deve ser pedida depois.'), gente, 'Liberar', async ids => { const n = await rpc('criar_pagamentos', { p_contratacao: id, p_parcela: x.parcela_id, p_equipe: ids }); await depois((n === 1 ? 'Uma pessoa liberada.' : n + ' pessoas liberadas.') + ' O pedido de nota está pronto no passo “Equipe paga”.'); });
  };
  const anotar = () => janela('Anotação do financeiro', 'Fica na contratação, com o seu nome e a data. Também sai na planilha.', [{ nome: 't', rot: 'O que você quer anotar', tipo: 'texto' }, { nome: 'd', rot: 'Dia', tipo: 'data', valor: hoje(), max: hoje() }], 'Salvar anotação', async v => { await rpc('registrar_financeiro', { p_contratacao: id, p_tipo: 'anotacao', p_dia: v.d, p_texto: v.t }); await depois('Anotação salva.'); });
  const abrirMenu = () => TR.menu({ id, x: X, F, parcelas, equipe, dias: [...new Set(comPublico.filter(a => a.classe === 'apresentacao').map(a => a.dia))], liberar: criaveis.map(y => ({ numero: y.numero, abrir: () => liberar(y) })), anotar, feito: depois });
  const blocoFinanceiro = () => {
    const linha = (t, sub, v, ...bts) => h('div', { class: 'item' }, h('div', null, h('b', null, t), sub ? h('small', null, sub) : ''), v === null ? '' : h('span', { class: 'valor' }, brl(v)), h('div', { class: 'linha' }, bts)), aConferir = Number(tg.conferir);
    const agora = !P ? [] : [...TR.agoraExtras({ id, x: X, F, L, c, parcelas, feito: depois }), ...(!F ? [] : [
      ...criaveis.filter(x => (parcelas.find(p => p.id === x.parcela_id) || {}).recebido_em).map(x => linha('Liberar pedido de notas da parcela ' + x.numero, 'O dinheiro já entrou', x.cache, h('button', { type: 'button', class: 'peq pri', onclick: () => liberar(x) }, 'Liberar'))),
      ...parcelas.filter(x => !x.nota_emitida_em && esperaDe(x)[0]).map(x => linha('Emitir a nota da parcela ' + x.numero, '', x.valor, btNota(x))),
      ...parcelas.filter(x => x.nota_emitida_em && !x.recebido_em).map(x => linha('Receber a parcela ' + x.numero, x.previsao ? 'Previsão ' + data(x.previsao) : '', x.valor, btRecebido(x))),
      ...adiant.filter(x => x.situacao === 'solicitado' || x.situacao === 'aprovado').map(x => linha((x.situacao === 'solicitado' ? 'Adiantamento pedido para ' : 'Pagar adiantamento de ') + x.favorecido, x.observacao, x.valor_total, botoesAdiantamento(x, depois))),
      aConferir ? linha('Conferir gastos', 'Comparar com o comprovante', aConferir, h('a', { class: 'bot peq', href: '#/conferir' }, 'Conferir')) : '',
      ...pagos.filter(g => g.situacao === 'nota_pedida').map(g => linha('Esperando a nota de ' + g.pessoas.nome, 'Pedida em ' + data(g.nota_pedida_em), g.valor, btChegou(g))),
      ...pagos.filter(g => g.situacao === 'nota_recebida' && (recebida(g) || g.excecao_id) && !semFicha(g)).map(g => linha('Pagar ' + g.pessoas.nome, 'Nota ' + g.nota_numero, g.valor, btPago(g))),
      ...acertos.filter(x => Number(x.saldo) || x.abertos).map(x => linha((Number(x.saldo) < 0 ? 'Devolver dinheiro para ' : Number(x.saldo) > 0 ? 'Receber de volta de ' : 'Encerrar o adiantamento de ') + (x.pessoa || 'quem pagou'), 'Recebeu ' + brl(x.recebeu) + ' · gastou ' + brl(x.gastou), Math.abs(x.saldo), botaoAcerto(id, x, depois))),
      fec && ((Number(fec.ecad_previsto) && fec.ecad_pago === null) || (Number(fec.ecad_devolver) && !fec.ecad_devolvido_em)) ? linha(fec.ecad_pago === null ? 'Registrar o Ecad' : 'Devolver a diferença do Ecad', 'Previsto ' + brl(fec.ecad_previsto), fec.ecad_pago === null ? null : fec.ecad_devolver, h('button', { type: 'button', class: 'peq', onclick: () => janela('Ecad', '', CAMPOS_ECAD(fec), 'Salvar', async v => { await salvarEcad(id, v); await depois('Ecad salvo.'); }) }, 'Registrar')) : ''])].filter(Boolean);
    const conferida = movs.filter(m => m.registro === 'Conta conferida').pop();
    return h('section', { class: 'bloco', id: 'financeiro' }, h('div', { class: 'linha entre' }, h('h2', null, 'Financeiro'), P ? h('div', { class: 'linha' }, h('button', { type: 'button', class: 'peq pri', onclick: abrirMenu }, 'Registrar outra coisa'), F ? h('button', { type: 'button', class: 'peq', onclick: anotar }, 'Fazer uma anotação') : '') : ''),
      P ? agora.length ? [h('p', { class: 'mut' }, 'Para fazer agora. Cada botão registra o dia e o valor.'), agora] : F ? so('Nada para registrar agora.') : '' : '',
      F ? faltas.length ? h('details', null, h('summary', null, 'O que falta para fechar a conta (' + faltas.length + ')'), h('ul', { class: 'pend' }, faltas.map(x => h('li', null, x.texto, x.com_quem ? h('small', null, ' Com ' + x.com_quem + '.') : '')))) : conferida ? h('p', { class: 'nota' }, 'Conta conferida em ' + data(conferida.dia) + '.') : h('div', null, h('p', { class: 'nota' }, 'Pagamentos, comprovantes e devoluções estão em dia.'), h('button', { type: 'button', class: 'pri', onclick: () => janela('A conta está conferida?', 'Confirme que os pagamentos, os comprovantes e as devoluções estão certos.', [{ nome: 'd', rot: 'Dia da conferência', tipo: 'data', valor: hoje(), max: hoje() }, { nome: 't', rot: 'Observação', tipo: 'texto', obrig: false }], 'Confirmar', async v => { await rpc('registrar_financeiro', { p_contratacao: id, p_tipo: 'conferencia', p_dia: v.d, p_texto: v.t }); await depois('Conta conferida.'); }) }, 'Conferi tudo')) : conferida && !faltas.length ? h('p', { class: 'nota' }, 'Conta conferida em ' + data(conferida.dia) + '.') : '',
      movs.length ? h('details', { open: movs.length < 6 }, h('summary', null, 'Já registrado (' + movs.length + ')'), movs.map(m => h('div', { class: 'item' }, h('div', null, h('b', null, m.registro + (m.pessoa ? ': ' + m.pessoa : '')), h('small', null, [data(m.dia), m.detalhe].filter(Boolean).join(' · '))), m.valor === null ? '' : h('span', { class: 'valor' }, brl(m.valor)), F && m.anotacao_id ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Retirar esta anotação?', 'Ela sai da tela e da planilha.', [], 'Retirar', async () => { await rpc('retirar_anotacao', { p_id: m.anotacao_id }); await depois('Anotação retirada.'); }) }, 'Retirar') : ''))) : '',
      h('p', { class: 'mut abre' }, h('a', { href: '#/prestacao/' + id }, 'Ver a prestação de contas'), ' ou baixar tudo em planilha.'));
  };
  const T = { feito: ['Feito', 'ok'], travado: ['Ainda não', ''], pendente: ['Falta', 'alerta'] };
  const cartaoPasso = p => {
    const ab = aberto === p.passo, b = h('button', { type: 'button', 'aria-expanded': String(ab), onclick: () => { aberto = ab ? 0 : p.passo; ul.replaceChildren(...passos.map(cartaoPasso)); const x = ul.querySelectorAll('.passo > button')[p.ordem - 1]; x.focus({ preventScroll: true }); if (!ab && x.getBoundingClientRect().top < 0) x.scrollIntoView(); } },
      h('span', { class: 'n' }, p.situacao === 'feito' ? '✓' : p.ordem), h('span', null, h('b', null, p.nome), p.detalhe ? h('small', null, p.detalhe) : '', p.situacao !== 'feito' ? h('small', null, 'Com ' + (p.com_quem || p.area) + (p.ate_quando ? ', até ' + data(p.ate_quando) : '')) : ''), p.atrasado && !parada ? tag('Atrasado', 'ruim') : tag(...T[p.situacao]));
    return h('li', { class: 'passo ' + p.situacao + (p.passo === c.passo_atual && !parada ? ' agoraP' : '') }, b, ab ? h('div', { class: 'corpo' }, CORPO[p.passo](p), P && p.situacao !== 'feito' ? h('details', null, h('summary', null, 'Com quem está e até quando'), form({ id: k('quem' + p.passo), principal: false, botao: 'Salvar', campos: [{ nome: 'u', rot: 'Com quem', tipo: 'lista', opcoes: L.usuarios, valor: p.responsavel_id, obrig: false, vazio: p.area }, { nome: 'd', rot: p.prazo_regra ? 'Outra data' : 'Até quando', tipo: 'data', valor: p.prazo_combinado, obrig: false, ajuda: p.prazo_regra ? 'O prazo automático é ' + p.prazo_regra + '. Preencha só se combinaram outra data.' : null }], enviar: async v => { await mudou(sb.from('contratacao_passos').update({ responsavel_id: v.u, prazo: v.d }).eq('contratacao_id', id).eq('passo', p.passo)); await depois('Salvo.', k('quem' + p.passo)); } })) : '') : '');
  };
  const ul = h('ol', { class: 'passos' }); ul.append(...passos.map(cartaoPasso));
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), ret = document.createElementNS(ns, 'rect'); svg.setAttribute('aria-hidden', 'true'); ret.setAttribute('width', feitos / passos.length * 100 + '%'); ret.setAttribute('height', '100%'); ret.setAttribute('fill', '#19a04b'); svg.append(ret);
  const NOME = TR.ASSUNTO;
  return [h('section', { class: 'bloco' }, h('a', { href: '#/' }, '← Contratações'), h('div', { class: 'linha entre' }, h('h1', null, c.espetaculo), pronta ? tag('Finalizado', 'ok') : tag(...SIT[c.situacao])), h('p', null, c.local, c.cidade ? ' (' + c.cidade + ')' : '', ' · ', periodo(c), c.apresentacoes ? ' · ' + plural(c.apresentacoes, 'apresentação', 'apresentações') : ''), c.situacao === 'cancelada' ? h('p', { class: 'erro' }, 'Cancelada: ' + bruto.motivo_cancelamento) : pronta ? h('p', { class: 'nota' }, 'Trabalho finalizado: nada muda aqui. O relatório de auditoria está no fim da página.') : '',
      h('div', { class: 'barra' }, svg), h('p', { class: 'mut' }, feitos + ' de ' + passos.length + ' passos feitos'), h('div', { class: 'numeros' }, [['Enviado ao Sesc', c.valor_enviado], ['Aprovado', c.valor_aprovado], ['Recebido', c.recebido]].map(([a, b]) => h('div', null, a, h('b', null, brl(b)))))),
    parada ? '' : TR.verAvisos(X),
    blocoAgenda(),
    h('section', { class: 'bloco' }, h('div', { class: 'linha entre' }, h('h2', null, 'Despesas de produção'), P ? h('a', { class: 'bot pri', href: '#/gastos/' + id + '/novo' }, 'Novo gasto') : ''),
      h('div', { class: 'numeros' }, [['Previsto', tg.prev], ['Já gasto', tg.gasto], [tg.resta < 0 ? 'Passou' : 'Resta', Math.abs(tg.resta)]].map(([a, b]) => h('div', null, a, h('b', null, brl(b))))), h('p', { class: 'mut abre' }, h('a', { href: '#/gastos/' + id }, 'Ver os gastos por tipo'), ' · ', h('a', { href: '#/prestacao/' + id }, 'Prestação de contas'))),
    conta.length ? h('section', { class: 'bloco' }, h('h2', null, 'Cachê em cada parcela'), h('div', { class: 'numeros' }, conta.map(x => h('div', null, 'Parcela ' + x.numero, h('b', null, brl(x.cache))))), h('p', { class: 'mut abre' }, h('a', { href: '#/conta/' + id }, 'Ver a conta e dividir o cachê'))) : '',
    c.valor_aprovado !== null || adiant.length || movs.length ? blocoFinanceiro() : '',
    ul, TR.blocoFinalizar({ id, c, x: X, F: fin(), feito: depois, pagaTudo: pagos.some(g => g.situacao === 'pago') && pagos.every(g => ['pago', 'cancelado'].includes(g.situacao)) }), h('section', { class: 'bloco' }, h('details', null, h('summary', null, 'O que já foi decidido (' + decisoes.length + ')'), decisoes.length ? decisoes.map(d => h('div', { class: 'item' }, h('div', null, h('b', null, (NOME[d.assunto] || d.assunto) + ': ' + d.resultado), h('small', null, quando(d.decidido_em), ' · ', (L.usuarios.find(u => u.id === d.decidido_por) || {}).nome || 'outra pessoa', d.motivo ? ' · ' + d.motivo : '')), d.valor !== null ? h('span', { class: 'valor' }, brl(d.valor)) : '')) : so('Nada ainda.')),
      P && c.situacao !== 'encerrada' ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Cancelar esta contratação', 'Ela sai da lista em andamento e não pode ser reaberta. Nada é apagado.', [motivo()], 'Cancelar contratação', async v => { await rpc('cancelar_contratacao', { p_id: id, p_motivo: v.motivo }); await depois('Contratação cancelada.'); }) }, 'Cancelar esta contratação') : '')];
}

// ---------- conta das parcelas ----------
const ESPERA = [{ id: 'contrato', nome: 'Contrato assinado' }, { id: 'apresentacao', nome: 'Última apresentação' }, { id: 'prestacao', nome: 'Prestação aprovada' }, { id: 'data', nome: 'Uma data certa' }];
// Sugestão de divisão, em centavos: primeiro a equipe técnica inteira, depois os outros na mesma proporção
function sugerirDivisao(equipe, parcelas, fixo) {
  const cent = v => Math.round(Number(v || 0) * 100), r = new Map(), resta = new Map(equipe.map(e => [e.equipe_id, cent(e.total) - cent(e.fora) - parcelas.reduce((a, p) => a + (fixo(e.equipe_id, p.parcela_id) ?? 0), 0)]));
  let usado = 0;
  for (const p of parcelas) {
    const chave = e => e.equipe_id + ':' + p.parcela_id, livres = [];
    for (const e of equipe) { const f = fixo(e.equipe_id, p.parcela_id); if (f === null) livres.push(e); else { r.set(chave(e), f); usado += f; } }
    let tem = Math.max(cent(p.cache_acumulado) - usado, 0);
    const paga = (e, v) => { v = Math.min(v, tem, resta.get(e.equipe_id)); if (v <= 0) return; r.set(chave(e), (r.get(chave(e)) || 0) + v); resta.set(e.equipe_id, resta.get(e.equipe_id) - v); tem -= v; usado += v; };
    for (const e of livres) if (e.grupo === 'técnica') paga(e, resta.get(e.equipe_id));
    const outros = livres.filter(e => e.grupo !== 'técnica'), falta = outros.reduce((a, e) => a + resta.get(e.equipe_id), 0), parte = falta ? Math.min(1, tem / falta) : 0;
    for (const [e, v] of outros.map(e => [e, Math.floor(resta.get(e.equipe_id) * parte)])) paga(e, v);
    for (const e of outros) paga(e, 1); // centavos que sobraram do arredondamento
  }
  return r;
}
async function contaParcelas(id) {
  const { c, topoG } = await cabecaGastos(id), P = c.situacao !== 'cancelada' && !c.pronta, F = fin() && P, por = t => sb.from(t).select('*').eq('contratacao_id', id);
  const [[k], ps, eq, divs, pg, cus] = await Promise.all([q(por('v_conta_contratacao')), q(por('v_conta_parcelas').order('numero')), q(por('v_cache_equipe').order('equipe_id')), q(sb.from('divisoes_cache').select('*,divisao_itens(*)').eq('contratacao_id', id).order('numero', { ascending: false })), q(por('pagamentos').neq('situacao', 'cancelado')), q(por('v_custos_contratacao').order('rubrica_id'))]);
  const cab = [h('a', { href: '#/ficha/' + id }, '← Voltar para a contratação'), h('h1', null, 'Conta das parcelas'), topoG], so = t => h('p', { class: 'mut' }, t);
  if (!ps.length) return h('section', { class: 'bloco' }, cab, so('Primeiro cadastre as parcelas, no passo “Nota emitida” da contratação.'));
  const semImposto = ps.some(p => p.imposto === null), total = Math.round((soma(eq, 'total') - soma(eq, 'fora')) * 100) / 100, fim = ps[ps.length - 1], sobra = Math.round((Number(fim.cache_acumulado) - total) * 100) / 100, atual = divs[0], menos = v => (Number(v) ? '− ' : '') + brl(v), linha = (a, b, cl) => h('div', { class: cl || null }, h('span', null, a), h('span', { class: 'valor' }, b));
  const verParcela = p => h('details', { open: ps.length < 4 }, h('summary', null, 'Parcela ' + p.numero + ': dá para pagar ' + brl(p.cache) + ' de cachê'), h('div', { class: 'totais' }, linha(p.recebido_em ? 'Valor, recebido em ' + data(p.recebido_em) : 'Valor da parcela', brl(p.valor)), linha('Imposto desta parcela', menos(p.imposto)), linha('Taxa da Corpo', menos(p.taxa)), linha('Custos', menos(p.custos)), linha('Sobra para o cachê', brl(p.cache), 't')), Number(p.liquido) < 0 ? h('p', { class: 'falta' }, 'Esta parcela não cobre o imposto e a taxa. O que falta passa para a próxima.') : '',
    ps.length > 1 && Number(p.custos) > Number(p.custos_dela) + 0.004 ? h('p', { class: 'mut' }, 'Nesta parcela entram também ' + brl(p.custos - p.custos_dela) + ' de custos de outras parcelas, para o dinheiro não faltar.') : ps.length > 1 && Number(p.custos) < Number(p.custos_dela) - 0.004 ? h('p', { class: 'mut' }, brl(p.custos_dela - p.custos) + ' dos custos desta parcela são pagos com o dinheiro de outras.') : '');
  const custosForm = () => h('details', null, h('summary', null, 'Escolher em qual parcela cai cada custo'), so('Sem escolha, todos os custos saem da 1ª parcela. Se um custo só vai ser pago mais tarde, passe para a parcela certa: sobra mais cachê antes.'),
    form({ id: 'custos' + id, principal: false, botao: 'Salvar escolha', campos: cus.map(x => ({ nome: 'c' + x.rubrica_id, rot: x.rubrica + ', ' + brl(x.valor), tipo: 'lista', opcoes: ps.map(p => ({ id: p.parcela_id, nome: 'Parcela ' + p.numero })), valor: x.parcela_id || ps[0].parcela_id, ajuda: Number(x.adiantado) ? brl(x.adiantado) + ' já foram gastos antes dessa parcela e saem da 1ª.' : null })),
      enviar: async v => { await rpc('salvar_custos_parcelas', { p_contratacao: id, p_itens: cus.map(x => ({ rubrica: x.rubrica_id, parcela: Number(v['c' + x.rubrica_id]) })) }); memo.tirar('custos' + id); memo.tirar('divisao' + id); aviso('Custos divididos. A conta já mudou.'); rota(); } }));
  const taxaForm = () => { const f = form({ id: 'taxa' + id, principal: false, botao: 'Salvar exceção', campos: [...ps.map(p => ({ nome: 't' + p.parcela_id, rot: 'Taxa na parcela ' + p.numero, tipo: 'dinheiro', quieto: true, obrig: false, valor: Number(p.taxa) ? comCentavos(p.taxa) : '' })), motivo()],
      enviar: async v => { await rpc('dividir_taxa', { p_contratacao: id, p_itens: ps.map(p => ({ parcela: p.parcela_id, valor: v['t' + p.parcela_id] || 0 })), p_motivo: v.motivo }); aviso('Taxa dividida. A conta já mudou.'); memo.tirar('divisao' + id); rota(); } });
    return h('details', null, h('summary', null, fim.taxa_dividida ? 'A taxa da Corpo está dividida por exceção' : 'Dividir a taxa da Corpo (exceção)'), so('A regra é tirar os ' + brl(k.taxa) + ' da 1ª parcela. Só divida quando ela for pequena. O motivo fica registrado.'), f,
      fim.taxa_dividida ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Voltar para a regra', 'A taxa sai inteira da 1ª parcela.', [motivo()], 'Voltar', async v => { await rpc('dividir_taxa', { p_contratacao: id, p_itens: [], p_motivo: v.motivo }); memo.tirar('divisao' + id); rota(); }) }, 'Voltar para a regra') : ''); };
  // Pagamento já pedido ou feito não muda mais
  const cent = v => Math.round(Number(v || 0) * 100), fixo = (e, p) => { const g = pg.find(x => x.equipe_id === e && x.parcela_id === p && x.situacao !== 'a_pedir_nota'); return g ? cent(g.valor) : null; };
  const divisaoForm = () => {
    const sug = sugerirDivisao(eq, ps, fixo), comb = new Map((atual ? atual.divisao_itens : []).map(i => [i.equipe_id + ':' + i.parcela_id, cent(i.valor)])), de = atual ? comb : sug, nome = (e, p) => 'v' + e.equipe_id + '_' + p.parcela_id, st = h('div', { role: 'status', class: 'contas' }), pes = new Map(eq.map(e => [e.equipe_id, h('small')]));
    const conferir = els => { let ac = 0; const val = (e, p) => Math.round((dinheiro(els[nome(e, p)].value) || 0) * 100);
      for (const e of eq) { const f = cent(e.total) - cent(e.fora) - ps.reduce((a, p) => a + val(e, p), 0), x = pes.get(e.equipe_id); x.textContent = f > 0 ? 'Falta dividir ' + brl(f / 100) : f < 0 ? 'Passou ' + brl(-f / 100) + ' do cachê' : 'Cachê completo'; x.className = f ? 'falta' : ''; }
      st.replaceChildren(...ps.map(p => { const v = eq.reduce((a, e) => a + val(e, p), 0), antes = ac; ac += v; const livre = cent(p.cache_acumulado) - ac; return h('p', { class: livre < 0 ? 'falta' : 'mut' }, 'Parcela ' + p.numero + ': dá ' + brl((cent(p.cache_acumulado) - antes) / 100) + ', você dividiu ' + brl(v / 100) + (livre < 0 ? '. Passou ' + brl(-livre / 100) + '.' : livre ? '. Ainda há ' + brl(livre / 100) + '.' : '.')); })); };
    const f = form({ id: 'divisao' + id, botao: 'Salvar divisão', aoMudar: (v, els) => conferir(els), campos: [...eq.flatMap(e => ps.map(p => ({ nome: nome(e, p), rot: 'Parcela ' + p.numero, tipo: 'dinheiro', quieto: true, obrig: false, valor: de.get(e.equipe_id + ':' + p.parcela_id) ? comCentavos(de.get(e.equipe_id + ':' + p.parcela_id) / 100) : '' }))), { nome: 'com', rot: 'Combinado com', valor: atual ? atual.combinado_com : '', dica: 'Ex.: nome de quem dirige o grupo' }, { nome: 'em', rot: 'Dia em que combinaram', tipo: 'data', valor: hoje(), max: hoje() }],
      enviar: async v => { await rpc('salvar_divisao', { p_contratacao: id, p_com: v.com, p_em: v.em, p_itens: eq.flatMap(e => ps.map(p => ({ equipe: e.equipe_id, parcela: p.parcela_id, valor: v[nome(e, p)] || 0 }))) }); memo.tirar('divisao' + id); aviso('Divisão salva.'); rota(); } });
    for (const e of eq) for (const p of ps) { const v = fixo(e.equipe_id, p.parcela_id), el = f.els[nome(e, p)]; if (v !== null) { el.value = comCentavos(v / 100); el.disabled = true; el.title = 'Este pagamento já está em andamento'; } }
    const usar = () => { for (const e of eq) for (const p of ps) { const v = sug.get(e.equipe_id + ':' + p.parcela_id); f.els[nome(e, p)].value = v ? comCentavos(v / 100) : ''; } f.els.com.dispatchEvent(new Event('input')); };
    f.querySelector('.grade').replaceWith(h('div', null, eq.map(e => h('fieldset', { class: 'itemorc varias' }, h('legend', null, e.pessoa, h('small', null, e.funcao || e.rubrica, ' · cachê ', brl(e.total)), pes.get(e.equipe_id)), ps.map(p => f.els[nome(e, p)].closest('.campo')))), st, h('div', { class: 'grade' }, f.els.com.closest('.campo'), f.els.em.closest('.campo')))); conferir(f.els);
    return [so(atual ? 'Para mudar, ajuste os valores e salve. A divisão anterior continua guardada.' : 'O sistema sugere pagar primeiro a equipe técnica e repartir o resto na mesma proporção. Combine com quem responde pelo grupo e ajuste o que precisar.'), atual ? h('button', { type: 'button', class: 'peq', onclick: usar }, 'Usar a sugestão do sistema') : '', f];
  };
  const estourou = ps.find(p => Number(p.dividido_acumulado) > Number(p.cache_acumulado) + 0.004), umaPaga = !atual && Number(ps[0].cache_acumulado) >= total && total > 0;
  return [h('section', { class: 'bloco' }, cab, semImposto ? h('p', { class: 'falta' }, 'Falta cadastrar a porcentagem do imposto desta empresa. Sem ela, a conta não fecha.') : '',
      h('div', { class: 'numeros' }, [['Aprovado', k.valor_aprovado], ['Custos', k.custos], ['Cachês combinados', total]].map(([a, b]) => h('div', null, a, h('b', null, brl(b))))),
      h('p', { class: 'mut' }, 'Custos: ' + brl(k.gastos) + ' de despesas, ' + brl(k.outros) + ' de outros itens da PCAP, como Ecad e direitos autorais' + (Number(k.fora) ? ', e ' + brl(k.fora) + ' já pagos fora desta divisão' : '') + '. Em cada tipo de despesa conta o maior valor entre o previsto e o já gasto.'),
      semImposto ? '' : [ps.map(verParcela), h('p', { class: sobra < 0 ? 'falta' : 'mut' }, sobra < 0 ? 'No fim, faltam ' + brl(-sobra) + ' para os cachês combinados.' : sobra > 0 ? 'No fim, sobram ' + brl(sobra) + ' depois de pagar todos os cachês.' : 'No fim, a conta fecha certinho.'), P && ps.length > 1 && cus.length ? custosForm() : '', F ? taxaForm() : '']),
    semImposto || !P || !eq.length ? '' : h('section', { class: 'bloco' }, h('h2', null, 'Divisão do cachê'), atual ? h('p', null, 'Combinada com ', h('b', null, atual.combinado_com), ' em ' + data(atual.combinado_em) + '.' + (divs.length > 1 ? ' É a ' + divs.length + 'ª versão.' : '')) : '',
      estourou ? h('p', { class: 'falta' }, 'Os custos ou as parcelas mudaram, e a divisão não cabe mais na parcela ' + estourou.numero + '. Ajuste e salve de novo.') : '',
      umaPaga ? [h('p', null, h('b', null, 'A 1ª parcela paga todo mundo.'), ' Não precisa dividir: é só criar os pagamentos no passo “Equipe paga”.'), h('details', null, h('summary', null, 'Dividir mesmo assim'), divisaoForm())] : divisaoForm())];
}

// ---------- despesas de produção ----------
const GAS = { lancada: ['Falta conferir', 'alerta'], aprovada: ['Conferido', 'ok'], recusada: ['Recusado', 'ruim'], corrigida: ['Trocado por uma correção', ''] };
const FORMA = [{ id: 'cartao_corpo', nome: 'Cartão da Corpo' }, { id: 'pagamento_direto', nome: 'Pix ou boleto da Corpo' }, { id: 'adiantamento', nome: 'Dinheiro de adiantamento' }, { id: 'reembolso', nome: 'Alguém pagou do próprio bolso' }];
const COMPROVANTE = [{ id: 'cupom_fiscal', nome: 'Cupom fiscal' }, { id: 'nota_fiscal', nome: 'Nota fiscal' }, { id: 'recibo', nome: 'Recibo' }, { id: 'outro', nome: 'Não tem nota nem recibo' }];
const nomeDe = (l, id) => (l.find(x => x.id === id) || {}).nome || '';
const soma = (l, c) => Math.round(l.reduce((s, x) => s + Number(x[c] || 0) * 100, 0)) / 100;
const docBonito = d => !d ? '' : d.length === 14 ? d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? '***.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-**' : d;
async function refaz(texto) { const y = scrollY; await rota(); scrollTo(0, y); if (texto) aviso(texto); }
// Pergunta com sim ou não. Fechar a janela vale como não.
const perguntar = (titulo, texto, sim) => new Promise(res => { let r = false; janela(titulo, texto, [], sim, async () => { r = true; }).addEventListener('close', () => res(r)); });

async function cabecaGastos(id) {
  const [[c], fins] = await Promise.all([q(sb.from('v_contratacoes').select('*').eq('id', id)), q(sb.from('finalizacoes').select('id').eq('contratacao_id', id).is('reaberta_em', null))]);
  if (!c) throw new Error('Contratação não encontrada. Ela não existe ou não está com você.');
  c.pronta = !!fins.length;
  return { c, topoG: h('p', null, c.espetaculo, ' · ', c.local, ' · ', periodo(c)) };
}
async function verComprovante(d) {
  if (!d.foto_caminho) return;
  const arq = await q(sb.storage.from('comprovantes').download(d.foto_caminho)), url = URL.createObjectURL(arq), pdf = d.foto_caminho.endsWith('.pdf');
  const dlg = h('dialog', { class: 'foto' }), f = () => dlg.close();
  dlg.append(h('h2', null, d.fornecedor), h('p', null, brl(d.valor), ' · ', data(d.data_despesa)), pdf ? h('p', null, 'O comprovante é um PDF.') : h('img', { src: url, alt: 'Foto do comprovante' }),
    h('div', { class: 'linha' }, h('a', { class: 'bot', href: url, target: '_blank', rel: 'noopener' }, pdf ? 'Abrir o PDF' : 'Abrir em tamanho grande'), h('button', { type: 'button', onclick: f }, 'Fechar')));
  dlg.addEventListener('close', () => { dlg.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); });
  document.body.append(dlg); dlg.showModal();
}
// Um gasto, com os botões que valem para quem está olhando
function linhaGasto(d, { onde, P = true, L } = {}) {
  const F = fin(), porque = d.situacao === 'recusada' || d.situacao === 'corrigida' ? d.motivo_decisao : '';
  return h('div', { class: 'item' }, h('div', null, h('b', null, d.fornecedor), h('small', null, [onde && d.espetaculo + ', ' + d.local, data(d.data_despesa), d.rubrica, d.cartao ? 'Cartão da Corpo (' + d.cartao + ')' : nomeDe(FORMA, d.forma_pagamento), nomeDe(COMPROVANTE, d.tipo_documento) + (d.numero_documento ? ' ' + d.numero_documento : ''), docBonito(d.fornecedor_documento), d.pago_por && 'pago por ' + d.pago_por, 'lançado por ' + (d.quem_lancou || 'outra pessoa')].filter(Boolean).join(' · ')),
    d.itens ? h('details', { class: 'itens' }, h('summary', null, plural(d.itens.split('\n').length, 'item comprado', 'itens comprados')), h('ul', null, d.itens.split('\n').map(i => h('li', null, i)))) : '', d.observacao ? h('small', null, 'Observação: ' + d.observacao) : '', porque ? h('small', null, 'Motivo: ' + porque) : '', !d.foto_caminho && !d.link_comprovante ? h('small', null, h('b', null, 'Sem foto do comprovante')) : ''),
    h('span', { class: 'valor' }, brl(d.valor)), d.tipo_documento === 'outro' ? tag('Sem nota', 'ruim') : '', tag(...GAS[d.situacao]), h('div', { class: 'linha' },
      d.foto_caminho ? acao('Ver comprovante', () => verComprovante(d)) : '',
      F && d.situacao === 'lancada' ? [d.tipo_documento === 'outro' ? acao('Aceitar sem nota', async () => { await rpc('decidir_despesa', { p_id: d.id, p_aprovar: true, p_motivo: 'Aceito sem nota: ' + (d.observacao || '') }); await refaz('Gasto aceito sem nota.'); }, 'peq pri') : acao('Aprovar', async () => { await rpc('decidir_despesa', { p_id: d.id, p_aprovar: true }); await refaz('Gasto aprovado.'); }, 'peq pri'),
        h('button', { type: 'button', class: 'peq', onclick: () => janela('Recusar o gasto de ' + brl(d.valor), 'Quem lançou vê o motivo.', [motivo('O que está errado')], 'Recusar', async v => { await rpc('decidir_despesa', { p_id: d.id, p_aprovar: false, p_motivo: v.motivo }); await refaz('Gasto recusado.'); }) }, 'Recusar')] : '',
      F && d.situacao === 'aprovada' && L ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Corrigir gasto já conferido', 'O gasto antigo fica guardado e nasce um novo, para conferir de novo.', [{ nome: 'v', rot: 'Valor', tipo: 'dinheiro', valor: comCentavos(d.valor) }, { nome: 'd', rot: 'Data', tipo: 'data', valor: d.data_despesa, max: hoje() }, { nome: 'r', rot: 'Tipo de gasto', tipo: 'lista', opcoes: tiposDeGasto(L), valor: d.rubrica_id, larga: true }, motivo()], 'Corrigir', async v => { await rpc('corrigir_despesa', { p_id: d.id, p_motivo: v.motivo, p_valor: v.v, p_data: v.d, p_rubrica: Number(v.r) }); await refaz('Correção criada. Falta conferir de novo.'); }) }, 'Corrigir') : '',
      d.situacao === 'lancada' && P && d.contratacao_id ? [h('a', { class: 'bot peq', href: '#/gastos/' + d.contratacao_id + '/mudar/' + d.id }, 'Mudar'),
        h('button', { type: 'button', class: 'txt', onclick: () => janela('Apagar este gasto?', d.fornecedor + ', ' + brl(d.valor) + '. Ele sai da conta.', [], 'Apagar', async () => { await mudou(sb.from('despesas').delete().eq('id', d.id)); await refaz('Gasto apagado.'); }) }, 'Apagar')] : ''));
}
const tiposDeGasto = L => { const pai = new Set(L.rubricas.map(r => r.dentro_de).filter(Boolean)); return L.rubricas.filter(r => r.aceita_gasto && !pai.has(r.id)); };
const numeroG = (rot, v, cls) => h('span', { class: 'valor ' + (cls || '') }, h('small', null, rot), brl(v));
function totaisGastos(g) { const prev = soma(g, 'previsto'), gasto = soma(g, 'gasto'); return { prev, gasto, resta: Math.round((prev - gasto) * 100) / 100, pcap: soma(g, 'pcap'), conferir: soma(g, 'a_conferir'), passou: g.filter(x => Number(x.resta) < 0) }; }

async function gastos(id) {
  const L = await listas(), { c, topoG } = await cabecaGastos(id), P = c.situacao !== 'cancelada' && !c.pronta, F = fin() && P;
  const [g0, ds, adi, trab, X, equipe, agenda, acertosG] = await Promise.all([q(sb.from('v_gastos_contratacao').select('*').eq('contratacao_id', id).order('rubrica_id')), q(sb.from('v_despesas').select('*').eq('contratacao_id', id).order('data_despesa', { ascending: false }).order('id', { ascending: false })),
    q(sb.from('v_pedidos_verba').select('*').eq('contratacao_id', id).eq('tipo', 'adiantamento').order('id')), q(sb.from('orcamento_versoes').select('id,numero,observacao,criado_em').eq('contratacao_id', id).eq('tipo', 'trabalho').eq('travada', true).order('numero', { ascending: false }).limit(1)),
    rpc('ficha_extras', { p_contratacao: id }), q(sb.from('v_equipe').select('pessoa_id,pessoa,removida_em').eq('contratacao_id', id).order('id')), q(sb.from('v_agenda').select('dia').eq('contratacao_id', id).order('dia')), q(sb.from('v_acertos').select('*').eq('contratacao_id', id))]);
  const g = g0.filter(x => Number(x.previsto) || Number(x.gasto)), T = totaisGastos(g), proprias = new Set(g.map(x => x.rubrica_id)), contam = ds.filter(d => d.situacao === 'lancada' || d.situacao === 'aprovada');
  const da = x => contam.filter(d => d.rubrica_id === x.rubrica_id || (d.dentro_de === x.rubrica_id && !proprias.has(d.rubrica_id)));
  const pais = new Set(L.rubricas.map(r => r.dentro_de).filter(Boolean)), semDividir = g.find(x => pais.has(x.rubrica_id) && Number(x.previsto) > 0);
  const pdDe = x => X.perdiem.filter(p => ['aprovado', 'pago'].includes(p.situacao) && (p.rubrica_id === x.rubrica_id || (p.dentro_de === x.rubrica_id && !proprias.has(p.rubrica_id))));
  const linha = x => { const l = da(x); return h('details', { class: 'gasto' }, h('summary', null, h('b', null, x.rubrica), numeroG('Previsto', x.previsto), numeroG('Já gasto', x.gasto), numeroG('Resta', x.resta, Number(x.resta) < 0 ? 'passou' : '')), l.length || pdDe(x).length ? [l.map(d => linhaGasto(d, { P, L })), pdDe(x).map(p => h('div', { class: 'item' }, h('div', null, h('b', null, 'Per diem de ' + p.pessoa), h('small', null, p.situacao === 'pago' ? 'Pago em ' + data(p.pago_em) : 'Aprovado, falta pagar')), h('span', { class: 'valor' }, brl(p.valor))))] : h('p', { class: 'mut' }, 'Nenhum gasto aqui ainda.')); };
  const fora = ds.filter(d => d.situacao === 'recusada' || d.situacao === 'corrigida');
  const SITA = { solicitado: ['Esperando o financeiro', 'alerta'], aprovado: ['Aprovado, falta pagar', 'alerta'], pago: ['Com a pessoa', 'alerta'], prestado: ['Encerrado', 'ok'], recusado: ['Recusado', 'ruim'] };
  const verAdi = a => { const s = Number(a.saldo_a_devolver); return h('div', { class: 'item' }, h('div', null, h('b', null, a.favorecido), h('small', null, 'Recebeu ' + brl(a.valor_total) + ' · comprovou ' + brl(a.comprovado)), a.situacao === 'pago' ? h('small', null, h('b', null, s > 0 ? 'Falta comprovar ' + brl(s) : s < 0 ? 'Gastou ' + brl(-s) + ' a mais: a Corpo precisa devolver' : 'Tudo comprovado')) : '', a.observacao ? h('small', null, a.observacao) : ''), h('span', { class: 'valor' }, brl(a.valor_total)), tag(...SITA[a.situacao]),
    F ? h('div', { class: 'linha' }, botoesAdiantamento(a, refaz), a.situacao === 'solicitado' || a.situacao === 'aprovado' ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Mudar o adiantamento de ' + a.favorecido, 'O valor anterior fica guardado, com o motivo.', [{ nome: 'v', rot: 'Novo valor', tipo: 'dinheiro', valor: comCentavos(a.valor_total) }, motivo()], 'Salvar', async v => { await rpc('mudar_adiantamento', { p_id: a.id, p_valor: v.v, p_motivo: v.motivo }); await refaz('Valor mudado.'); }) }, 'Mudar o valor') : '',
      a.situacao === 'pago' ? h('a', { class: 'bot peq', href: '#/prestacao/' + id }, 'Fazer o acerto') : '') : ''); };
  const kA = 'g' + id + ':adi', chaveA = memo.ler(kA + ':chave') || crypto.randomUUID(); memo.por(kA + ':chave', chaveA);
  return [h('section', { class: 'bloco' }, h('a', { href: '#/ficha/' + id }, '← Ficha da contratação'), h('div', { class: 'linha entre' }, h('h1', null, 'Despesas de produção'), P ? h('a', { class: 'bot pri', href: '#/gastos/' + id + '/novo' }, 'Novo gasto') : ''), topoG,
    !P ? h('p', { class: 'erro' }, c.pronta ? 'Trabalho finalizado: nada muda aqui. O administrativo pode reabrir.' : 'Contratação cancelada: não entra gasto novo.') : '',
    semDividir ? h('div', { class: 'falta' }, h('b', null, 'Falta dividir ' + brl(semDividir.previsto)), ' A PCAP traz “' + semDividir.rubrica + '” num valor só. ', P ? h('a', { href: '#/gastos/' + id + '/previsto' }, 'Dividir por tipo de gasto') : '') : '',
    g.length ? h('div', { class: 'gastos' }, h('div', { class: 'cab', 'aria-hidden': 'true' }, ['Tipo de gasto', 'Previsto', 'Já gasto', 'Resta'].map(t => h('span', null, t))), g.map(linha), h('div', { class: 'tot' }, h('b', null, 'Total'), numeroG('Previsto', T.prev), numeroG('Já gasto', T.gasto), numeroG('Resta', T.resta, T.resta < 0 ? 'passou' : ''))) : h('p', { class: 'falta' }, 'A PCAP não traz gasto previsto. Se ela ainda não foi enviada, preencha a previsão de gastos no passo 2 da ficha. Se já foi, ', P ? h('a', { href: '#/gastos/' + id + '/previsto' }, 'faça uma previsão só para o controle da Corpo') : 'não há o que mostrar', '.'),
    T.passou.length ? h('p', { class: 'falta' }, 'Passou do previsto em ' + T.passou.map(x => x.rubrica + ' (' + brl(-x.resta) + ')').join(', ') + '. O que passa daqui diminui o dinheiro do cachê.') : '',
    T.conferir ? h('p', { class: 'mut' }, 'Do que já foi gasto, ' + brl(T.conferir) + ' ainda espera a conferência do financeiro.') : '',
    h('p', { class: 'mut' }, trab[0] ? ['Previsão ajustada em ' + quando(trab[0].criado_em) + (trab[0].observacao ? ': ' + trab[0].observacao : '') + '. ', 'A PCAP previa ' + brl(soma(g0, 'pcap')) + '. '] : g.length ? 'O previsto veio da PCAP. ' : '', P && g.length ? h('a', { href: '#/gastos/' + id + '/previsto' }, 'Ajustar a previsão') : '')),
  h('section', { class: 'bloco' }, h('h2', null, 'Dinheiro adiantado para compras'), h('p', null, 'Use quando alguém da produção precisa comprar e não vai usar o cartão da Corpo. Exemplo: a Corpo faz um Pix de R$ 300,00 para a pessoa comprar tecido.'),
    h('ol', { class: 'mut' }, h('li', null, 'Você pede aqui. O financeiro aprova e paga.'), h('li', null, 'A pessoa compra. Cada nota entra em “Novo gasto”, como “Dinheiro de adiantamento”.'), h('li', null, 'O sistema mostra quanto falta comprovar. O que sobrar volta para a Corpo.')),
    h('p', { class: 'mut' }, 'Não é adiantamento de cachê. O adiantamento sozinho não conta como gasto: só as notas contam.'), adi.map(verAdi),
    P ? h('details', null, h('summary', null, 'Pedir dinheiro adiantado'), form({ id: kA, principal: false, botao: 'Pedir', campos: [{ nome: 'p', rot: 'Quem vai receber', tipo: 'pessoa' }, { nome: 'v', rot: 'Valor', tipo: 'dinheiro' }, { nome: 'o', rot: 'O que vai comprar', larga: true, dica: 'Ex.: tecido e linha para o figurino' }], enviar: async v => { if (!(v.v > 0)) throw new Error('O valor precisa ser maior que zero.'); await q(sb.from('pedidos_verba').insert({ chave_envio: chaveA, projeto_id: c.projeto_id, contratacao_id: id, tipo: 'adiantamento', favorecido_id: Number(v.p), valor: v.v, observacao: v.o })); memo.tirar(kA); memo.tirar(kA + ':chave'); await refaz('Pedido enviado ao financeiro.'); } })) : ''),
  TR.blocoPerdiem({ id, c, L, P, F, pd: X.perdiem, equipe, agenda, gastos: g0, feito: refaz }),
  TR.blocoReembolso({ id, c, P, envios: X.envios, combinado: X.combinado, equipe, acertos: acertosG, bolso: soma(contam.filter(d => d.forma_pagamento === 'reembolso'), 'valor'), feito: refaz }),
  fora.length ? h('section', { class: 'bloco' }, h('details', null, h('summary', null, 'Recusados e corrigidos (' + fora.length + ')'), fora.map(d => linhaGasto(d, { P, L })))) : ''];
}

// ---------- foto da nota ----------
async function prepararFoto(arq) {
  if (arq.size > 40e6) throw new Error('O arquivo é grande demais. Tire a foto de novo.');
  const bytes = await arq.arrayBuffer(), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (arq.type === 'application/pdf') { if (arq.size > 10e6) throw new Error('O PDF passa de 10 MB. Tire uma foto da nota.'); return { hash, ext: 'pdf', blob: arq }; }
  let bmp; try { bmp = await createImageBitmap(arq); } catch { throw new Error('Não consegui abrir esta imagem. Tire a foto de novo ou mande em PDF.'); }
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)), cv = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85)); if (!blob) throw new Error('Não consegui abrir esta imagem. Tire a foto de novo.');
  return { hash, ext: 'jpg', blob };
}
async function textoDaFoto(foto) {
  const { data: { session } } = await sb.auth.getSession(), b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(foto.blob); });
  const r = await fetch(CFG.leitura, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ entrada: session.access_token, tipo: foto.blob.type, arquivo: b64 }), signal: AbortSignal.timeout(45000) });
  const j = await r.json(); if (!j.ok) throw new Error(j.erro || 'leitura'); return j.texto;
}

// Consulta gratuita de CNPJ (dados da Receita, com até 45 dias). Sai só o CNPJ da loja, nunca CPF. Se falhar, a tela segue sem ela.
const cnpjsVistos = new Map();
const cnpjCerto = t => { if (!/^[0-9A-Z]{12}\d{2}$/.test(t) || /^(.)\1+$/.test(t)) return false; const dv = n => { let s = 0, p = 2; for (let i = n - 1; i >= 0; i--) { s += (t.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; } return s % 11 < 2 ? 0 : 11 - s % 11; }; return dv(12) === Number(t[12]) && dv(13) === Number(t[13]); };
async function consultarCnpj(t) {
  if (!CFG.consulta || !cnpjCerto(t)) return null; if (cnpjsVistos.has(t)) return cnpjsVistos.get(t);
  const parar = new AbortController(), tempo = setTimeout(() => parar.abort(), 8000);
  try {
    const x = await fetch(CFG.consulta + t, { signal: parar.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!x.ok) return null;
    const j = await x.json(), nome = String((j.company || {}).legalName || '').replace(/\s*\d{11}$/, '').replace(/^\d{2}\.?\d{3}\.?\d{3}\s+/, '').trim().slice(0, 120); if (!nome || !j.status || !j.status.code) return null;
    const r = { nome, codigo: j.status.code, situacao: String(j.status.label || j.status.code), desde: /^\d{4}-\d{2}-\d{2}/.test(j.statusDate || '') ? j.statusDate.slice(0, 10) : '' }; cnpjsVistos.set(t, r); return r;
  } catch { return null; } finally { clearTimeout(tempo); }
}
async function gastoForm(id, qual, envio) {
  const L = await listas(), { c, topoG } = await cabecaGastos(id);
  const [d] = qual ? await q(sb.from('v_despesas').select('*').eq('id', qual).eq('contratacao_id', id)) : [];
  if (c.situacao === 'cancelada') throw new Error('Esta contratação foi cancelada. Não entra gasto novo.');
  if (c.pronta) throw new Error('Este trabalho já foi finalizado. Para lançar um gasto, o administrativo precisa reabrir.');
  const [[env], [k0], [ed]] = await Promise.all([envio ? q(sb.from('envios_gasto').select('id,chave,pessoa_id,valor,dia,para_que,sem_nota,tipo,situacao').eq('id', envio).eq('contratacao_id', id)) : [], qual ? q(sb.from('contas_fornecedor').select('*').eq('despesa_id', qual)) : [], q(sb.from('editais_contratacao').select('*').eq('contratacao_id', id))]);
  if (envio && (!env || env.situacao !== 'recebido')) throw new Error('Este gasto já foi respondido.');
  const quemEnviou = env ? (await q(sb.from('pessoas').select('nome').eq('id', env.pessoa_id)))[0].nome : '';
  if (qual && (!d || d.situacao !== 'lancada')) throw new Error('Este gasto já foi conferido e não pode ser mudado aqui.');
  const cartoes = (await q(sb.from('cartoes_corpo').select('*').order('id'))).filter(k => k.ativo || (d && d.cartao_id === k.id));
  const adi = (await q(sb.from('v_pedidos_verba').select('id,favorecido,saldo_a_devolver,situacao').eq('contratacao_id', id).eq('tipo', 'adiantamento'))).filter(a => a.situacao === 'aprovado' || a.situacao === 'pago' || (d && a.id === d.pedido_id));
  const F = 'g' + id + ':gasto' + (qual || (env ? 'e' + env.id : '')), chave = env ? env.chave : memo.ler(F + ':chave') || crypto.randomUUID(); memo.por(F + ':chave', chave);
  let foto = memo.ler(F + ':foto') || (d && d.foto_caminho ? { caminho: d.foto_caminho, hash: d.foto_hash } : null), ocupado = false, vezF = 0;
  const estado = h('p', { role: 'status', class: 'mut' }), entradaFoto = h('input', { type: 'file', accept: 'image/*,application/pdf', id: 'foto', class: 'some' }), botaoFoto = h('label', { for: 'foto', class: 'bot pri' });
  const dizer = (t, cls = 'mut') => { estado.className = cls; estado.textContent = t; };
  const pintar = () => { botaoFoto.textContent = foto ? 'Trocar a foto' : 'Tirar foto ou escolher arquivo'; };
  pintar(); if (foto) dizer('A foto do comprovante já está guardada.', 'nota'); else dizer(CFG.leitura ? 'Comece pela foto: o sistema tenta preencher o resto para você conferir.' : 'Comece pela foto da nota, do cupom ou do recibo.');
  const por = (nome, v) => { const el = f.els[nome]; if (!v || el.value) return false; el.value = v; el.dispatchEvent(new Event('input')); return true; };
  const receberFoto = async arq => {
    const eu = ++vezF; ocupado = true; dizer('Guardando a foto…');
    try {
      const p = await prepararFoto(arq), caminho = id + '/' + crypto.randomUUID() + '.' + p.ext;
      await q(sb.storage.from('comprovantes').upload(caminho, p.blob, { contentType: p.blob.type, upsert: false }));
      if (eu !== vezF) return; foto = { caminho, hash: p.hash }; memo.por(F + ':foto', foto); pintar(); ocupado = false; dizer('Foto guardada. Agora preencha e confira.', 'nota');
      if (!CFG.leitura) return;
      dizer('Foto guardada. Lendo a nota… você já pode ir preenchendo.', 'nota');
      try {
        const r = lerNota(await textoDaFoto(p), L.empresas.map(e => e.cnpj || ''), hoje()); if (eu !== vezF) return;
        if (r.documento) { const [x] = await q(sb.from('fornecedores').select('nome').eq('documento', r.documento)); if (x) r.fornecedor = x.nome; }
        // Loja já conhecida repete o tipo de gasto da última vez; os 4 últimos números dizem se foi o cartão da Corpo
        if (r.documento) { const [x] = await q(sb.from('v_despesas').select('rubrica_id').eq('fornecedor_documento', r.documento).in('situacao', ['lancada', 'aprovada']).order('id', { ascending: false }).limit(1)); if (x) r.rubrica = x.rubrica_id; }
        if (!r.rubrica && r.sugere) r.rubrica = (tiposDeGasto(L).find(t => t.nome === r.sugere) || {}).id; delete r.sugere; if (!r.rubrica) delete r.rubrica;
        const k = cartoes.find(c => c.ativo && (r.finais || []).includes(c.final)); delete r.finais; if (eu !== vezF) return;
        const pos = [['rub', r.rubrica && tiposDeGasto(L).some(t => t.id === r.rubrica) && r.rubrica], ['forma', k && 'cartao_corpo'], ['cartao', k && (!f.els.forma.value || f.els.forma.value === 'cartao_corpo') && k.id], ['valor', r.valor && comCentavos(r.valor)], ['data', r.data], ['forn', r.fornecedor], ['doc', docBonito(r.documento)], ['tipo', r.tipo], ['num', r.numero], ['serie', r.serie], ['itens', r.itens && r.itens.join('\n')]].filter(([n, v]) => por(n, v)).length;
        const difere = [r.valor && dinheiro(f.els.valor.value) !== r.valor && 'valor ' + brl(r.valor), r.data && f.els.data.value !== r.data && 'data ' + data(r.data)].filter(Boolean);
        if (!Object.keys(r).length) dizer('Não consegui ler esta foto. Preencha à mão.', 'falta');
        else if (difere.length) dizer('Li a nota, e ela parece ter outra coisa: ' + difere.join(' e ') + '. Confira antes de salvar.', 'falta');
        else dizer('Li a nota' + (pos ? ' e preenchi o que consegui' : ' e ela combina com o que você preencheu') + '. ' + (r.itens ? plural(r.itens.length, 'item lido', 'itens lidos') + '. ' : '') + (k && f.els.forma.value === 'cartao_corpo' ? 'Foi no cartão da Corpo (' + k.apelido + '). ' : '') + 'Confira tudo antes de salvar.', 'nota');
      } catch (e) { if (eu === vezF) dizer('A foto está guardada, mas não consegui ler. Preencha à mão.', 'falta'); }
    } catch (e) { if (eu === vezF) { ocupado = false; dizer(e.message, 'erro'); } }
  };
  entradaFoto.addEventListener('change', () => { const arq = entradaFoto.files[0]; entradaFoto.value = ''; if (arq) receberFoto(arq); });
  const avisoSem = h('p', { class: 'falta oculto' }, h('b', null, 'Este gasto vai ficar marcado como “sem nota”.'), ' Escreva na observação o que foi comprado e por que não há nota. O administrativo decide se aceita. Não coloque aqui o comprovante de outra compra.');
  const mostra = els => { const a = els.forma.value === 'adiantamento'; els.cartao.closest('.campo').classList.toggle('oculto', els.forma.value !== 'cartao_corpo' || cartoes.length < 2); els.pedido.closest('.campo').classList.toggle('oculto', !a); for (const k of ['venc', 'conta']) els[k].closest('.campo').classList.toggle('oculto', els.forma.value !== 'pagamento_direto'); els.por.closest('.campo').classList.toggle('oculto', els.forma.value !== 'reembolso'); avisoSem.classList.toggle('oculto', els.tipo.value !== 'outro'); if (a && adi.length === 1 && !els.pedido.value) els.pedido.value = adi[0].id; };
  const f = form({ id: F, botao: qual ? 'Salvar mudança' : 'Salvar gasto', campos: [
    { nome: 'valor', rot: 'Valor', tipo: 'dinheiro', valor: d ? comCentavos(d.valor) : env ? comCentavos(env.valor) : '' }, { nome: 'data', rot: 'Data da compra', tipo: 'data', valor: d ? d.data_despesa : env && env.dia, max: hoje() },
    { nome: 'rub', rot: 'Tipo de gasto', tipo: 'lista', opcoes: tiposDeGasto(L), valor: d && d.rubrica_id }, { nome: 'forma', rot: 'Como foi pago', tipo: 'lista', opcoes: FORMA.filter(x => x.id !== 'adiantamento' || adi.length), valor: d ? d.forma_pagamento : env ? 'reembolso' : '' },
    { nome: 'venc', rot: 'Vencimento da conta', tipo: 'data', quieto: true, obrig: false, valor: k0 && k0.vencimento, ajuda: 'Se ainda vai ser paga. O financeiro vê e registra o pagamento.' }, { nome: 'conta', rot: 'De qual conta sai', quieto: true, obrig: false, valor: k0 ? k0.conta : ed && ed.conta },
    { nome: 'pedido', rot: 'De qual adiantamento', tipo: 'lista', obrig: false, larga: true, opcoes: adi.map(a => ({ id: a.id, nome: a.favorecido + ', falta comprovar ' + brl(a.saldo_a_devolver) })), valor: d && d.pedido_id },
    { nome: 'por', rot: 'Quem pagou do próprio bolso', tipo: 'pessoa', obrig: false, valor: d ? d.pago_por_id : env && env.pessoa_id, texto: d ? d.pago_por : quemEnviou },
    { nome: 'cartao', rot: 'Qual cartão da Corpo', tipo: 'lista', obrig: false, larga: true, opcoes: cartoes.map(k => ({ id: k.id, nome: k.apelido + ', final ' + k.final })), valor: d && d.cartao_id },
    { nome: 'forn', rot: 'Loja ou fornecedor', valor: d && d.fornecedor, larga: true }, { nome: 'doc', rot: 'CNPJ ou CPF da loja', obrig: false, valor: d && d.fornecedor_documento },
    { nome: 'tipo', rot: 'Comprovante', tipo: 'lista', opcoes: COMPROVANTE, valor: d ? d.tipo_documento : env && env.sem_nota ? 'outro' : '' }, { nome: 'num', rot: 'Número da nota', obrig: false, valor: d && d.numero_documento }, { nome: 'serie', rot: 'Série', obrig: false, valor: d && d.serie_documento },
    { nome: 'itens', rot: 'Itens da compra', tipo: 'texto', limite: 6000, obrig: false, valor: d && d.itens, ajuda: 'Um por linha. A foto preenche sozinha quando dá para ler.' },
    { nome: 'obs', rot: 'Observação', tipo: 'texto', obrig: false, valor: d ? d.observacao : env ? env.para_que + (env.sem_nota ? '. Sem nota: ' + env.sem_nota : '') : '', ajuda: 'Obrigatória se faltar a foto ou se não houver nota.' }],
    aoMudar: (v, els) => mostra(els),
    enviar: async v => {
      if (ocupado) throw new Error('A foto ainda está sendo guardada. Espere um instante.');
      if (v.forma === 'adiantamento' && !v.pedido) throw new Error('Escolha de qual adiantamento saiu o dinheiro.');
      if (v.forma === 'reembolso' && !v.por) throw new Error('Escolha na lista quem pagou do próprio bolso.');
      if (v.forma === 'cartao_corpo' && !v.cartao && cartoes.filter(k => k.ativo).length > 1) throw new Error('Escolha qual cartão da Corpo foi usado.');
      const a = { p_cartao: v.forma === 'cartao_corpo' && v.cartao ? Number(v.cartao) : null, p_contratacao: id, p_rubrica: Number(v.rub), p_data: v.data, p_valor: v.valor, p_forma: v.forma, p_tipo: v.tipo, p_fornecedor: v.forn, p_documento: v.doc, p_numero: v.num, p_serie: v.serie, p_pedido: v.forma === 'adiantamento' ? Number(v.pedido) : null, p_observacao: v.obs, p_itens: v.itens, p_foto: foto && foto.caminho, p_hash: foto && foto.hash, p_chave: chave, p_id: qual || null, p_confirmado: [], p_pago_por: v.forma === 'reembolso' ? Number(v.por) : null };
      let r = await rpc('salvar_despesa', a);
      while (r.confirmar) { if (!await perguntar('Confira antes', r.texto, 'Sim, é outro')) throw new Error('Nada foi salvo. ' + (r.confirmar === 'fornecedor' ? 'Escolha a loja que já existe.' : 'Este gasto já estava lançado.')); a.p_confirmado.push(r.confirmar); r = await rpc('salvar_despesa', a); }
      if (v.forma === 'pagamento_direto' && r.id && (v.venc || (k0 && k0.vencimento))) await rpc('salvar_conta_fornecedor', { p_despesa: r.id, p_vencimento: v.venc, p_conta: v.conta });
      memo.tirar(F); memo.tirar(F + ':foto'); memo.tirar(F + ':chave'); aviso(qual ? 'Mudança salva.' : 'Gasto salvo. O financeiro vai conferir.'); location.hash = '#/gastos/' + id;
    }, extra: [h('a', { class: 'bot', href: '#/gastos/' + id }, 'Voltar'), acao('Limpar tudo', async () => { memo.tirar(F); memo.tirar(F + ':foto'); memo.tirar(F + ':chave'); await rota(); }, 'txt')] });
  f.els.obs.closest('.campo').before(avisoSem); avisoSem.classList.add('larga'); mostra(f.els); f.els.valor.setAttribute('enterkeyhint', 'next'); f.els.doc.inputMode = 'numeric';
  // Lojas já cadastradas aparecem enquanto digita; o CNPJ já conhecido traz o nome
  const achados = h('div', { class: 'achados' }); let n = 0, tempo; f.els.forn.after(achados);
  f.els.forn.addEventListener('input', ev => { clearTimeout(tempo); const eu = ++n, t = semAcento(f.els.forn.value); if (t.length < 3 || !ev.isTrusted) return achados.replaceChildren(); tempo = setTimeout(async () => { try { const r = await q(sb.from('fornecedores').select('nome,documento').eq('ativo', true).ilike('nome_busca', '%' + t + '%').order('nome').limit(6)); if (eu !== n) return;
    achados.replaceChildren(...r.map(x => h('button', { type: 'button', onclick: () => { f.els.forn.value = x.nome; f.els.doc.value = x.documento || ''; achados.replaceChildren(); f.els.doc.dispatchEvent(new Event('change')); } }, x.nome, x.documento ? ' · ' + docBonito(x.documento) : ''))); } catch { } }, 250); });
  const aviso2 = h('small', { role: 'status', class: 'oculto' }); f.els.doc.after(aviso2); let vezD = 0;
  const verLoja = async () => {
    const t = f.els.doc.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase(), eu = ++vezD; aviso2.className = 'oculto'; if (t.length !== 14 && t.length !== 11) return;
    const preencher = nome => { f.els.forn.value = nome; achados.replaceChildren(); f.els.forn.dispatchEvent(new Event('change')); }; let achou = false;
    try { const [x] = await q(sb.from('fornecedores').select('nome').eq('documento', t)); if (eu !== vezD) return; if (x) { achou = true; preencher(x.nome); } } catch { }
    const r = await consultarCnpj(t); if (!r || eu !== vezD) return;
    if (!achou && !f.els.forn.value.trim()) preencher(r.nome);
    const ruim = r.codigo !== 'ACTIVE'; aviso2.className = ruim ? 'falta' : 'mut';
    aviso2.textContent = ruim ? 'Atenção: na Receita, ' + r.nome + ' está como “' + r.situacao + '”' + (r.desde ? ' desde ' + data(r.desde) : '') + '. Confira o CNPJ na nota. Você pode salvar mesmo assim.' : 'Na Receita: ' + r.nome + ', ' + r.situacao.toLowerCase() + '.';
  };
  f.els.doc.addEventListener('input', verLoja); f.els.doc.addEventListener('change', verLoja); if (f.els.doc.value) verLoja();
  if (env && env.tipo && !foto) (async () => { try { const a = await rpc('arquivo_do_envio', { p_id: env.id }); if (a) await receberFoto(new Blob([Uint8Array.from(atob(a.conteudo), x => x.charCodeAt(0))], { type: a.tipo })); } catch (e) { dizer(e.message, 'erro'); } })();
  return h('section', { class: 'bloco' }, h('a', { href: '#/gastos/' + id }, '← Despesas de produção'), h('h1', null, qual ? 'Mudar gasto' : env ? 'Gasto de ' + quemEnviou : 'Novo gasto'), topoG, env ? h('p', { class: 'nota' }, quemEnviou + ' mandou pelo celular: ', h('b', null, env.para_que), '. Compare com a nota e complete. A Corpo devolve o dinheiro depois.') : '', TR.avisoEdital(ed) ? h('p', { class: 'nota' }, TR.avisoEdital(ed)) : '', h('div', { class: 'linha fotoB' }, entradaFoto, botaoFoto, foto && d && d.foto_caminho === foto.caminho ? acao('Ver comprovante', () => verComprovante(d), '') : ''), estado, f);
}

async function previstoForm(id) {
  const L = await listas(), { c, topoG } = await cabecaGastos(id); if (c.pronta) throw new Error('Este trabalho já foi finalizado.'); if (c.situacao === 'cancelada') throw new Error('Esta contratação foi cancelada.');
  const [g, [t]] = await Promise.all([q(sb.from('v_gastos_contratacao').select('*').eq('contratacao_id', id)), q(sb.from('orcamento_versoes').select('id').eq('contratacao_id', id).eq('tipo', 'trabalho').eq('travada', true).order('numero', { ascending: false }).limit(1))]);
  const pcap = soma(g, 'pcap'), tipos = tiposDeGasto(L), pais = new Set(L.rubricas.map(r => r.dentro_de).filter(Boolean)), junto = g.find(x => pais.has(x.rubrica_id) && Number(x.previsto) > 0);
  const val = id => { const x = g.find(y => y.rubrica_id === id); return x && Number(x.previsto) ? comCentavos(x.previsto) : ''; }, conta = h('p', { role: 'status' });
  const F = 'g' + id + ':previsto' + (t ? t.id : '');
  const contar = els => { const s = Math.round(tipos.reduce((a, r) => a + (dinheiro(els['r' + r.id].value) || 0) * 100, 0)) / 100, dif = Math.round((pcap - s) * 100) / 100; conta.className = dif ? 'falta' : 'nota'; conta.replaceChildren('Na PCAP: ', h('b', null, brl(pcap)), '. Sua soma: ', h('b', null, brl(s)), dif > 0 ? '. Faltam ' + brl(dif) + '.' : dif < 0 ? '. Passou ' + brl(-dif) + '.' : '. Fechou certinho.'); els.motivo.closest('.campo').classList.toggle('oculto', !dif); };
  const f = form({ id: F, botao: 'Salvar previsão', campos: [...tipos.map(r => ({ nome: 'r' + r.id, rot: r.nome, tipo: 'dinheiro', obrig: false, valor: val(r.id) })), { nome: 'motivo', rot: 'Por que o plano mudou', tipo: 'texto', obrig: false, ajuda: 'Só precisa quando a soma é diferente da PCAP.' }], aoMudar: (v, els) => contar(els),
    enviar: async v => { await rpc('salvar_previsto', { p_contratacao: id, p_linhas: tipos.map(r => ({ rubrica: r.id, valor: v['r' + r.id] || 0 })), p_base: t ? t.id : null, p_motivo: v.motivo }); memo.tirar(F); aviso('Previsão salva. A PCAP não mudou.'); location.hash = '#/gastos/' + id; }, extra: h('a', { class: 'bot', href: '#/gastos/' + id }, 'Voltar') });
  for (const x of f.querySelectorAll('.campo:not(.larga) label')) x.textContent = x.textContent.replace(' (se tiver)', '');
  contar(f.els);
  return h('section', { class: 'bloco' }, h('a', { href: '#/gastos/' + id }, '← Despesas de produção'), h('h1', null, 'Previsão dos gastos'), topoG, junto ? h('p', null, 'A PCAP traz ', h('b', null, brl(junto.previsto) + ' em “' + junto.rubrica + '”'), ', num valor só. Divida entre os tipos abaixo. Se quiser, deixe uma parte em “Imprevistos”.') : h('p', { class: 'mut' }, 'Mude o que for preciso. A PCAP continua guardada como foi enviada.'), conta, f);
}

// Botões do financeiro usados em mais de uma tela. "feito" redesenha a tela onde a pessoa está.
const botoesAdiantamento = (a, feito) => [a.situacao === 'solicitado' ? [acao('Aprovar', async () => { await rpc('decidir_pedido', { p_id: a.id, p_aprovar: true }); await feito('Adiantamento aprovado.'); }, 'peq pri'), h('button', { type: 'button', class: 'peq', onclick: () => janela('Recusar adiantamento', '', [motivo()], 'Recusar', async v => { await rpc('decidir_pedido', { p_id: a.id, p_aprovar: false, p_motivo: v.motivo }); await feito('Adiantamento recusado.'); }) }, 'Recusar')] : '',
      a.situacao === 'aprovado' ? h('button', { type: 'button', class: 'peq pri', onclick: () => janela('Pagou ' + brl(a.valor_total) + ' para ' + a.favorecido + '?', '', [{ nome: 'd', rot: 'Dia do pagamento', tipo: 'data', valor: hoje(), max: hoje() }], 'Confirmar pagamento', async v => { await rpc('avancar_pedido', { p_id: a.id, p_situacao: 'pago', p_data: v.d }); await feito('Pagamento registrado.'); }) }, 'Já paguei') : ''];
const botaoAcerto = (id, a, feito) => { const s = Number(a.saldo); return !a.pessoa_id ? h('small', null, 'Falta dizer quem pagou, no gasto') : a.a_conferir ? h('small', null, h('a', { href: '#/conferir' }, 'Confira antes ' + plural(a.a_conferir, 'gasto', 'gastos') + ' desta pessoa')) : h('button', { type: 'button', class: 'peq pri', onclick: () => janela(s < 0 ? 'A Corpo já devolveu ' + brl(-s) + ' para ' + a.pessoa + '?' : s > 0 ? a.pessoa + ' já devolveu ' + brl(s) + '?' : 'Encerrar o adiantamento de ' + a.pessoa + '?', 'Faça o Pix primeiro. Aqui você só registra. Depois, os adiantamentos desta pessoa ficam encerrados.', [{ nome: 'd', rot: 'Dia do acerto', tipo: 'data', valor: hoje(), max: hoje() }], 'Confirmar acerto', async v => { await rpc('registrar_acerto', { p_contratacao: id, p_pessoa: a.pessoa_id, p_data: v.d, p_saldo: s }); await feito('Acerto registrado.'); }) }, s ? 'Registrar o acerto' : 'Encerrar'); };
const CAMPOS_ECAD = f => [{ nome: 'p', rot: 'Quanto foi pago', tipo: 'dinheiro', valor: f.ecad_pago === null ? '' : comCentavos(f.ecad_pago), ajuda: 'Se não houve cobrança, escreva 0.' }, { nome: 'd', rot: 'Dia do pagamento', tipo: 'data', quieto: true, obrig: false, valor: f.ecad_pago_em, max: hoje() }, { nome: 'v', rot: 'Dia em que a diferença foi devolvida', tipo: 'data', obrig: false, valor: f.ecad_devolvido_em, max: hoje() }];
const salvarEcad = (id, v) => rpc('salvar_ecad', { p_contratacao: id, p_pago: v.p, p_pago_em: v.d, p_devolvido_em: v.v });

// ---------- prestação de contas ----------
// O sistema mostra o gasto como aconteceu. Não troca nem anexa comprovante de outra compra.
// Os três blocos do modelo da Corpo, da data mais antiga para a mais nova
const BLOCOS = [['alimentacao', 'ALIMENTAÇÃO'], ['despesas_producao', 'DESPESAS DE PRODUÇÃO'], ['transporte', 'TRANSPORTE']];
const semNota = d => d.tipo_documento === 'outro';
const obsDoGasto = d => [semNota(d) ? 'SEM NOTA: ' + (d.observacao || '') : '', (d.itens || '').split('\n').filter(Boolean).slice(0, 4).join('; '), semNota(d) ? '' : d.observacao, d.pago_por ? 'Pago por ' + d.pago_por : '', d.situacao === 'lancada' ? 'Falta conferir' : ''].filter(Boolean).join(' · ');
function abaPrestacao(c, ds, categoria, acertos, edital, movs) {
  const E = EST, L = [], larg = [2, 14, 26, 34, 21, 24, 18, 15, 52], v = (x, e = E.texto) => ({ v: x, e }), totais = [];
  L.push([], [null, v('PRESTAÇÃO DE CONTAS', E.titulo)], [null, v((edital ? 'EDITAL: ' + edital.nome + ' · ' : '') + 'ESPETÁCULO: ' + c.espetaculo, E.titulo)], [null, v(c.local + ' · ' + periodo(c), E.nota)], []);
  if (movs.length) {
    L.push([null, { v: 'REGISTROS DO FINANCEIRO', e: E.bloco, junta: 8 }, ...Array(7).fill(v('', E.bloco))], [null, v('DATA', E.cab), v('REGISTRO', E.cab), { v: 'PESSOA', e: E.cab, junta: 6 }, ...Array(3).fill(v('', E.cab)), v('VALOR', E.cab), v('OBS', E.cab)]);
    for (const m of movs) L.push([null, v(diaExcel(m.dia), E.data), v(m.registro), { v: m.pessoa || '', e: E.texto, junta: 6 }, ...Array(3).fill(v('')), v(m.valor === null ? '' : Number(m.valor), E.valor), v(m.detalhe || '')]);
    L.push([]);
  }
  for (const [cat, nome] of BLOCOS) {
    const l = ds.filter(d => (BLOCOS.some(b => b[0] === categoria(d)) ? categoria(d) : 'despesas_producao') === cat);
    L.push([null, { v: nome, e: E.bloco, junta: 8 }, ...Array(7).fill(v('', E.bloco))], [null, ...['DATA DA DESPESA', 'RUBRICA DO PROJETO', 'NOME DO FAVORECIDO', 'CNPJ', 'DOCUMENTO COMPROBATÓRIO', 'NÚMERO DO DOCUMENTO', 'VALOR', 'OBS'].map(t => v(t, E.cab))]);
    const ini = L.length + 1;
    for (const d of l) { const e = semNota(d) ? E.alerta : E.texto; L.push([null, v(diaExcel(d.data_despesa), E.data), v(d.rubrica), v(d.fornecedor), v(docBonito(d.fornecedor_documento)), v(semNota(d) ? 'SEM NOTA' : nomeDe(COMPROVANTE, d.tipo_documento), e), v(d.numero_documento || ''), v(Number(d.valor), E.valor), v(obsDoGasto(d), e)]); }
    if (!l.length) L.push([null, ...Array(8).fill(v(''))]);
    L.push([null, { v: 'TOTAL', e: E.negrito, junta: 6 }, ...Array(5).fill(v('', E.negrito)), { v: soma(l, 'valor'), e: E.total, f: 'SUM(H' + ini + ':H' + L.length + ')' }, v('', E.negrito)], []); totais.push('H' + (L.length - 1));
  }
  L.push([null, { v: 'TOTAL DE DESPESAS', e: E.negrito, junta: 6 }, ...Array(5).fill(v('', E.negrito)), { v: soma(ds, 'valor'), e: E.total, f: totais.join('+') }], []);
  if (acertos.length) {
    L.push([null, { v: 'ADIANTAMENTOS E REEMBOLSOS', e: E.bloco, junta: 8 }, ...Array(7).fill(v('', E.bloco))], [null, { v: 'PESSOA', e: E.cab, junta: 2 }, v('', E.cab), ...['VALOR ADIANTADO', 'GASTOU', 'JÁ ACERTADO', 'SALDO'].map(t => v(t, E.cab)), { v: 'SITUAÇÃO', e: E.cab, junta: 8 }, v('', E.cab)]);
    for (const a of acertos) { const r = L.length + 1, s = Number(a.saldo); L.push([null, { v: a.pessoa || 'Falta dizer quem pagou', e: E.texto, junta: 2 }, v(''), v(Number(a.recebeu), E.valor), v(Number(a.gastou), E.valor), v(Number(a.acertado), E.valor), { v: s, e: E.valor, f: 'D' + r + '+F' + r + '-E' + r }, { v: s < 0 ? 'A Corpo devolve ' + brl(-s) : s > 0 ? 'A pessoa devolve ' + brl(s) : 'Acertado', e: E.texto, junta: 8 }, v('')]); }
  }
  return { nome: 'PRESTAÇÃO DE CONTAS', larguras: larg, linhas: L };
}
// O orçamento de verdade, com a sobra numerada antes do fim, até o total ficar igual ao contrato
function linhasFechamento(f, eq, g, custos) {
  const cent = v => Math.round(Number(v || 0) * 100), l = eq.filter(e => Number(e.total)).map(e => [e.funcao || e.rubrica, e.pessoa, Number(e.total)]), fora = (cent(f.cache) - eq.reduce((s, e) => s + cent(e.total), 0)) / 100;
  if (fora) l.push(['Pagos a quem saiu da equipe', '', fora]);
  for (const x of g) if (Number(x.gasto)) l.push([x.rubrica, 'Gasto real', Number(x.gasto)]);
  const deGasto = new Set(g.map(x => x.rubrica_id)); for (const x of custos) if (!deGasto.has(x.rubrica_id) && x.rubrica !== 'Ecad') l.push([x.rubrica, '', Number(x.valor)]);
  if (f.ecad_pago === null) { if (Number(f.ecad_previsto)) l.push(['Ecad', 'Previsto, falta registrar o pago', Number(f.ecad_previsto)]); } else { if (Number(f.ecad_pago)) l.push(['Ecad', 'Pago', Number(f.ecad_pago)]); if (Number(f.ecad_devolver)) l.push(['Ecad', 'Diferença a devolver', Number(f.ecad_devolver)]); }
  l.push([Number(f.sobra) < 0 ? 'FALTA' : 'SOBRA', '', Number(f.sobra)]); return l;
}
function abaFechamento(c, f, linhas) {
  const E = EST, v = (x, e = E.texto) => ({ v: x, e }), L = [[], [null, v('FECHAMENTO', E.titulo)], [null, v(c.espetaculo + ' · ' + c.local + ' · ' + periodo(c), E.nota)], [], [null, ...['Nº', 'ITEM', 'FAVORECIDO', 'VALOR'].map(t => v(t, E.cab))]], ini = L.length + 1;
  linhas.forEach(([a, b, x], i) => { const e = i === linhas.length - 1 ? E.negrito : E.texto; L.push([null, v(i + 1, e), v(a, e), v(b, e), v(x, i === linhas.length - 1 ? E.total : E.valor)]); });
  const fim = L.length, sub = Math.round((Number(f.contrato) - Number(f.taxa) - Number(f.imposto)) * 100) / 100, t = (n, x, fo) => L.push([null, v('', E.negrito), { v: n, e: E.negrito, junta: 3 }, v('', E.negrito), { v: x, e: E.total, f: fo }]);
  t('SUBTOTAL', sub, 'SUM(E' + ini + ':E' + fim + ')'); t('PRODUÇÃO (taxa da Corpo)', Number(f.taxa)); t('IMPOSTOS (' + String(Number(f.imposto_pct)).replace('.', ',') + '%)', Number(f.imposto)); t('TOTAL', Number(f.contrato), 'E' + (fim + 1) + '+E' + (fim + 2) + '+E' + (fim + 3));
  L.push([], [null, v('Valor do contrato: ' + brl(f.contrato), E.nota)]);
  return { nome: 'FECHAMENTO', larguras: [2, 6, 44, 38, 18], linhas: L };
}

async function prestacao(id) {
  const L = await listas(), { c, topoG } = await cabecaGastos(id), P = c.situacao !== 'cancelada' && !c.pronta, F = fin() && P, por = t => sb.from(t).select('*').eq('contratacao_id', id);
  const [ds, acertos, [f], dif, eq, g, custos, [ed], [passo], movs, pdPagos] = await Promise.all([q(por('v_despesas').in('situacao', ['lancada', 'aprovada']).order('data_despesa').order('id')), q(por('v_acertos').order('pessoa')), q(por('v_fechamento')), q(por('v_pcap_combinado').order('rubrica_id')), q(por('v_cache_equipe').order('equipe_id')),
    q(por('v_gastos_contratacao').order('rubrica_id')), q(por('v_custos_contratacao').order('rubrica_id')), q(por('editais_contratacao')), q(sb.from('contratacao_passos').select('prazo').eq('contratacao_id', id).eq('passo', 9)), q(por('v_movimentos_financeiro').order('dia').order('ordem')), q(por('v_perdiem').eq('situacao', 'pago').order('pago_em'))]);
  // Per diem pago entra na planilha com o recibo da pessoa
  const comPd = [...ds, ...pdPagos.map(p => ({ data_despesa: p.pago_em, rubrica_id: p.rubrica_id, rubrica: p.rubrica, fornecedor: p.pessoa, fornecedor_documento: '', tipo_documento: 'recibo', numero_documento: '', valor: p.valor, situacao: 'aprovada', itens: '', observacao: 'Per diem, ' + periodo({ data_inicio: p.periodo_inicio, data_fim: p.periodo_fim }) + (p.assinado_em ? '' : ' · FALTA ASSINAR O RECIBO') }))].sort((a, b) => a.data_despesa.localeCompare(b.data_despesa));
  const cat = new Map(L.rubricas.map(r => [r.id, r.categoria])), so = t => h('p', { class: 'mut' }, t), linha = (a, b, cl) => h('div', { class: cl || null }, h('span', null, a), h('span', { class: 'valor' }, b)), n = Number;
  const conferir = ds.filter(d => d.situacao === 'lancada'), sn = ds.filter(semNota), semFoto = ds.filter(d => !semNota(d) && !d.foto_caminho && !d.link_comprovante), abertos = acertos.filter(a => n(a.saldo) || a.abertos), temSobra = f && f.sobra !== null, linhas = temSobra ? linhasFechamento(f, eq, g, custos) : [], quem = ed ? 'ao edital' : 'ao Sesc';
  const falta = [conferir.length && plural(conferir.length, 'gasto espera', 'gastos esperam') + ' a conferência do administrativo (' + brl(soma(conferir, 'valor')) + ').', semFoto.length && plural(semFoto.length, 'gasto está', 'gastos estão') + ' sem foto do comprovante.', abertos.length && 'Falta acertar com ' + abertos.map(a => a.pessoa || 'quem pagou (o nome não foi informado)').join(', ') + '.',
    f && n(f.ecad_previsto) && f.ecad_pago === null && 'Falta registrar quanto foi pago de Ecad.', f && n(f.ecad_devolver) && !f.ecad_devolvido_em && 'Falta devolver ' + brl(f.ecad_devolver) + ' do Ecad ' + quem + '.'].filter(Boolean);
  const baixar = () => { const abas = [abaPrestacao(c, comPd, d => cat.get(d.rubrica_id), acertos, ed, movs)]; if (temSobra) abas.push(abaFechamento(c, f, linhas)); const url = URL.createObjectURL(planilhaXlsx(abas)), a = h('a', { href: url, download: 'prestacao-' + semAcento(c.espetaculo + ' ' + c.local).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '.xlsx' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  const doBloco = k => comPd.filter(d => { const x = cat.get(d.rubrica_id); return (BLOCOS.some(b => b[0] === x) ? x : 'despesas_producao') === k; });
  const verAcerto = a => { const s = n(a.saldo), aberto = s || a.abertos; return h('div', { class: 'item' }, h('div', null, h('b', null, a.pessoa || 'Falta dizer quem pagou'), h('small', null, 'Recebeu adiantado ' + brl(a.recebeu) + ' · gastou ' + brl(a.gastou) + (n(a.acertado) ? n(a.acertado) > 0 ? ' · a Corpo já devolveu ' + brl(a.acertado) : ' · já devolveu ' + brl(-a.acertado) : ''))),
    h('span', { class: 'valor' }, brl(Math.abs(s))), tag(s < 0 ? 'A Corpo devolve' : s > 0 ? 'A pessoa devolve' : aberto ? 'Tudo comprovado' : 'Acertado', s ? 'alerta' : 'ok'),
    F && aberto ? botaoAcerto(id, a, refaz) : ''); };
  const ecadForm = () => form({ id: 'ecad' + id, principal: f.ecad_pago === null, botao: 'Salvar Ecad', campos: CAMPOS_ECAD(f),
    enviar: async v => { await salvarEcad(id, v); memo.tirar('ecad' + id); await refaz('Ecad salvo.'); } });
  const pct = x => n(x.pcap) ? (n(x.gasto) - n(x.pcap)) / n(x.pcap) * 100 : null;
  const editalBloco = () => h('section', { class: 'bloco' }, h('h2', null, ed ? 'Edital: ' + ed.nome : 'É edital ou fomento?'),
    ed ? [passo && passo.prazo ? h('p', null, 'Entregar até ', h('b', null, data(passo.prazo)), '.') : h('p', { class: 'falta' }, 'Falta informar o prazo da prestação.'), ed.regras ? h('p', { class: 'nota texto' }, ed.regras) : '',
      h('p', null, 'Aqui a planilha vai para o administrativo, que confere e passa para o edital. Gasto sem comprovante, ou recusado, costuma ter que ser devolvido.'), sn.length ? h('p', { class: 'falta' }, 'Sem nota até agora: ' + brl(soma(sn, 'valor')) + '. Conte com a possibilidade de devolver esse valor.') : '',
      h('h3', null, 'Aprovado e gasto, por tipo'), g.filter(x => n(x.pcap) || n(x.gasto)).map(x => { const y = pct(x), passou = ed.limite_pct !== null && (y === null ? n(x.gasto) > 0 : Math.abs(y) > n(ed.limite_pct)) && (n(x.gasto) > n(x.pcap)); return h('div', { class: 'item' }, h('div', null, h('b', null, x.rubrica), h('small', null, 'Aprovado ' + brl(x.pcap) + ' · gasto ' + brl(x.gasto))), passou ? tag('Passou do limite: peça autorização', 'ruim') : n(x.gasto) > n(x.pcap) ? tag('Acima do aprovado', 'alerta') : tag('Dentro do aprovado', 'ok')); })] : so('Editais têm regras diferentes do Sesc: prazo próprio, limite para mudar o orçamento e devolução do que não tiver comprovante.'),
    F ? h('details', null, h('summary', null, ed ? 'Mudar as regras deste edital' : 'Marcar como edital ou fomento'), form({ id: 'edital' + id, principal: false, botao: 'Salvar', campos: [{ nome: 'n', rot: 'Nome do edital', valor: ed && ed.nome, larga: true, dica: 'Ex.: Fomento à Dança, 38ª edição' }, { nome: 'd', rot: 'Prazo da prestação', tipo: 'data', valor: ed && passo && passo.prazo, obrig: false }, { nome: 'l', rot: 'Quanto cada tipo pode passar, em %', tipo: 'numero', min: 0, max: 100, passo: 'any', valor: ed && ed.limite_pct, obrig: false, ajuda: 'Está no edital. Sem limite, deixe vazio.' }, { nome: 'r', rot: 'Outras regras importantes', tipo: 'texto', valor: ed && ed.regras, obrig: false }],
      enviar: async v => { await rpc('salvar_edital', { p_contratacao: id, p_nome: v.n, p_prazo: v.d, p_limite: v.l, p_regras: v.r }); memo.tirar('edital' + id); await refaz('Regras salvas.'); } }), ed ? h('button', { type: 'button', class: 'txt', onclick: () => janela('Voltar para as regras do Sesc?', 'O nome e as regras deste edital saem daqui. Os gastos continuam.', [], 'Voltar', async () => { await rpc('salvar_edital', { p_contratacao: id, p_nome: null }); memo.tirar('edital' + id); await refaz('Voltou para as regras do Sesc.'); }) }, 'Não é edital') : '') : '');
  const difs = dif.filter(x => n(x.diferenca));
  return [h('section', { class: 'bloco' }, h('a', { href: '#/ficha/' + id }, '← Ficha da contratação'), h('h1', null, 'Prestação de contas'), topoG,
      falta.length ? h('div', { class: 'falta' }, h('b', null, 'Antes de fechar'), h('ul', null, falta.map(t => h('li', null, t)))) : h('p', { class: 'nota' }, 'Tudo certo: gastos conferidos e acertos feitos.'),
      h('div', { class: 'numeros' }, BLOCOS.map(([k, nome]) => h('div', null, nome[0] + nome.slice(1).toLowerCase(), h('b', null, brl(soma(doBloco(k), 'valor')))))),
      h('p', { class: 'abre' }, h('a', { href: '#/gastos/' + id }, 'Ver ou lançar gastos')), comPd.length || movs.length ? [h('button', { type: 'button', class: ed ? 'pri' : 'peq', onclick: baixar }, ed ? 'Baixar a planilha pronta' : 'Baixar em planilha'), so((ed ? '' : 'É opcional, só para o controle interno. ') + 'Sai no modelo da Corpo, já com os registros e as anotações do financeiro, os adiantamentos e o fechamento.')] : '', ed ? '' : h('p', { class: 'nota' }, 'Pelo guia do Sesc, vale o menor valor entre o comprovado e o contratado em cada item, e a sobra de um item não cobre outro.')),
    acertos.length ? h('section', { class: 'bloco' }, h('h2', null, 'Acerto com cada pessoa'), so('O sistema soma o que a pessoa recebeu e o que ela gastou. Exemplo: recebeu R$ 2.000,00 e gastou R$ 3.000,00, a Corpo devolve R$ 1.000,00.'), acertos.map(verAcerto)) : '',
    sn.length ? h('section', { class: 'bloco' }, h('h2', null, 'Gastos sem nota'), h('p', { class: 'falta' }, h('b', null, brl(soma(sn, 'valor')) + ' sem nota nem recibo.'), ' O administrativo decide se aceita cada um. Se recusar, a pessoa devolve o valor.'), sn.map(d => linhaGasto(d, { P, L }))) : '',
    f && (n(f.ecad_previsto) || f.ecad_pago !== null) ? h('section', { class: 'bloco' }, h('h2', null, 'Ecad'), h('div', { class: 'totais' }, linha('Previsto na PCAP', brl(f.ecad_previsto)), linha(f.ecad_pago === null ? 'Pago' : 'Pago' + (f.ecad_pago_em ? ' em ' + data(f.ecad_pago_em) : ''), f.ecad_pago === null ? 'Falta registrar' : brl(f.ecad_pago)), f.ecad_pago === null ? '' : n(f.ecad_pago) > n(f.ecad_previsto) ? linha('Passou do previsto e saiu da sobra', brl(f.ecad_pago - f.ecad_previsto), 't') : linha(f.ecad_devolvido_em ? 'Diferença devolvida em ' + data(f.ecad_devolvido_em) : 'Diferença a devolver ' + quem, brl(f.ecad_devolver), 't')), F ? ecadForm() : so('Quem registra é o administrativo.')) : '',
    h('section', { class: 'bloco' }, h('h2', null, 'Fechamento com a sobra'), !temSobra ? so('Aparece depois que o Sesc aprovar o valor e o imposto da empresa estiver cadastrado.') : [
      h('div', { class: 'totais' }, linha('Contrato', brl(f.contrato)), linha('Imposto (' + String(n(f.imposto_pct)).replace('.', ',') + '%)', '− ' + brl(f.imposto)), linha('Taxa da Corpo', '− ' + brl(f.taxa)), linha('Cachês combinados', '− ' + brl(f.cache)), linha('Despesas já gastas', '− ' + brl(f.gastos)), n(f.outros) ? linha('Outros itens da PCAP', '− ' + brl(f.outros)) : '', n(f.ecad_previsto) || n(f.ecad_pago) ? linha(f.ecad_pago === null ? 'Ecad previsto' : 'Ecad pago e a devolver', '− ' + brl(Math.max(n(f.ecad_previsto), n(f.ecad_pago || 0)))) : '', linha(n(f.sobra) < 0 ? 'Falta' : 'Sobra', brl(Math.abs(f.sobra)), 't')),
      n(f.sobra) < 0 ? h('p', { class: 'falta' }, 'Os gastos e os cachês passaram do contrato.') : h('p', null, 'O imposto e a taxa já foram tirados. Somando tudo, o total é igual ao contrato.'), n(f.resta) ? so('Ainda há ' + brl(f.resta) + ' previstos e não gastos. ' + (n(f.sobra) < 0 ? 'Se forem gastos, vai faltar mais.' : 'Se forem gastos, a sobra diminui.')) : '',
      h('details', null, h('summary', null, 'Ver linha por linha'), linhas.map(([a, b, x], i) => h('div', { class: 'item' }, h('div', null, h('b', null, (i + 1) + '. ' + a), b ? h('small', null, b) : ''), h('span', { class: 'valor' }, brl(x)))))]),
    difs.length ? h('section', { class: 'bloco' }, h('h2', null, 'PCAP e combinado'), h('p', { class: 'falta' }, h('b', null, 'Aviso: '), 'o valor da PCAP é diferente do combinado com a equipe em ' + plural(difs.length, 'função', 'funções') + '. O sistema paga sempre o combinado, e a diferença entra na sobra.'), difs.map(x => h('div', { class: 'item' }, h('div', null, h('b', null, x.rubrica), h('small', null, 'PCAP ' + brl(x.pcap) + ' · combinado ' + brl(x.combinado))), h('span', { class: 'valor' }, (n(x.diferenca) > 0 ? '+ ' : '− ') + brl(Math.abs(x.diferenca)))))) : '',
    editalBloco()];
}

async function conferir() {
  if (!fin()) return h('section', { class: 'bloco' }, h('h1', null, 'Conferir gastos'), h('p', null, 'Quem confere é o financeiro.'));
  const L = await listas(), [ds, ad] = await Promise.all([q(sb.from('v_despesas').select('*').eq('situacao', 'lancada').order('id')), q(sb.from('v_pedidos_verba').select('id,contratacao_id,favorecido,valor_total,situacao').eq('tipo', 'adiantamento').in('situacao', ['solicitado', 'aprovado']).order('id'))]);
  return [h('section', { class: 'bloco' }, h('div', { class: 'linha entre' }, h('h1', null, 'Conferir gastos'), h('a', { class: 'bot', href: '#/cartao' }, 'Fatura do cartão da Corpo')), ds.length ? [h('p', { class: 'mut' }, plural(ds.length, 'gasto espera', 'gastos esperam') + ' a sua conferência. Abra o comprovante e compare o valor, a data e a loja.'), ds.map(d => linhaGasto(d, { onde: true, L }))] : h('p', { class: 'mut' }, 'Nada para conferir agora.')),
    ad.length ? h('section', { class: 'bloco' }, h('h2', null, 'Adiantamentos'), ad.map(a => h('div', { class: 'item' }, h('div', null, h('b', null, a.favorecido), h('small', null, a.situacao === 'solicitado' ? 'Falta aprovar' : 'Aprovado, falta pagar')), h('span', { class: 'valor' }, brl(a.valor_total)), a.contratacao_id ? h('a', { class: 'bot peq', href: '#/gastos/' + a.contratacao_id }, 'Abrir') : ''))) : ''];
}

// ---------- cartão da Corpo: a lista de cada fatura se monta sozinha com os gastos lançados ----------
const isoDe = (a, m, dia) => { const u = new Date(Date.UTC(a, m, 0)).getUTCDate(), d = new Date(Date.UTC(a, m - 1, Math.min(dia, u))); return d.toISOString().slice(0, 10); };
function fatura(dia, mes) {
  const [a, m] = mes.split('-').map(Number), fim = isoDe(a, m, dia), i = new Date(isoDe(m === 1 ? a - 1 : a, m === 1 ? 12 : m - 1, dia) + 'T12:00:00Z'); i.setUTCDate(i.getUTCDate() + 1);
  return { ini: i.toISOString().slice(0, 10), fim };
}
const andaMes = (mes, n) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const CAMPOS_CARTAO = k => [{ nome: 'n', rot: 'Nome para reconhecer', valor: k && k.apelido, dica: 'Exemplo: Cartão da produção' }, { nome: 'f', rot: '4 últimos números do cartão', valor: k && k.final, dica: '1234', ajuda: 'Só os 4 últimos. Nunca escreva o número inteiro.' }, { nome: 'd', rot: 'Dia em que a fatura fecha', tipo: 'numero', max: 31, valor: k && k.dia_fecha }];
const dadosCartao = v => { if (!/^\d{4}$/.test(v.f)) throw new Error('Escreva só os 4 últimos números do cartão.'); return { apelido: v.n, final: v.f, dia_fecha: v.d }; };
function baixarPlanilha(nome, linhas) {
  const cel = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
  const url = URL.createObjectURL(new Blob(['\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })), a = h('a', { href: url, download: nome });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function cartao() {
  if (!fin()) return h('section', { class: 'bloco' }, h('h1', null, 'Cartão da Corpo'), h('p', null, 'Quem acompanha o cartão é o financeiro.'));
  const ks = await q(sb.from('cartoes_corpo').select('*').eq('ativo', true).order('id'));
  const novoK = () => form({ id: 'cartao:novo', principal: !ks.length, botao: 'Cadastrar cartão', campos: CAMPOS_CARTAO(), enviar: async v => { await mudou(sb.from('cartoes_corpo').insert(dadosCartao(v))); pronto('cartao:novo'); await refaz('Cartão cadastrado.'); } });
  if (!ks.length) return h('section', { class: 'bloco' }, h('a', { href: '#/conferir' }, '← Conferir gastos'), h('h1', null, 'Fatura do cartão da Corpo'), h('p', null, 'Esta tela mostra a fatura do cartão da Corpo, montada sozinha com os gastos lançados.'), h('p', null, 'Falta contar ao sistema qual é o cartão. É uma vez só, e só o financeiro faz. É assim que ele reconhece, pela foto da nota, que a compra foi no cartão da Corpo.'), novoK());
  const guardado = memo.ler('cartao') || {}, k = ks.find(x => x.id === guardado.id) || ks[0], atual = hoje() > fatura(k.dia_fecha, hoje().slice(0, 7)).fim ? andaMes(hoje().slice(0, 7), 1) : hoje().slice(0, 7), mes = guardado.id === k.id && guardado.mes || atual, P = fatura(k.dia_fecha, mes);
  const L = await listas(), [todos, soltos] = await Promise.all([q(sb.from('v_despesas').select('*').eq('cartao_id', k.id).gte('data_despesa', P.ini).lte('data_despesa', P.fim).in('situacao', ['lancada', 'aprovada']).order('data_despesa').order('id')),
    q(sb.from('v_despesas').select('*').eq('forma_pagamento', 'cartao_corpo').is('cartao_id', null).in('situacao', ['lancada', 'aprovada']).order('id'))]);
  const falta = todos.filter(d => d.situacao === 'lancada'), ir = x => { memo.por('cartao', { id: k.id, mes, ...x }); return refaz(); };
  const nomeMes = new Date(mes + '-15T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return [h('section', { class: 'bloco' }, h('a', { href: '#/conferir' }, '← Conferir gastos'), h('h1', null, 'Fatura do cartão da Corpo'),
    ks.length > 1 ? h('div', { class: 'filtros' }, ks.map(x => h('button', { type: 'button', class: 'peq', 'aria-pressed': String(x.id === k.id), onclick: () => ir({ id: x.id, mes: null }) }, x.apelido + ', final ' + x.final))) : h('p', { class: 'mut' }, k.apelido + ', final ' + k.final),
    h('div', { class: 'linha entre' }, acao('← Anterior', () => ir({ mes: andaMes(mes, -1) })), h('h2', null, 'Fatura de ' + nomeMes), mes < atual ? acao('Próxima →', () => ir({ mes: andaMes(mes, 1) })) : h('span', { class: 'mut' }, 'Fatura aberta')),
    h('p', { class: 'mut' }, 'Compras de ' + data(P.ini) + ' a ' + data(P.fim) + '.'),
    todos.length ? [h('p', null, h('b', null, 'Total lançado: ' + brl(soma(todos, 'valor'))), ' em ' + plural(todos.length, 'gasto', 'gastos') + '. Se a fatura do banco vier maior, falta lançar algum gasto.'),
      falta.length ? h('p', { class: 'mut' }, plural(falta.length, 'gasto ainda espera', 'gastos ainda esperam') + ' a sua conferência.') : '',
      acao('Baixar em planilha', () => baixarPlanilha('cartao-final-' + k.final + '-' + mes + '.csv', [['Data', 'Loja', 'CNPJ ou CPF', 'Valor', 'Tipo de gasto', 'Projeto', 'Peça', 'Local', 'Comprovante', 'Número', 'Tem foto', 'Situação', 'Lançado por', 'Itens'],
        ...todos.map(d => [data(d.data_despesa), d.fornecedor, docBonito(d.fornecedor_documento), comCentavos(d.valor), d.rubrica, d.projeto, d.espetaculo, d.local, nomeDe(COMPROVANTE, d.tipo_documento), d.numero_documento, d.foto_caminho ? 'Sim' : 'Não', GAS[d.situacao][0], d.quem_lancou, (d.itens || '').split('\n').join('; ')])]), 'bot'),
      todos.map(d => linhaGasto(d, { onde: true, L }))] : h('p', null, 'Nenhum gasto neste período.')),
    soltos.length ? h('section', { class: 'bloco' }, h('h2', null, 'Sem cartão definido'), h('p', { class: 'mut' }, 'Foram lançados antes de o cartão ser cadastrado. Toque em “Mudar” e salve para entrarem na fatura.'), soltos.map(d => linhaGasto(d, { onde: true, L }))) : '',
    h('section', { class: 'bloco' }, h('details', null, h('summary', null, 'Mudar este cartão ou cadastrar outro'),
      form({ id: 'cartao:' + k.id, principal: false, botao: 'Salvar mudança', campos: CAMPOS_CARTAO(k), enviar: async v => { await mudou(sb.from('cartoes_corpo').update(dadosCartao(v)).eq('id', k.id)); pronto('cartao:' + k.id); await refaz('Cartão atualizado.'); },
        extra: h('button', { type: 'button', class: 'txt', onclick: () => janela('Tirar este cartão de uso?', 'Os gastos antigos continuam guardados.', [], 'Tirar de uso', async () => { await mudou(sb.from('cartoes_corpo').update({ ativo: false }).eq('id', k.id)); memo.tirar('cartao'); await refaz('Cartão fora de uso.'); }) }, 'Tirar de uso') }),
      h('h3', null, 'Outro cartão'), novoK()))];
}

// ---------- pessoas e ficha de associado ----------
const ASS = { falta: ['Falta a ficha de associado', 'ruim'], recebida: ['Ficha para conferir', 'alerta'], para_assinar: ['Falta mandar assinar', 'alerta'], em_assinatura: ['Esperando a assinatura', 'alerta'], assinada: ['Falta a Diretoria aprovar', 'alerta'], aprovada: ['Associado aprovado', 'ok'], dispensada: ['Não precisa de ficha', ''] };
const CAMPOS_FICHA = [['Identificação', [['nome_civil', 'Nome do registro civil, igual ao documento', 1], ['nome_social', 'Nome social'], ['nome_artistico', 'Nome artístico'], ['pronome', 'Pronome'], ['identidade_genero', 'Identidade de gênero'], ['nascimento', 'Data de nascimento', 1, 'data'], ['raca_etnia', 'Raça ou etnia'], ['nacionalidade', 'Nacionalidade'], ['estado_civil', 'Estado civil'], ['escolaridade', 'Nível de escolaridade'], ['profissao', 'Profissão']]],
  ['Documentação', [['doc_numero', 'Número do RG, CNI ou RNE', 1], ['doc_orgao', 'Órgão emissor'], ['doc_expedicao', 'Data de expedição', 0, 'data'], ['cpf', 'CPF', 1], ['drt', 'DRT ou OMB'], ['pis', 'PIS ou NIT'], ['passaporte', 'Passaporte']]],
  ['Contato', [['telefone', 'Telefone com DDD', 1], ['email', 'E-mail', 1], ['site', 'Site ou redes sociais'], ['endereco', 'Rua ou avenida', 1], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro', 1], ['cidade', 'Cidade', 1], ['estado', 'Estado', 1], ['cep', 'CEP', 1]]],
  ['Dados bancários', [['pix', 'Chave Pix (de preferência)'], ['banco', 'Banco'], ['agencia', 'Agência'], ['conta', 'Conta']]]];
const valorFicha = (k, v) => !v ? '' : k === 'nascimento' || k === 'doc_expedicao' ? data(v) : k === 'cpf' ? v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : v;
async function pessoas() {
  const abertas = await q(sb.from('v_associados').select('*').eq('ativa', true).in('situacao', ['falta', 'recebida', 'para_assinar', 'em_assinatura', 'assinada']).order('desde'));
  const linha = p => h('a', { class: 'cartao', href: '#/pessoa/' + p.pessoa_id }, h('div', { class: 'linha entre' }, h('h3', null, p.nome), p.situacao ? tag(...ASS[p.situacao]) : tag('Já estava no cadastro')), p.situacao && !['aprovada', 'dispensada'].includes(p.situacao) ? h('div', null, p.dias > 0 ? 'Parada há ' + plural(p.dias, 'dia', 'dias') : 'Mudou hoje', p.situacao === 'falta' ? p.link_em ? ' · link feito por ' + (p.link_por || 'outra pessoa') + ', vale até ' + data(p.link_vale_ate) : ' · o link ainda não foi enviado' : '') : '');
  const achados = h('div', null); let n = 0, tempo;
  const busca = h('input', { type: 'search', 'aria-label': 'Procurar pessoa', placeholder: 'Procurar pelo nome', oninput: () => { clearTimeout(tempo); const eu = ++n, t = semAcento(busca.value); if (t.length < 2) return achados.replaceChildren(); tempo = setTimeout(async () => { try { const r = await q(sb.from('v_associados').select('*').eq('ativa', true).ilike('nome_busca', '%' + t + '%').order('nome').limit(20)); if (eu === n) achados.replaceChildren(...(r.length ? r.map(linha) : [h('p', { class: 'mut' }, 'Ninguém com esse nome.')])); } catch (e) { if (eu === n) achados.replaceChildren(h('p', { class: 'erro' }, e.message)); } }, 250); } });
  return [h('section', { class: 'bloco' }, h('h1', null, 'Pessoas'), h('div', { class: 'campo' }, busca), achados,
      h('details', null, h('summary', null, 'Cadastrar pessoa nova'), h('p', { class: 'mut' }, 'Só o nome. O resto a própria pessoa preenche, pelo link da ficha de associado.'), form({ id: 'pessoa:nova', principal: false, botao: 'Cadastrar', campos: [{ nome: 'n', rot: 'Nome completo', larga: true }], enviar: async v => { const [p] = await q(sb.from('pessoas').insert({ nome: v.n }).select('id')); pronto('pessoa:nova'); location.hash = '#/pessoa/' + p.id; } }))),
    h('section', { class: 'bloco' }, h('h2', null, 'Fichas de associado em andamento'), abertas.length ? abertas.map(linha) : h('p', { class: 'mut' }, 'Nenhuma ficha pendente.'))];
}
const paraUrl = (b64, tipo) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: tipo }));
async function pessoa(id) {
  const [a] = await q(sb.from('v_associados').select('*').eq('pessoa_id', id)); if (!a) throw new Error('Pessoa não encontrada.');
  const F = fin(), s = a.situacao, ETAPAS = [['falta', 'A pessoa preenche a ficha e manda o documento'], ['recebida', 'O administrativo confere'], ['para_assinar', 'O administrativo manda pela Docusign'], ['em_assinatura', 'A pessoa assina'], ['assinada', 'A Diretoria aprova']], onde = s === 'aprovada' ? 5 : ETAPAS.findIndex(e => e[0] === s);
  const [ficha] = F && s && !['falta', 'dispensada'].includes(s) ? await q(sb.from('associados_dados').select('*').eq('pessoa_id', id)) : [];
  const anda = (p, t) => async () => { await rpc('avancar_ficha', { p_pessoa: id, p_situacao: p }); await refaz(t); };
  const fazerLink = async () => {
    const r = await rpc('criar_link_associado', { p_pessoa: id }), link = location.origin + location.pathname + '#/associado/' + r.token, d = await carta({ chave: 'ficha_associado', guardar: 'associado:' + id, titulo: 'Pedir a ficha para ' + a.nome, vars: { nome: a.nome, primeiro_nome: a.nome.split(' ')[0], link, vale_ate: data(r.vale_ate) }, para: null,
      explica: 'Mande por e-mail ou WhatsApp. O link e o código só aparecem agora. Se perder, é só fazer outro, e este deixa de valer.' });
    memo.tirar('carta:associado:' + id);
    d.querySelector('.campo').before(h('div', { class: 'falta' }, h('b', null, 'Código: ' + r.codigo), h('p', null, 'Mande o código em outra mensagem, separado do link.'), acao('Copiar o código', () => copiar(r.codigo))));
    d.addEventListener('close', () => { memo.tirar('carta:associado:' + id); refaz(); });
  };
  // A mesma FICHA ASSOCIAÇÃO 2026 que a Corpo já usa, preenchida
  const baixarFicha = async () => {
    if (!window.fichaEmPdf) await new Promise((ok, no) => { const s = h('script', { src: 'ficha/ficha.js?v=12' }); s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Não consegui preparar o PDF. Confira a internet e tente de novo.')); }; document.head.append(s); });
    const [rod] = await q(sb.from('textos_prontos').select('assunto,corpo').eq('chave', 'rodape_ficha')); if (!rod) throw new Error('Falta o rodapé da ficha em “Textos prontos”.');
    const url = URL.createObjectURL(await fichaEmPdf({ ...ficha.dados, cpf: valorFicha('cpf', ficha.dados.cpf) }, [rod.assunto, rod.corpo])), l = h('a', { href: url, download: 'FICHA ASSOCIAÇÃO ' + ficha.enviada_em.slice(0, 4) + ' - ' + a.nome.replace(/[\\/:*?"<>|]/g, '') + '.pdf' }); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); aviso('Ficha salva em PDF, na pasta de downloads.');
  };
  const verDocs = async () => { const ds = await rpc('documento_do_associado', { p_pessoa: id }); if (!ds.length) throw new Error('Nenhum documento guardado.'); const us = ds.map(x => ({ ...x, url: paraUrl(x.conteudo, x.tipo) })), d = h('dialog', { class: 'foto' }, h('h2', null, 'Documento de ' + a.nome), us.map(x => [h('p', null, x.lado === 'frente' ? 'Frente' : 'Verso'), x.tipo === 'application/pdf' ? h('a', { class: 'bot', href: x.url, target: '_blank', rel: 'noopener' }, 'Abrir o PDF') : h('img', { src: x.url, alt: 'Documento, ' + x.lado })]), h('button', { type: 'button', onclick: () => d.close() }, 'Fechar')); d.addEventListener('close', () => { d.remove(); us.forEach(x => setTimeout(() => URL.revokeObjectURL(x.url), 60000)); }); document.body.append(d); d.showModal(); };
  const agora = {
    falta: () => [a.motivo ? h('p', { class: 'falta' }, h('b', null, 'Precisa corrigir: '), a.motivo) : '', h('p', null, a.link_em ? 'Link feito em ' + quando(a.link_em) + (a.link_por ? ' por ' + a.link_por : '') + '. Vale até ' + data(a.link_vale_ate) + '. A pessoa ainda não preencheu.' : 'Envie o link para a pessoa preencher no celular e mandar a foto do documento.'), h('div', { class: 'linha' }, acao(a.link_em ? 'Fazer outro link' : 'Fazer o link da ficha', fazerLink, 'pri'),
      F ? h('button', { type: 'button', class: 'txt', onclick: () => janela(a.nome + ' não precisa da ficha?', 'Use para quem já é associado.', [motivo('Por quê')], 'Confirmar', async v => { await rpc('dispensar_ficha', { p_pessoa: id, p_motivo: v.motivo }); await refaz('Ficha dispensada.'); }) }, 'Já é associado, não precisa') : '')],
    recebida: () => !F ? h('p', null, 'A ficha chegou. Falta o administrativo conferir.') : [h('p', null, 'Compare a ficha com o documento. Depois ligue para a pessoa e confirme o Pix ou a conta.'), h('div', { class: 'linha' }, h('button', { type: 'button', class: 'pri', onclick: () => janela('A ficha está certa?', 'Os dados vão para o cadastro da pessoa.', [{ nome: 'ok', rot: 'Confirmei o Pix ou a conta com a própria pessoa', tipo: 'marca' }], 'Está certa', async v => { await rpc('conferir_ficha', { p_pessoa: id, p_aceitar: true, p_conferi_com_a_pessoa: v.ok }); await refaz('Ficha conferida. Falta mandar assinar.'); }) }, 'Está certa'),
      h('button', { type: 'button', onclick: () => janela('Pedir correção', 'A pessoa vê este texto quando abrir o próximo link.', [motivo('O que precisa corrigir')], 'Pedir correção', async v => { await rpc('conferir_ficha', { p_pessoa: id, p_aceitar: false, p_motivo: v.motivo }); await refaz('Agora faça um link novo.'); }) }, 'Pedir correção'))],
    para_assinar: () => !F ? h('p', null, 'Falta o administrativo mandar pela Docusign.') : [h('p', null, 'Baixe a ficha preenchida e mande pela Docusign.'), h('div', { class: 'linha' }, acao('Baixar a ficha em PDF', baixarFicha, 'pri'), acao('Já mandei pela Docusign', anda('em_assinatura', 'Anotado. Agora falta a pessoa assinar.'), ''))],
    em_assinatura: () => [h('p', null, a.dias > 0 ? 'A pessoa está com a ficha há ' + plural(a.dias, 'dia', 'dias') + '.' : 'Foi enviada hoje para assinar.'), F ? acao('A pessoa assinou', anda('assinada', 'Falta a Diretoria aprovar.'), 'pri') : ''],
    assinada: () => EU.perfil === 'administrador' ? acao('A Diretoria aprovou', anda('aprovada', 'Pronto. Pessoa associada.'), 'pri') : h('p', null, 'Falta registrar a aprovação da Diretoria.'),
    aprovada: () => h('p', null, 'Tudo certo com esta pessoa.'),
    dispensada: () => [h('p', null, 'Motivo: ' + a.motivo), acao('Pedir a ficha mesmo assim', async () => { await rpc('pedir_ficha', { p_pessoa: id }); await refaz(); }, '')]
  };
  return [h('section', { class: 'bloco' }, h('a', { href: '#/pessoas' }, '← Pessoas'), h('div', { class: 'linha entre' }, h('h1', null, a.nome), s ? tag(...ASS[s]) : ''), s ? '' : [h('p', null, 'Esta pessoa já estava no cadastro, então o sistema não cobra a ficha.'), acao('Pedir a ficha de associado', async () => { await rpc('pedir_ficha', { p_pessoa: id }); await refaz(); }, '')]),
    s ? h('section', { class: 'bloco' }, h('h2', null, 'Ficha de associado'), s === 'dispensada' ? '' : h('ol', { class: 'etapas' }, ETAPAS.map((e, i) => h('li', { class: i < onde ? 'ok' : i === onde ? 'agora1' : '' }, i < onde ? '✓ ' : '', e[1]))), agora[s]()) : '',
    ficha ? h('section', { class: 'bloco' }, h('div', { class: 'linha entre' }, h('h2', null, 'O que a pessoa preencheu'), h('div', { class: 'linha' }, s === 'para_assinar' ? '' : acao('Baixar a ficha em PDF', baixarFicha, ''), acao('Ver o documento', verDocs, ''))), CAMPOS_FICHA.map(([t, cs]) => [h('h3', null, t), h('dl', null, cs.filter(([k]) => ficha.dados[k]).map(([k, r]) => [h('dt', null, r), h('dd', null, valorFicha(k, ficha.dados[k]))]))])) : ''];
}
// Página que a pessoa abre pelo link, sem entrar no sistema
function fichaPublica(token) {
  const bloco = h('section', { class: 'bloco' }); $('topo').replaceChildren(h('span', { class: 'logo' }, 'corpo rastreado')); mostrar(bloco);
  const arqs = {}, base = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
  const escolher = (lado, rot) => { const est = h('small', { role: 'status' }), i = h('input', { type: 'file', id: 'doc' + lado, class: 'some', accept: 'image/*,application/pdf' }), l = h('label', { for: 'doc' + lado, class: 'bot' }, rot);
    i.addEventListener('change', async () => { const f = i.files[0]; i.value = ''; if (!f) return; est.textContent = 'Preparando…'; try { const p = await prepararFoto(f); if (p.blob.size > 2.9e6) throw new Error('O arquivo é grande demais. Tire uma foto.'); arqs[lado] = { tipo: p.blob.type, conteudo: await base(p.blob) }; est.textContent = '✓ Pronto'; } catch (e) { est.textContent = e.message; } });
    return h('div', { class: 'linha fotoB' }, i, l, est); };
  const preencherFicha = (r, codigo) => {
    const campos = CAMPOS_FICHA.flatMap(([, cs]) => cs.map(([k, rot, ob, tipo]) => ({ nome: k, rot, tipo, antiga: true, obrig: !!ob, valor: k === 'nome_civil' ? r.nome : '', larga: k === 'nome_civil' || k === 'endereco' || k === 'pix' })));
    const f = form({ id: 'associado', campos, botao: 'Enviar a minha ficha', enviar: async v => {
      if (!v.pix && !(v.banco && v.agencia && v.conta)) throw new Error('Informe a chave Pix, ou o banco, a agência e a conta.');
      if (!arqs.frente) throw new Error('Falta a foto do seu documento.');
      const s = await rpc('associado_enviar', { p_token: token, p_codigo: codigo, p_dados: v, p_arquivos: [arqs.frente, arqs.verso].filter(Boolean) }); if (!s.ok) throw new Error(s.mensagem);
      bloco.replaceChildren(h('h1', null, 'Recebemos a sua ficha'), h('p', null, 'Obrigado! Agora a Corpo Rastreado confere os dados. Depois a ficha chega no seu e-mail, pela Docusign, para você assinar.'), h('p', { class: 'mut' }, 'Pode fechar esta página.')); scrollTo(0, 0);
    } });
    const grade = f.querySelector('.grade'); let n = 0; for (const [t, cs] of CAMPOS_FICHA) { grade.insertBefore(h('h2', { class: 'larga' }, t), grade.querySelectorAll('.campo')[n]); n += cs.length; }
    f.els.cpf.inputMode = 'numeric'; f.els.telefone.inputMode = 'tel'; f.els.email.inputMode = 'email'; f.els.cep.inputMode = 'numeric';
    grade.after(h('div', null, h('h2', null, 'Seu documento com foto'), h('p', { class: 'mut' }, 'RG, CNH ou outro documento oficial.'), escolher('frente', 'Foto da frente'), escolher('verso', 'Foto do verso')));
    bloco.replaceChildren(h('h1', null, 'Ficha de associado'), h('p', null, 'Oi, ' + r.nome.split(' ')[0] + '! Preencha uma vez só. O que não tiver “(se tiver)” é obrigatório.'), r.refazer ? h('p', { class: 'falta' }, h('b', null, 'Precisa corrigir: '), r.refazer) : '', h('p', { class: 'nota' }, 'Seus dados são usados só para o seu cadastro de associado, os contratos e os pagamentos. Só o administrativo da Corpo Rastreado consegue ver.'), f);
  };
  bloco.replaceChildren(h('h1', null, 'Ficha de associado'), h('p', null, 'Escreva o código de 6 números que a produção mandou para você.'), form({ id: 'codigoA', semMemo: true, campos: [{ nome: 'c', rot: 'Código', larga: true }], botao: 'Abrir a ficha', enviar: async v => { const c = v.c.replace(/\D/g, ''), r = await rpc('associado_abrir', { p_token: token, p_codigo: c }); if (!r.ok) throw new Error(r.mensagem); preencherFicha(r, c); scrollTo(0, 0); } }));
  const i = bloco.querySelector('input'); i.className = 'codigo'; i.inputMode = 'numeric'; i.maxLength = 10; i.focus();
}

const TR = window.criarTrabalho({ h, sb, q, rpc, brl, data, quando, hoje, plural, soma, dinheiro, comCentavos, form, janela, motivo, acao, aviso, memo, copiar, tag, carta, prepararFoto, tiposDeGasto, paraUrl, teste: CFG.teste, ATE, AJUDA_DATA, docBonito, semAcento });
if (CFG.teste) $('faixa').textContent = 'Versão de teste · só dados inventados';
addEventListener('hashchange', () => { if (location.hash.startsWith('#/associado/') || PUBLICO.test(location.hash)) return location.reload(); if (EU && location.hash.startsWith('#/')) rota(); });
// Se sair em outra aba, esta também sai
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && EU) setTimeout(() => { EU = null; LISTAS = null; entrada('Sua entrada terminou. Entre de novo.'); }, 0); });
iniciar();
})();
