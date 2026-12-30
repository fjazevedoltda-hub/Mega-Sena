// Relatórios em PDF: jogos por grupo e bolão (participantes, cotas, pagamentos e jogos).
import { createPdf, fitText, PAGE } from './pdf.js';
import { pad2, comb, getDrawStatus, evaluateNumbers, formatMoney, prizeParts, PRECO_JOGO_CENTAVOS } from './calc.js';

const M = 40;            // margem
const RIGHT = PAGE.w - M;
const BOTTOM = PAGE.h - 56;
const GREEN = '#065f46', MUTED = '#475569', INK = '#0f172a', RULE = '#cbd5e1', AMBER = '#92400e';
const NAME_X = M + 26, NAME_W = 118, BALL_X = 198, STEP = 25, R = 10.5, ROW = 27;
const many = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const countGames = tickets => tickets.reduce((a, t) => a + comb(t.numbers.length, 6), 0);

// drawn só deve vir se o sorteio já aconteceu.
function createReport({ docTitle, contestTitle, dateText, drawn, generatedAt }) {
  const doc = createPdf(docTitle);
  const draw = getDrawStatus(drawn || []);
  const set = draw.complete ? new Set(draw.nums) : null;
  const perLine = Math.floor(((set ? RIGHT - 62 : RIGHT) - BALL_X) / STEP);

  const rep = {
    y: 0,
    set,
    header(title, continued) {
      doc.addPage();
      doc.rect(0, 0, PAGE.w, 62, GREEN);
      doc.text(contestTitle, M, 28, { size: 16, bold: true, fill: '#ffffff' });
      if (dateText) doc.text(`Sorteio: ${dateText}`, M, 46, { size: 10, fill: '#d1fae5' });
      const extra = continued ? ' (continuação)' : '';
      doc.text(fitText(title, RIGHT - M - (continued ? 125 : 0), 18, true) + extra, M, 92, { size: 18, bold: true, fill: GREEN });
      rep.y = 110;
    },
    note(text, fill = MUTED, bold = false) {
      doc.text(fitText(text, RIGHT - M, 10.5, bold), M, rep.y, { size: 10.5, fill, bold });
      rep.y += 16;
    },
    rule() { doc.line(M, rep.y, RIGHT, rep.y, GREEN, 1.2); },
    // Desenha linhas de tabela, abrindo página nova (com o mesmo título) quando não couber.
    rows(items, title, heightOf, drawRow, columns = () => {}) {
      const start = () => { columns(); rep.rule(); };
      if (items.length && rep.y + 24 + heightOf(items[0]) > BOTTOM) rep.header(title, true);
      start();
      items.forEach((item, i) => {
        const h = heightOf(item);
        if (rep.y + h > BOTTOM) { rep.header(title, true); start(); }
        drawRow(item, i, rep.y);
        rep.y += h;
        doc.line(M, rep.y, RIGHT, rep.y, RULE);
      });
    },
    drawnLine() {
      if (!set) return;
      doc.text('Dezenas sorteadas:', M, rep.y + 15, { size: 10.5, bold: true });
      balls(draw.nums, rep.y - 2, 6);
      rep.y += ROW + 14;
    },
    games(tickets, title) {
      rep.rows(tickets, title, t => Math.ceil(t.numbers.length / perLine) * ROW + 8, (t, i, y) => {
        const base = y + 4 + ROW / 2 + 3.6;
        doc.text(String(i + 1), M + 16, base, { size: 10, fill: MUTED, align: 'right' });
        doc.text(fitText(t.label, NAME_W, 10.5, true), NAME_X, base, { size: 10.5, bold: true });
        balls(t.numbers, y + 4, perLine);
        if (!set) return;
        const e = evaluateNumbers(t.numbers, set);
        doc.text(many(e.hitsCount, 'acerto', 'acertos'), RIGHT, base - (e.isAwarded ? 5 : 0), { size: 10, bold: e.isAwarded, align: 'right', fill: e.isAwarded ? GREEN : MUTED });
        if (e.isAwarded) doc.text('PREMIADO', RIGHT, base + 7, { size: 8, bold: true, align: 'right', fill: GREEN });
      });
    },
    finish() {
      for (let i = 0; i < doc.pageCount; i++) {
        doc.onPage(i);
        doc.text('Lista para conferência. O comprovante da aposta é o recibo da lotérica.', M, PAGE.h - 32, { size: 8.5, fill: MUTED });
        doc.text(`Gerado em ${generatedAt} · Página ${i + 1} de ${doc.pageCount}`, RIGHT, PAGE.h - 32, { size: 8.5, fill: MUTED, align: 'right' });
      }
      return doc.build();
    },
    doc
  };
  function balls(numbers, top, per) {
    numbers.forEach((n, i) => {
      const cx = BALL_X + R + (i % per) * STEP;
      const cy = top + ROW / 2 + Math.floor(i / per) * ROW;
      const hit = set && set.has(n);
      doc.circle(cx, cy, R, hit ? { fill: GREEN, stroke: GREEN } : { stroke: MUTED });
      doc.text(pad2(n), cx, cy + 3.6, { size: 10, bold: true, align: 'center', fill: hit ? '#ffffff' : INK });
    });
  }
  return rep;
}

// sections: [{ label, tickets: [{ label, numbers }] }]
export function buildReport({ sections, ...info }) {
  const rep = createReport({ docTitle: `Jogos por grupo - ${info.contestTitle}`, ...info });
  sections.forEach(({ label, tickets }) => {
    const title = `Grupo ${label}`;
    const games = countGames(tickets);
    rep.header(title);
    rep.note(`${many(tickets.length, 'cartão', 'cartões')} · ${many(games, 'jogo simples', 'jogos simples')} · ${formatMoney(games * PRECO_JOGO_CENTAVOS)}`);
    rep.drawnLine();
    rep.games(tickets, title);
  });
  return rep.finish();
}

// sum: resultado de poolSummary; showPaid: mostrar quem pagou e os totais recebidos.
export function buildPoolReport({ label, tickets, sum, showPaid, ...info }) {
  const title = `Bolão ${label}`;
  const rep = createReport({ docTitle: `${title} - ${info.contestTitle}`, ...info });
  const { doc } = rep;
  const prize = rep.set && sum.hasPrize;
  const shares = prize && sum.prizeCents > 0;

  rep.header(title);
  rep.note(`${many(sum.rows.length, 'participante', 'participantes')} · ${many(sum.quotas, 'cota', 'cotas')} · ${many(tickets.length, 'cartão', 'cartões')} · Total ${formatMoney(sum.costCents)}`, INK, true);
  if (showPaid) rep.note(`Pago: ${formatMoney(sum.paidCents)} · A receber: ${formatMoney(sum.costCents - sum.paidCents)}`);
  rep.drawnLine();
  if (rep.set) {
    rep.note(prize ? `Prêmio: ${prizeParts(sum.won).join(' + ')}${sum.prizeCents == null ? ', valor a confirmar' : `, ${formatMoney(sum.prizeCents)}`}` : 'Nenhum prêmio neste concurso.', prize ? AMBER : MUTED, true);
  }

  // Colunas da direita para a esquerda; só entram as que têm conteúdo.
  const cols = [];
  let x = RIGHT;
  const col = (name, width, value) => { cols.push({ name, x, value }); x -= width; };
  if (shares) col('Recebe', 105, r => [formatMoney(r.shareCents), { bold: true, fill: GREEN }]);
  if (showPaid) col('Situação', 75, r => [r.paid ? 'Pagou' : 'A pagar', { bold: true, fill: r.paid ? GREEN : AMBER }]);
  col('Valor', 85, r => [formatMoney(r.owesCents), {}]);
  col('Cotas', 45, r => [String(r.quotas), {}]);

  rep.y += 12;
  doc.text('Participantes', M, rep.y, { size: 13, bold: true });
  rep.y += 8;
  rep.rows(sum.rows, title, () => 22, (r, i, y) => {
    const base = y + 14.5;
    doc.text(String(i + 1), M + 16, base, { size: 10, fill: MUTED, align: 'right' });
    doc.text(fitText(r.name, x - NAME_X, 10.5, true), NAME_X, base, { size: 10.5, bold: true });
    cols.forEach(c => { const [t, style] = c.value(r); doc.text(t, c.x, base, { size: 10.5, align: 'right', ...style }); });
  }, () => {
    rep.y += 10;
    cols.forEach(c => doc.text(c.name, c.x, rep.y, { size: 9, fill: MUTED, align: 'right' }));
    doc.text('Nome', NAME_X, rep.y, { size: 9, fill: MUTED });
    rep.y += 6;
  });

  if (rep.y + 80 > BOTTOM) rep.header(title, true);
  else rep.y += 28;
  doc.text(`Jogos do bolão (${many(countGames(tickets), 'jogo simples', 'jogos simples')})`, M, rep.y, { size: 13, bold: true });
  rep.y += 10;
  rep.games(tickets, title);
  return rep.finish();
}
