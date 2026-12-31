// Relatórios em PDF: jogos por grupo e bolão (participantes, cotas, pagamentos e jogos).
// Layout econômico: duas colunas, com vários grupos na mesma folha.
import { createPdf, fitText, textWidth, PAGE } from './pdf.js';
import { prizeValue, missingPrizes, pad2, comb, getDrawStatus, evaluateNumbers, sumPrizes, formatMoney, prizeParts, PRECO_JOGO_CENTAVOS } from './calc.js';

const M = 36;            // margem
const RIGHT = PAGE.w - M;
const BOTTOM = PAGE.h - 44;
const GAP = 20;          // entre as duas colunas
const COL_W = (RIGHT - M - GAP) / 2;
const GREEN = '#065f46', MUTED = '#475569', INK = '#0f172a', RULE = '#cbd5e1', AMBER = '#92400e';
const LINE = 17, NUM_X = 98, NUM_STEP = 16, PER_LINE = 7;
const many = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const countGames = tickets => tickets.reduce((a, t) => a + comb(t.numbers.length, 6), 0);

// drawn só deve vir se o sorteio já aconteceu.
function createReport({ hideDrawn = false, warning = '', title, contestTitle, dateText, drawn, generatedAt }) {
  const doc = createPdf(`${title} - ${contestTitle}`);
  const draw = getDrawStatus(drawn || []);
  const set = draw.complete ? new Set(draw.nums) : null;

  const rep = {
    y: 0, set, doc,
    page() {
      doc.addPage();
      doc.rect(0, 0, PAGE.w, 62, GREEN);
      doc.text(fitText(contestTitle, 300, 16, true), M, 28, { size: 16, bold: true, fill: '#ffffff' });
      if (dateText) doc.text(`Sorteio: ${dateText}`, M, 46, { size: 10, fill: '#d1fae5' });
      doc.text(fitText(title, 200, 14, true), RIGHT, 36, { size: 14, bold: true, fill: '#ffffff', align: 'right' });
      rep.y = 72;
      if (set && !hideDrawn && doc.pageCount === 1) {
        doc.text('Dezenas sorteadas:', M, rep.y + 12, { size: 10, bold: true });
        numbers(draw.nums, M + NUM_X, rep.y, null);
        rep.y += LINE + 4;
        if (warning) rep.note(warning, { fill: AMBER, bold: true });
      }
    },
    // Garante espaço para um bloco; se não couber, continua na próxima folha.
    need(height) { if (rep.y + height > BOTTOM) rep.page(); },
    heading(text, detail) {
      rep.need(22 + LINE);
      rep.y += 14;
      doc.text(fitText(text, 200, 12, true), M, rep.y, { size: 12, bold: true });
      if (detail) doc.text(detail, RIGHT, rep.y, { size: 9.5, fill: MUTED, align: 'right' });
      rep.y += 6;
      doc.line(M, rep.y, RIGHT, rep.y, GREEN);
    },
    note(text, { fill = MUTED, bold = false } = {}) {
      rep.need(14);
      rep.y += 11;
      doc.text(fitText(text, RIGHT - M, 10, bold), M, rep.y, { size: 10, fill, bold });
      rep.y += 3;
    },
    // Duas colunas, lidas da esquerda para a direita; a linha tem a altura do item mais alto.
    grid(items, heightOf, drawItem) {
      for (let i = 0; i < items.length; i += 2) {
        const pair = items.slice(i, i + 2);
        const h = Math.max(...pair.map(heightOf));
        rep.need(h);
        pair.forEach((item, k) => drawItem(item, i + k, M + k * (COL_W + GAP), rep.y));
        rep.y += h;
        pair.forEach((_, k) => { const x = M + k * (COL_W + GAP); doc.line(x, rep.y, x + COL_W, rep.y, RULE, 0.4); });
      }
    },
    games(tickets) {
      rep.grid(tickets, t => Math.ceil(t.numbers.length / PER_LINE) * LINE, (t, i, x, y) => {
        doc.text(String(i + 1), x + 13, y + 12, { size: 8.5, fill: MUTED, align: 'right' });
        doc.text(fitText(t.label, NUM_X - 21, 9.5, false), x + 18, y + 12, { size: 9.5 });
        numbers(t.numbers, x + NUM_X, y, set);
        if (!set) return;
        const e = evaluateNumbers(t.numbers, set);
        doc.text(many(e.hitsCount, 'acerto', 'acertos'), x + COL_W, y + 12, { size: 8.5, bold: e.isAwarded, align: 'right', fill: e.isAwarded ? GREEN : MUTED });
      });
    },
    numbers,
    finish() {
      for (let i = 0; i < doc.pageCount; i++) {
        doc.onPage(i);
        doc.text('Lista para conferência. O comprovante da aposta é o recibo da lotérica.', M, PAGE.h - 26, { size: 8, fill: MUTED });
        doc.text(`Gerado em ${generatedAt} · Página ${i + 1} de ${doc.pageCount}`, RIGHT, PAGE.h - 26, { size: 8, fill: MUTED, align: 'right' });
      }
      return doc.build();
    }
  };
  // Só os acertos ganham círculo, para economizar tinta e destacar.
  function numbers(nums, x, top, hits) {
    nums.forEach((n, i) => {
      const cx = x + 7 + (i % PER_LINE) * NUM_STEP;
      const base = top + 12 + Math.floor(i / PER_LINE) * LINE;
      const hit = hits && hits.has(n);
      if (hit) doc.circle(cx, base - 3.5, 7.4, { fill: GREEN });
      doc.text(pad2(n), cx, base, { size: 10, bold: true, align: 'center', fill: hit ? '#ffffff' : INK });
    });
  }
  rep.page();
  return rep;
}

// sections: [{ label, tickets: [{ label, numbers }] }]; separate: cada grupo em uma folha nova.
export function buildReport({ sections, separate = false, ...info }) {
  const rep = createReport({ title: 'Jogos por grupo', ...info });
  sections.forEach(({ label, tickets }, i) => {
    if (separate && i > 0) rep.page();
    const games = countGames(tickets);
    rep.heading(`Grupo ${label}`, `${many(tickets.length, 'cartão', 'cartões')} · ${many(games, 'jogo simples', 'jogos simples')} · ${formatMoney(games * PRECO_JOGO_CENTAVOS)}`);
    if (rep.set) {
      const won = prizeParts(sumPrizes(tickets.map(t => evaluateNumbers(t.numbers, rep.set)))).join(' + ');
      rep.note(won ? `Premiação: ${won}` : 'Sem prêmio.', won ? { fill: AMBER, bold: true } : {});
      rep.y += 3;
    }
    rep.games(tickets);
    rep.y += 8;
  });
  return rep.finish();
}

// sum: resultado de poolSummary; showPaid: mostrar quem pagou e os totais recebidos.
export function buildPoolReport({ label, tickets, sum, showPaid, ...info }) {
  const rep = createReport({ title: `Bolão ${label}`, ...info });
  const { doc } = rep;
  const prize = rep.set && sum.hasPrize;
  // Se só quem pagou recebe, a coluna "Recebe" revelaria quem não pagou: sem showPaid, ela sai para todos.
  const revealing = !showPaid && sum.rows.some(r => !r.shareCents);
  const shares = prize && sum.prizeCents > 0 && !revealing;

  rep.note([`Total ${formatMoney(sum.costCents)}`, many(sum.quotas, 'cota', 'cotas'),
    ...(showPaid ? [`Pago ${formatMoney(sum.paidCents)}`, `A receber ${formatMoney(sum.costCents - sum.paidCents)}`] : [])].join(' · '), { fill: INK, bold: true });
  if (rep.set) {
    rep.note(prize ? `Premiação: ${prizeParts(sum.won).join(' + ')}${sum.prizeCents == null ? ', valor pendente de confirmação' : `, ${formatMoney(sum.prizeCents)}`}` : 'Nenhum prêmio neste concurso.',
      prize ? { fill: AMBER, bold: true } : {});
  }

  rep.y += 4;
  rep.heading(`Participantes (${sum.rows.length})`);
  rep.grid(sum.rows, () => shares ? LINE + 12 : LINE, (r, i, x, y) => {
    let edge = x + COL_W;
    const put = (text, width, style = {}) => { doc.text(text, edge, y + 12, { size: 9.5, align: 'right', ...style }); edge -= width; };
    if (showPaid) put(r.paid ? 'Pagou' : 'A pagar', 42, { bold: true, fill: r.paid ? GREEN : AMBER });
    const owes = formatMoney(r.owesCents);
    put(owes, textWidth(owes, 9.5) + 8);
    const quotas = many(r.quotas, 'cota', 'cotas');
    put(quotas, textWidth(quotas, 9.5) + 6, { fill: MUTED });
    doc.text(String(i + 1), x + 13, y + 12, { size: 8.5, fill: MUTED, align: 'right' });
    doc.text(fitText(r.name, edge - x - 18, 9.5, true), x + 18, y + 12, { size: 9.5, bold: true });
    if (shares && r.shareCents) doc.text(`Recebe ${formatMoney(r.shareCents)}`, x + 18, y + 24, { size: 9.5, bold: true, fill: GREEN });
    else if (shares) doc.text('Sem direito ao prêmio (não pagou)', x + 18, y + 24, { size: 9, fill: MUTED });
  });

  rep.y += 8;
  if (tickets.length) {
    rep.heading(`Jogos (${tickets.length})`, many(countGames(tickets), 'jogo simples', 'jogos simples'));
    rep.games(tickets);
  } else rep.note('Os jogos ainda não foram cadastrados.');
  return rep.finish();
}

// Resultado do bolão: dezenas sorteadas, prêmio por jogador e acertos por cartão.
export function buildResultReport({ label, tickets, sum, prizes, ...info }) {
  const rep = createReport({ title: `Resultado do bolão ${label}`, hideDrawn: true, ...info });
  const { doc, set } = rep;
  const cards = tickets.map(t => ({ ...t, e: evaluateNumbers(t.numbers, set) }));
  const order = e => e.megas * 1e8 + e.quinas * 1e4 + e.quadras;
  cards.sort((a, b) => b.e.hitsCount - a.e.hitsCount || order(b.e) - order(a.e) || a.createdAt - b.createdAt);

  if (info.warning) rep.note(info.warning, { fill: AMBER, bold: true });

  const missing = missingPrizes(sum.won, prizes);

  // Dezenas sorteadas em destaque
  rep.y += 8;
  doc.text('Dezenas sorteadas', M, rep.y + 19, { size: 12, bold: true });
  [...set].sort((a, b) => a - b).forEach((n, i) => {
    const cx = M + 145 + i * 38;
    doc.circle(cx, rep.y + 15, 14.5, { fill: GREEN });
    doc.text(pad2(n), cx, rep.y + 20, { size: 14, bold: true, align: 'center', fill: '#ffffff' });
  });
  rep.y += 38;

  // Resumo do prêmio
  rep.heading('Prêmio do bolão', `${many(tickets.length, 'cartão', 'cartões')} · ${many(sum.quotas, 'cota', 'cotas')}`);
  if (!sum.hasPrize) rep.note('Nenhum cartão com 4 ou mais acertos.');
  else {
    [[6, 'megas', 'Sena (6 acertos)'], [5, 'quinas', 'Quina (5 acertos)'], [4, 'quadras', 'Quadra (4 acertos)']].forEach(([f, key, nome]) => {
      const qtd = sum.won[key];
      if (!qtd) return;
      rep.need(LINE);
      const known = prizes[f] != null;
      doc.text(nome, M, rep.y + 12, { size: 10 });
      doc.text(known ? `${qtd} x ${formatMoney(prizes[f])}` : `${qtd} x valor pendente`, M + 300, rep.y + 12, { size: 10, fill: MUTED, align: 'right' });
      doc.text(known ? formatMoney(qtd * prizes[f]) : 'pendente', RIGHT, rep.y + 12, { size: 10, align: 'right' });
      rep.y += LINE;
      doc.line(M, rep.y, RIGHT, rep.y, RULE, 0.4);
    });
    doc.text('Total do bolão', M, rep.y + 15, { size: 12, bold: true });
    doc.text(sum.prizeCents == null ? 'Pendente de confirmação' : formatMoney(sum.prizeCents), RIGHT, rep.y + 15, { size: 13, bold: true, align: 'right', fill: missing ? AMBER : GREEN });
    rep.y += 22;
    if (missing) {
      rep.note(`Valor pendente de confirmação: falta a Caixa divulgar os ganhadores e o valor ${missing}.`, { fill: AMBER, bold: true });
      rep.note('Gere este PDF de novo depois da divulgação para ver o valor de cada jogador.');
    }
  }

  // Valor por jogador
  rep.y += 6;
  rep.heading(`Valor por jogador (${sum.rows.length})`);
  rep.grid(sum.rows, () => LINE, (r, i, x, y) => {
    const value = !sum.hasPrize ? formatMoney(0) : sum.prizeCents == null ? 'pendente' : r.shareCents ? formatMoney(r.shareCents) : 'sem direito';
    doc.text(value, x + COL_W, y + 12, { size: 10, bold: true, align: 'right', fill: r.shareCents ? GREEN : MUTED });
    const edge = x + COL_W - textWidth(value, 10, true) - 10;
    const quotas = many(r.quotas, 'cota', 'cotas');
    doc.text(quotas, edge, y + 12, { size: 9, fill: MUTED, align: 'right' });
    doc.text(String(i + 1), x + 13, y + 12, { size: 8.5, fill: MUTED, align: 'right' });
    doc.text(fitText(r.name, edge - textWidth(quotas, 9) - 6 - x - 18, 10, true), x + 18, y + 12, { size: 10, bold: true });
  });

  // Acertos por cartão
  rep.y += 6;
  rep.heading(`Cartões jogados (${cards.length})`, 'do maior para o menor número de acertos');
  rep.grid(cards, t => Math.ceil(t.numbers.length / PER_LINE) * LINE + (t.e.isAwarded ? 13 : 0), (t, i, x, y) => {
    doc.text(String(i + 1), x + 13, y + 12, { size: 8.5, fill: MUTED, align: 'right' });
    doc.text(fitText(t.label, NUM_X - 21, 9.5, t.e.isAwarded), x + 18, y + 12, { size: 9.5, bold: t.e.isAwarded });
    rep.numbers(t.numbers, x + NUM_X, y, set);
    doc.text(many(t.e.hitsCount, 'acerto', 'acertos'), x + COL_W, y + 12, { size: 8.5, bold: t.e.isAwarded, align: 'right', fill: t.e.isAwarded ? GREEN : MUTED });
    if (!t.e.isAwarded) return;
    const value = prizeValue(t.e, prizes);
    doc.text(`${prizeParts(t.e).join(' + ')}: ${value == null ? 'valor pendente de confirmação' : formatMoney(value)}`, x + 18, y + Math.ceil(t.numbers.length / PER_LINE) * LINE + 8, { size: 9.5, bold: true, fill: AMBER });
  });
  return rep.finish();
}
