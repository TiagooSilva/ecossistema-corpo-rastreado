// Monta uma planilha .xlsx no próprio aparelho, sem mandar nada para fora e sem programa de terceiros.
'use strict';
const EST = { normal: 0, titulo: 1, bloco: 2, cab: 3, texto: 4, data: 5, valor: 6, negrito: 7, total: 8, alerta: 9, nota: 10 };
const crcTabela = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
function zip(arquivos) {
  const enc = new TextEncoder(), partes = [], indice = []; let pos = 0;
  const num = (...p) => { const b = new Uint8Array(p.reduce((s, [t]) => s + t, 0)), v = new DataView(b.buffer); let i = 0; for (const [t, n] of p) { t === 2 ? v.setUint16(i, n, true) : v.setUint32(i, n, true); i += t; } return b; };
  for (const [nome, texto] of arquivos) {
    const n = enc.encode(nome), d = enc.encode(texto); let c = ~0; for (const x of d) c = crcTabela[(c ^ x) & 255] ^ c >>> 8; c = ~c >>> 0;
    const meio = [[2, 20], [2, 2048], [2, 0], [2, 0], [2, 33], [4, c], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    partes.push(num([4, 0x04034b50], ...meio), n, d);
    indice.push(num([4, 0x02014b50], [2, 20], ...meio, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]), n); pos += 30 + n.length + d.length;
  }
  const tam = indice.reduce((s, x) => s + x.length, 0);
  return new Blob([...partes, ...indice, num([4, 0x06054b50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tam], [4, pos], [2, 0])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xmlTexto = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const coluna = i => String.fromCharCode(65 + i);
const diaExcel = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5);
// abas: [{ nome, larguras, linhas: [[celula]] }]. Célula: null, texto, ou { v, e: estilo, f: fórmula, junta: até qual coluna }
function planilhaXlsx(abas) {
  const folha = a => {
    const juntas = [], linhas = a.linhas.map((l, r) => '<row r="' + (r + 1) + '">' + l.map((c, i) => {
      if (c === null || c === undefined) return ''; if (typeof c !== 'object') c = { v: c };
      const ref = coluna(i) + (r + 1), s = ' s="' + (c.e || 0) + '"'; if (c.junta) juntas.push(ref + ':' + coluna(c.junta) + (r + 1));
      if (c.v === '' || c.v === null || c.v === undefined) return '<c r="' + ref + '"' + s + '/>';
      return typeof c.v === 'number' ? '<c r="' + ref + '"' + s + '>' + (c.f ? '<f>' + xmlTexto(c.f) + '</f>' : '') + '<v>' + c.v + '</v></c>' : '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xmlTexto(c.v) + '</t></is></c>';
    }).join('') + '</row>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>' + a.larguras.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + linhas + '</sheetData>' +
      (juntas.length ? '<mergeCells count="' + juntas.length + '">' + juntas.map(j => '<mergeCell ref="' + j + '"/>').join('') + '</mergeCells>' : '') + '<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>';
  };
  const fonte = (b, t, cor) => '<font>' + (b ? '<b/>' : '') + '<sz val="' + t + '"/>' + (cor ? '<color rgb="' + cor + '"/>' : '') + '<name val="Calibri"/></font>', cheio = c => '<fill><patternFill patternType="solid"><fgColor rgb="' + c + '"/></patternFill></fill>', lado = x => '<' + x + ' style="thin"><color rgb="FF000000"/></' + x + '>';
  const xf = (n, f, c, b, al = '') => '<xf numFmtId="' + n + '" fontId="' + f + '" fillId="' + c + '" borderId="' + b + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" ' + al + '/></xf>', quebra = 'wrapText="1"', centro = 'horizontal="center" wrapText="1"';
  const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00;[Red]\\-&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="4">' + fonte(0, 11) + fonte(1, 11) + fonte(1, 16) + fonte(0, 11, 'FF555555') + '</fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + cheio('FFFFE86B') + cheio('FFE7E5D3') + cheio('FFFFD2A6') + '</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + ['left', 'right', 'top', 'bottom'].map(lado).join('') + '<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">' +
    [xf(0, 0, 0, 0), xf(0, 2, 0, 0), xf(0, 1, 2, 1, centro), xf(0, 1, 3, 1, centro), xf(0, 0, 0, 1, quebra), xf(14, 0, 0, 1, 'horizontal="center"'), xf(164, 0, 0, 1), xf(0, 1, 0, 1, quebra), xf(164, 1, 3, 1), xf(0, 0, 4, 1, quebra), xf(0, 3, 0, 0)].join('') + '</cellXfs></styleSheet>';
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pac = 'http://schemas.openxmlformats.org/package/2006/', main = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([['[Content_Types].xml', cab + '<Types xmlns="' + pac + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + main + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + main + 'styles+xml"/>' + abas.map((a, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + main + 'worksheet+xml"/>').join('') + '</Types>'],
    ['_rels/.rels', cab + '<Relationships xmlns="' + pac + 'relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', cab + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + rel + '"><sheets>' + abas.map((a, i) => '<sheet name="' + xmlTexto(a.nome) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels', cab + '<Relationships xmlns="' + pac + 'relationships">' + abas.map((a, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (abas.length + 1) + '" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', estilos], ...abas.map((a, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', folha(a)])]);
}
