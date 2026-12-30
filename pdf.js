// Gerador mínimo de PDF (A4, fontes padrão Helvetica), sem bibliotecas externas.
// Medidas em pontos, com a origem no canto superior esquerdo.
export const PAGE = { w: 595, h: 842 };

// Larguras oficiais da Helvetica (caracteres 32 a 126), em milésimos do tamanho da fonte.
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const EXTRA = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
const ENCODED = new Set(Object.values(EXTRA).map(c => String.fromCharCode(c)));
// Larguras dos símbolos acima (já codificados) e de alguns outros.
const SPECIAL = { '\x85': 1000, '\x91': 222, '\x92': 222, '\x93': 333, '\x94': 333, '\x95': 350, '\x96': 556, '\x97': 1000, '·': 278, 'º': 365, 'ª': 370, '°': 400 };

// Emojis e outros símbolos que a fonte não tem são retirados.
export function toWinAnsi(text) {
  let out = '';
  for (const ch of String(text).normalize('NFC')) {
    const code = ch.codePointAt(0);
    if (ENCODED.has(ch)) out += ch; // já convertido
    else if (EXTRA[ch]) out += String.fromCharCode(EXTRA[ch]);
    else if ((code >= 32 && code < 127) || (code >= 160 && code <= 255)) out += ch;
    else if (/\s/.test(ch)) out += ' ';
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

export function textWidth(text, size, bold) {
  const table = bold ? BOLD : REGULAR;
  let sum = 0;
  for (const ch of toWinAnsi(text)) {
    const base = ch.normalize('NFD').charCodeAt(0);
    sum += table[base - 32] ?? SPECIAL[ch] ?? 600;
  }
  return sum * size / 1000;
}

export function fitText(text, max, size, bold) {
  let t = toWinAnsi(text);
  if (textWidth(t, size, bold) <= max) return t;
  while (t && textWidth(t + '…', size, bold) > max) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

const num = n => Number(n.toFixed(2)).toString();
const color = (hex, op) => `${[1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ')} ${op}\n`;

export function createPdf(title) {
  const pages = [];
  let ops = null;
  const doc = {
    get pageCount() { return pages.length; },
    addPage() { ops = []; pages.push(ops); },
    onPage(i) { ops = pages[i]; },
    rect(x, y, w, h, fill) {
      ops.push(color(fill, 'rg') + `${num(x)} ${num(PAGE.h - y - h)} ${num(w)} ${num(h)} re f\n`);
    },
    line(x1, y1, x2, y2, stroke, width = 0.7) {
      ops.push(color(stroke, 'RG') + `${width} w ${num(x1)} ${num(PAGE.h - y1)} m ${num(x2)} ${num(PAGE.h - y2)} l S\n`);
    },
    circle(cx, cy, r, { fill, stroke }) {
      const k = r * 0.5523, y = PAGE.h - cy;
      const p = (...v) => v.map(num).join(' ');
      ops.push((fill ? color(fill, 'rg') : '') + (stroke ? color(stroke, 'RG') + '0.8 w ' : '') +
        `${p(cx + r, y)} m ${p(cx + r, y + k, cx + k, y + r, cx, y + r)} c ${p(cx - k, y + r, cx - r, y + k, cx - r, y)} c ` +
        `${p(cx - r, y - k, cx - k, y - r, cx, y - r)} c ${p(cx + k, y - r, cx + r, y - k, cx + r, y)} c ${fill && stroke ? 'B' : fill ? 'f' : 'S'}\n`);
    },
    // y é a linha de base do texto
    text(str, x, y, { size = 10, bold = false, fill = '#0f172a', align = 'left' } = {}) {
      const t = toWinAnsi(str);
      const w = align === 'left' ? 0 : textWidth(t, size, bold);
      const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ops.push(color(fill, 'rg') + `BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(left)} ${num(PAGE.h - y)} Td (${t.replace(/[\\()]/g, '\\$&')}) Tj ET\n`);
    },
    build() {
      const objs = [];
      const add = body => objs.push(body);
      const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
      const hexTitle = [...`\uFEFF${title}`].flatMap(c => c.split('')).map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
      add('<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) /ViewerPreferences << /DisplayDocTitle true >> >>');
      add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      add(`<< /Title <${hexTitle}> /Producer (Mega Virada Conferidor) >>`);
      pages.forEach((p, i) => {
        const content = p.join('');
        add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
        add(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
      });
      let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
      const offsets = objs.map((body, i) => {
        const at = out.length;
        out += `${i + 1} 0 obj\n${body}\nendobj\n`;
        return at;
      });
      const xref = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
        `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      // Todo caractere tem código até 255, então cada um ocupa exatamente um byte.
      return Uint8Array.from(out, c => c.charCodeAt(0));
    }
  };
  return doc;
}
