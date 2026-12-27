'use strict';
// Recibos e relatório de auditoria em PDF. Tudo acontece no aparelho de quem abriu.
(() => {
  const PASTA = 'ficha/', script = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = PASTA + n; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Não consegui preparar o PDF. Confira a internet e tente de novo.')); }; document.head.append(s); });
  const LARG = 595.28, ALT = 841.89, M = 48;
  async function comecar() {
    if (!window.PDFLib) await script('pdf-lib.min.js'); if (!window.fontkit) await script('fontkit.min.js');
    const r = await fetch(PASTA + 'montserrat.ttf'); if (!r.ok) throw new Error('Não consegui preparar o PDF. Tente de novo.');
    const doc = await PDFLib.PDFDocument.create(); doc.registerFontkit(fontkit); const f = await doc.embedFont(await r.arrayBuffer()), tem = new Set(f.getCharacterSet());
    const limpo = t => [...String(t ?? '').normalize('NFC').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim()].map(c => tem.has(c.codePointAt(0)) ? c : '?').join('');
    const larg = (t, s) => f.widthOfTextAtSize(t, s);
    const quebrar = (t, max, s) => { const ls = []; let l = ''; for (let p of limpo(t).split(' ')) { while (larg(p, s) > max) { let i = p.length - 1; while (i > 1 && larg(p.slice(0, i), s) > max) i--; if (l) { ls.push(l); l = ''; } ls.push(p.slice(0, i)); p = p.slice(i); } const n = l ? l + ' ' + p : p; if (larg(n, s) > max) { ls.push(l); l = p; } else l = n; } if (l || !ls.length) ls.push(l); return ls; };
    return { doc, f, limpo, larg, quebrar, cor: (r, g, b) => PDFLib.rgb(r, g, b) };
  }
  const quando = t => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  const cpfBonito = c => /^\d{11}$/.test(c || '') ? c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : c || '';
  // Um recibo por página
  window.recibosEmPdf = async rs => {
    const { doc, f, quebrar, larg, cor } = await comecar(), preto = cor(0, 0, 0), cinza = cor(.35, .35, .3);
    for (const r of rs) {
      const p = doc.addPage([LARG, ALT]); let y = ALT - 80; const esc = (t, s, c = preto, x = M, w = LARG - 2 * M) => { for (const l of quebrar(t, w, s)) { p.drawText(l, { x, y, size: s, font: f, color: c }); y -= s * 1.6; } };
      esc('corpo rastreado', 13); y -= 24; esc('Recibo de per diem', 24); y -= 4; esc(Number(r.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), 20); y -= 14; esc(r.texto, 12.5); y -= 30;
      const cx = 280, ca = 112;
      if (r.tracos) { p.drawRectangle({ x: M, y: y - ca, width: cx, height: ca, borderColor: cor(.8, .8, .75), borderWidth: .7 }); for (const t of r.tracos) for (let i = 0; i < Math.max(2, t.length); i += 2) { if (t.length === 2) { p.drawCircle({ x: M + t[0] / 1000 * cx, y: y - t[1] / 1000 * ca, size: .9, color: preto }); break; } if (i + 3 < t.length) p.drawLine({ start: { x: M + t[i] / 1000 * cx, y: y - t[i + 1] / 1000 * ca }, end: { x: M + t[i + 2] / 1000 * cx, y: y - t[i + 3] / 1000 * ca }, thickness: 1.6, color: preto }); } }
      else if (!r.assinado_em) y += 20;
      y -= ca; p.drawLine({ start: { x: M, y }, end: { x: M + cx, y }, thickness: .8, color: preto }); y -= 18; esc(r.nome, 12); if (r.cpf) esc('CPF ' + cpfBonito(r.cpf), 11);
      y -= 12; esc(!r.assinado_em ? 'Ainda sem assinatura.' : r.como === 'link' ? 'Assinado pelo celular em ' + quando(r.assinado_em) + ', com link e código pessoais.' : 'Assinatura feita por fora (' + r.como + '), registrada em ' + quando(r.assinado_em) + '.', 10, cinza);
      if (r.conferencia) { y -= 4; esc('Código de conferência: ' + r.conferencia, 7.5, cinza); }
    }
    return new Blob([await doc.save()], { type: 'application/pdf' });
  };
  // Documento com seções: frases e tabelas que quebram de página sozinhas
  window.documentoEmPdf = async ({ titulo, sub, secoes, pe }) => {
    const { doc, f, quebrar, limpo, larg, cor } = await comecar(), preto = cor(0, 0, 0), cinza = cor(.35, .35, .3), util = LARG - 2 * M; let p, y;
    const nova = () => { p = doc.addPage([LARG, ALT]); y = ALT - M; }, cabe = a => { if (y - a < M + 26) { nova(); return true; } return false; };
    const esc = (t, s, c = preto) => { for (const l of quebrar(t, util, s)) { cabe(s * 1.45); y -= s * 1.2; p.drawText(l, { x: M, y, size: s, font: f, color: c }); y -= s * .3; } };
    nova(); esc('corpo rastreado', 11); y -= 8; esc(titulo, 22); esc(sub, 12); y -= 6;
    for (const s of secoes) {
      cabe(80); y -= 14; esc(s.titulo, 14); y -= 3; for (const t of s.p) esc(t, 9.5); if (!s.cab) continue;
      const tot = s.larg.reduce((a, b) => a + b, 0), ws = s.larg.map(w => w / tot * util), T = 8.2, H = T * 1.35;
      const linha = (cs, cab) => { const ls = cs.map((c, i) => quebrar(c, ws[i] - 8, T)); let ini = 0; const n = Math.max(...ls.map(l => l.length));
        while (ini < n) { let qt = Math.min(n - ini, Math.floor((y - M - 34) / H)); if (qt < 1 || (ini === 0 && qt < n && n < 40)) { nova(); if (!cab) linha(s.cab, true); qt = Math.min(n - ini, Math.floor((y - M - 34) / H)); }
          const a = qt * H + 6; if (cab) p.drawRectangle({ x: M, y: y - a, width: util, height: a, color: cor(.906, .898, .827) }); let x = M; ls.forEach((l, i) => { l.slice(ini, ini + qt).forEach((t, j) => p.drawText(t, { x: x + 4, y: y - 3 - H * (j + 1) + 3, size: T, font: f, color: preto })); x += ws[i]; }); y -= a; p.drawLine({ start: { x: M, y }, end: { x: M + util, y }, thickness: .4, color: cor(.75, .73, .65) }); ini += qt; } };
      cabe(50); linha(s.cab, true); for (const l of s.l) linha(l);
    }
    const ps = doc.getPages(); ps.forEach((g, i) => { const n = (i + 1) + ' de ' + ps.length; quebrar(pe, util - 60, 6.6).slice(0, 2).forEach((l, j) => g.drawText(l, { x: M, y: 32 - j * 9, size: 6.6, font: f, color: cinza })); g.drawText(n, { x: LARG - M - larg(n, 8), y: 32, size: 8, font: f, color: cinza }); });
    doc.setTitle(limpo(titulo + ' - ' + sub)); return new Blob([await doc.save()], { type: 'application/pdf' });
  };
})();
