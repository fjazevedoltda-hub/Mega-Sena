// Relatório em PDF: jogos de um concurso, separados por grupo.
import { createPdf, fitText, toWinAnsi, PAGE } from './pdf.js';
import { pad2, comb, getDrawStatus, evaluateNumbers, formatMoney, PRECO_JOGO_CENTAVOS } from './calc.js';

const M = 40;            // margem
const RIGHT = PAGE.w - M;
const BOTTOM = PAGE.h - 56;
const GREEN = '#065f46', MUTED = '#475569', INK = '#0f172a', RULE = '#cbd5e1';
const NAME_X = M + 26, NAME_W = 118, BALL_X = 198, STEP = 25, R = 10.5, ROW = 27;
const many = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

// sections: [{ label, tickets: [{ label, numbers }] }]; drawn só deve vir se o sorteio já aconteceu.
export function buildReport({ contestTitle, dateText, sections, drawn, generatedAt }) {
  const doc = createPdf(`Jogos por grupo - ${contestTitle}`);
  const draw = getDrawStatus(drawn || []);
  const set = draw.complete ? new Set(draw.nums) : null;
  const perLine = Math.floor(((set ? RIGHT - 62 : RIGHT) - BALL_X) / STEP);
  let y = 0;

  const pageHeader = (label, continued) => {
    doc.addPage();
    doc.rect(0, 0, PAGE.w, 62, GREEN);
    doc.text(contestTitle, M, 28, { size: 16, bold: true, fill: '#ffffff' });
    doc.text(dateText ? `Sorteio: ${dateText}` : 'Jogos por grupo', M, 46, { size: 10, fill: '#d1fae5' });
    y = 92;
    doc.text(fitText(`Grupo ${toWinAnsi(label)}${continued ? ' (continuação)' : ''}`, RIGHT - M, 18, true), M, y, { size: 18, bold: true, fill: GREEN });
    y += 18;
  };
  const balls = (numbers, x, top, per) => numbers.forEach((n, i) => {
    const cx = x + R + (i % per) * STEP;
    const cy = top + ROW / 2 + Math.floor(i / per) * ROW;
    const hit = set && set.has(n);
    doc.circle(cx, cy, R, hit ? { fill: GREEN, stroke: GREEN } : { stroke: MUTED });
    doc.text(pad2(n), cx, cy + 3.6, { size: 10, bold: true, align: 'center', fill: hit ? '#ffffff' : INK });
  });

  sections.forEach(({ label, tickets }) => {
    pageHeader(label, false);
    const games = tickets.reduce((a, t) => a + comb(t.numbers.length, 6), 0);
    doc.text(`${many(tickets.length, 'cartão', 'cartões')} · ${many(games, 'jogo simples', 'jogos simples')} · ${formatMoney(games * PRECO_JOGO_CENTAVOS)}`, M, y, { size: 10.5, fill: MUTED });
    y += 14;
    if (set) {
      doc.text('Dezenas sorteadas:', M, y + 17, { size: 10.5, bold: true });
      balls(draw.nums, BALL_X, y, 6);
      y += ROW + 8;
    }
    doc.line(M, y, RIGHT, y, GREEN, 1.2);

    tickets.forEach((t, i) => {
      const height = Math.ceil(t.numbers.length / perLine) * ROW + 8;
      if (y + height > BOTTOM) {
        pageHeader(label, true);
        doc.line(M, y, RIGHT, y, GREEN, 1.2);
      }
      const base = y + 4 + ROW / 2 + 3.6;
      doc.text(String(i + 1), M + 16, base, { size: 10, fill: MUTED, align: 'right' });
      doc.text(fitText(t.label, NAME_W, 10.5, true), NAME_X, base, { size: 10.5, bold: true });
      balls(t.numbers, BALL_X, y + 4, perLine);
      if (set) {
        const e = evaluateNumbers(t.numbers, set);
        doc.text(many(e.hitsCount, 'acerto', 'acertos'), RIGHT, base - (e.isAwarded ? 5 : 0), { size: 10, bold: e.isAwarded, align: 'right', fill: e.isAwarded ? GREEN : MUTED });
        if (e.isAwarded) doc.text('PREMIADO', RIGHT, base + 7, { size: 8, bold: true, align: 'right', fill: GREEN });
      }
      y += height;
      doc.line(M, y, RIGHT, y, RULE);
    });
  });

  for (let i = 0; i < doc.pageCount; i++) {
    doc.onPage(i);
    doc.text('Lista para conferência. O comprovante da aposta é o recibo da lotérica.', M, PAGE.h - 32, { size: 8.5, fill: MUTED });
    doc.text(`Gerado em ${generatedAt} · Página ${i + 1} de ${doc.pageCount}`, RIGHT, PAGE.h - 32, { size: 8.5, fill: MUTED, align: 'right' });
  }
  return doc.build();
}
