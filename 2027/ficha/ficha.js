'use strict';
// Preenche a FICHA ASSOCIAÇÃO 2026 (o mesmo modelo que a Corpo já usa). Tudo acontece no aparelho de quem abriu.
(() => {
  const PASTA = 'ficha/', script = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = PASTA + n; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Não consegui preparar o PDF. Confira a internet e tente de novo.')); }; document.head.append(s); });
  const baixar = async n => { const r = await fetch(PASTA + n); if (!r.ok) throw new Error('Não consegui abrir o modelo da ficha. Tente de novo.'); return r.arrayBuffer(); };
  // Campo: onde começa, onde termina e a altura da linha no modelo, em pontos
  const LUGAR = { nome_civil: [34, 555, 719.7], nome_social: [34, 555, 683.7], nome_artistico: [113, 558, 665.7], pronome: [86, 278, 647.7], identidade_genero: [400, 558, 647.7], raca_etnia: [349, 556, 629.7], nacionalidade: [111, 278, 611.7],
    estado_civil: [350, 557, 611.7], escolaridade: [145, 278, 593.7], profissao: [340, 557, 593.7], doc_numero: [118, 281, 526.2], cpf: [327, 555, 526.2], doc_orgao: [116, 279, 503.7], drt: [356, 554, 503.7], pis: [348, 551, 481.2], passaporte: [362, 555, 458.7],
    telefone: [37, 271, 370.2], email: [37, 271, 334.2], site: [37, 271, 298.2], endereco: [303, 557, 370.2], numero: [320, 363, 352.2], complemento: [451, 555, 352.2], bairro: [343, 556, 334.2], cidade: [345, 558, 316.2], cep: [332, 430, 298.2], estado: [475, 558, 298.2],
    banco: [71, 229, 230.7], agencia: [281, 379, 230.7], conta: [417, 550, 230.7], pix: [156, 552, 212.7] };
  const DATAS = { nascimento: [[139.5, 159.4], [167.9, 187.8], [196.2, 236], 629.7], doc_expedicao: [[135, 155], [163.5, 183.5], [192.1, 232.1], 481.2] };
  window.fichaEmPdf = async (dados, rodape) => {
    if (!window.PDFLib) await script('pdf-lib.min.js'); if (!window.fontkit) await script('fontkit.min.js');
    const [modelo, letra] = await Promise.all([baixar('ficha-modelo.pdf'), baixar('montserrat.ttf')]), { PDFDocument, rgb } = PDFLib, doc = await PDFDocument.load(modelo, { updateMetadata: false });
    doc.registerFontkit(fontkit); const f = await doc.embedFont(letra), p = doc.getPage(0), preto = rgb(0, 0, 0), branco = rgb(1, 1, 1), limpo = t => String(t).normalize('NFC').replace(/\s+/g, ' ').trim();
    // Texto comprido diminui até caber na linha. Se nem assim couber, avisa em vez de cortar.
    const cabe = (t, larg, max) => { let s = max; while (s > 5 && f.widthOfTextAtSize(t, s) > larg) s -= 0.25; if (f.widthOfTextAtSize(t, s) > larg) throw new Error('“' + t.slice(0, 40) + '…” não cabe na ficha. Peça para a pessoa encurtar.'); return s; };
    for (const [k, [x0, x1, y]] of Object.entries(LUGAR)) { const t = limpo(dados[k] || ''); if (t) p.drawText(t, { x: x0 + 1, y: y + 1, size: cabe(t, x1 - x0 - 2, 9.5), font: f, color: preto }); }
    for (const [k, v] of Object.entries(DATAS)) { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(dados[k] || ''); if (m) [m[3], m[2], m[1]].forEach((t, i) => { const [a, b] = v[i], s = 9.5; p.drawText(t, { x: (a + b - f.widthOfTextAtSize(t, s)) / 2, y: v[3] + 1, size: s, font: f, color: preto }); }); }
    rodape.forEach((l, i) => {
      const t = limpo(l), s = cabe(t, 380, 8.2), y = i ? 52.3 : 64.4; let x = (595.5 - f.widthOfTextAtSize(t, s)) / 2;
      p.drawText(t, { x, y, size: s, font: f, color: branco });
      for (const b of t.split(/(\s*\|\s*)/)) { const w = f.widthOfTextAtSize(b, s); if (/^www\.|@/.test(b)) p.drawLine({ start: { x, y: y - 1.2 }, end: { x: x + w, y: y - 1.2 }, thickness: 0.5, color: branco }); x += w; }
    });
    return new Blob([await doc.save()], { type: 'application/pdf' });
  };
})();
