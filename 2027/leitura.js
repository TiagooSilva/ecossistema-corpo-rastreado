'use strict';
// Tira do texto da nota a loja, a data, o valor e o número. São só sugestões: a pessoa sempre confere.
(raiz => {
  const so = t => t.replace(/\D/g, '');
  function cnpjCerto(c) {
    if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    for (const k of [12, 13]) { let s = 0, p = 2; for (let i = k - 1; i >= 0; i--) { s += c[i] * p; p = p === 9 ? 2 : p + 1; } const d = s % 11 < 2 ? 0 : 11 - s % 11; if (d !== Number(c[k])) return false; }
    return true;
  }
  // Chave de acesso: 44 números que já trazem o CNPJ, a série e o número da nota
  function chaveCerta(c) { let s = 0, p = 2; for (let i = 42; i >= 0; i--) { s += c[i] * p; p = p === 9 ? 2 : p + 1; } return (s % 11 < 2 ? 0 : 11 - s % 11) === Number(c[43]) && ['55', '65', '59'].includes(c.slice(20, 22)) && cnpjCerto(c.slice(6, 20)); }
  const reais = t => Number(t.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  function lerNota(texto, compradores, hoje) {
    const r = {}, linhas = String(texto || '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean), tudo = linhas.join('\n');
    const comprador = new Set((compradores || []).map(so));
    for (const m of tudo.matchAll(/(?:\d[ .\n]{0,2}){43}\d/g)) { const c = so(m[0]); if (chaveCerta(c)) { r.documento = c.slice(6, 20); if (c.slice(20, 22) !== '59') { r.serie = String(Number(c.slice(22, 25))); r.numero = String(Number(c.slice(25, 34))); } else r.numero = String(Number(c.slice(31, 37))); r.tipo = c.slice(20, 22) === '55' ? 'nota_fiscal' : 'cupom_fiscal'; break; } }
    const cnpjs = [...tudo.matchAll(/\d{2}[ .]{0,2}\d{3}[ .]{0,2}\d{3} ?[\/ ] ?\d{4} ?[-– ] ?\d{2}/g)].map(m => so(m[0])).filter(cnpjCerto);
    if (!r.documento) r.documento = cnpjs.find(c => !comprador.has(c));
    if (comprador.has(r.documento)) delete r.documento;
    // Data: a da emissão, ou a primeira que não esteja no futuro
    const datas = [...tudo.matchAll(/\b(\d{2})[\/.-](\d{2})[\/.-](\d{4}|\d{2})\b/g)].map(m => ({ i: m.index, d: (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2] + '-' + m[1] }))
      .filter(x => !isNaN(new Date(x.d + 'T12:00:00Z')) && new Date(x.d + 'T12:00:00Z').toISOString().slice(0, 10) === x.d && x.d <= hoje && Number(x.d.slice(0, 4)) >= Number(hoje.slice(0, 4)) - 2);
    const em = tudo.search(/emiss[aã]o|emitid[ao]/i), perto = em < 0 ? null : datas.find(x => x.i > em && x.i - em < 80);
    if (perto || datas[0]) r.data = (perto || datas[0]).d;
    // Valor: o que está junto de "total" ou "valor a pagar". Nunca o maior número solto, que pode ser o troco ou o dinheiro entregue.
    const num = /\d{1,3}(?:\.\d{3})+,\d{2}(?!\d)|\d+,\d{2}(?!\d)/g;
    for (const re of [/valor a pagar|valor pago total|total a pagar/i, /valor total|total (?:geral|da nota|do pedido|r\$)|valor l[ií]quido|valor do servi[cç]o/i, /^total\b/i]) {
      const i = linhas.findIndex(l => re.test(l) && !/tribut|imposto|itens|desconto|sub ?total/i.test(l)); if (i < 0) continue;
      const achou = linhas[i].slice(linhas[i].search(re)).match(num) || (linhas[i + 1] || '').match(num);
      if (achou) { const v = reais(achou[achou.length - 1]); if (v > 0) { r.valor = v; break; } }
    }
    if (!r.numero) { const m = tudo.match(/(?:nfc-?e|nfs-?e|nf-?e|extrato|cupom|coo|nota fiscal|n[uú]mero da nota)[^\d\n]{0,25}(\d[\d.]{0,14})/i); if (m) r.numero = so(m[1]).replace(/^0+(?=\d)/, ''); }
    if (!r.tipo) r.tipo = /nfc-?e|cupom fiscal|sat\b|extrato n|consumidor/i.test(tudo) ? 'cupom_fiscal' : /nfs-?e|nf-?e|nota fiscal|danfe/i.test(tudo) ? 'nota_fiscal' : /recibo/i.test(tudo) ? 'recibo' : undefined;
    // Nome: a primeira linha com letras, perto do CNPJ da loja
    const pos = r.documento ? linhas.findIndex(l => so(l).includes(r.documento)) : -1;
    const nomeBom = l => l && (l.match(/[A-Za-zÀ-ú]/g) || []).length >= 4 && !/cnpj|cpf|danfe|documento auxiliar|cupom|nota fiscal|nfs?c?-?e\b|prefeitura|secretaria|rua |av\.|avenida|telefone|insc|recibo|prestador|emitente|tomador/i.test(l);
    const antes = pos > 0 ? linhas.slice(Math.max(0, pos - 3), pos).reverse().find(nomeBom) : null;
    const nome = antes || (pos >= 0 ? null : linhas.slice(0, 4).find(nomeBom));
    if (nome) r.fornecedor = nome.replace(/^(raz[aã]o social|nome)[: ]+/i, '').slice(0, 120);
    // Só os 4 últimos números, que o papel da maquininha mostra: "**** 1234" ou "final 1234"
    const finais = [...new Set([...tudo.matchAll(/(?:[*xX•]{3,}[*xX•\s.-]*|\bfinal[ :nº°.]*)(\d{4})(?!\d)/g)].map(m => m[1]))]; if (finais.length) r.finais = finais;
    for (const k of Object.keys(r)) if (r[k] === undefined || r[k] === '') delete r[k];
    return r;
  }
  raiz.lerNota = lerNota;
})(typeof window === 'undefined' ? module.exports : window);
