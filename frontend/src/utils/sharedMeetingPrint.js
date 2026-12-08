import { escapeHtml } from "./meetingPdf.js";

const COLUMNS = 35;
const SLOTS_PER_PAGE = COLUMNS * 2;

function row(start, poems) {
  const columns = Array.from({ length: COLUMNS }, (_, index) => {
    const number = start + index;
    return '<div class="column"><div class="number">' + number +
      '</div><div></div><div class="poem">' + escapeHtml(poems.get(number) ?? "") +
      '</div><div></div></div>';
  });
  return '<div class="row"><div class="column labels"><div></div><div>選</div>' +
    '<div>句</div><div>作</div></div>' + columns.join("") + '</div>';
}

export function buildSharedMeetingPrintHtml({ meeting, slots }) {
  const poems = new Map(slots.map(({ number, text }) => [number, text]));
  const pageCount = Math.max(1, Math.ceil((slots.at(-1)?.number ?? 0) / SLOTS_PER_PAGE));
  const [year, month, day] = meeting.date.split("-").map(Number);
  const heading = '<aside><span>' + escapeHtml(meeting.name) + '</span>' +
    (meeting.theme ? '<span>兼題「' + escapeHtml(meeting.theme) + '」</span>' : "") +
    '<span class="date">' + year + '年' + month + '月' + day + '日</span></aside>';
  const sheets = Array.from({ length: pageCount }, (_, index) => {
    const first = index * SLOTS_PER_PAGE + 1;
    return '<section class="sheet">' + heading + '<div class="rows">' +
      row(first, poems) + row(first + COLUMNS, poems) + '</div></section>';
  });

  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
  <title>${escapeHtml(meeting.name)}</title><style>
    @page { size: A3 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #000; background: #fff;
      font-family: "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif; }
    .sheet { display: flex; flex-direction: row-reverse; width: 400mm; height: 276mm;
      margin: 8mm auto; break-after: page; }
    .sheet:last-child { break-after: auto; }
    aside { width: 16mm; writing-mode: vertical-rl; display: flex; align-items: center;
      gap: 8mm; padding-top: 3mm; font-size: 12pt; }
    .date { text-orientation: upright; }
    .rows { flex: 1; min-width: 0; border-top: 0.2mm solid; border-right: 0.2mm solid; }
    .row { display: grid; direction: rtl; grid-template-columns: repeat(36, minmax(0, 1fr));
      height: 138mm; }
    .column { direction: ltr; display: grid; grid-template-rows: 6mm 14mm 110mm 8mm;
      border-left: 0.2mm solid; text-align: center; }
    .column > div { border-bottom: 0.2mm solid; display: grid; place-items: center; min-height: 0; }
    .number { font-size: 10pt; }
    .column .poem { display: block; writing-mode: vertical-rl; text-orientation: mixed; text-align: start;
      padding: 3mm 2mm 0 0; font-size: 14pt; font-weight: 500; line-height: 1.5; }
    .toolbar { padding: 12px; }
    @media print { .toolbar { display: none; } .sheet { margin: 0; } }
  </style></head><body>
  <div class="toolbar"><button type="button" id="print">PDF保存・印刷</button></div>
  <main>${sheets.join("")}</main></body></html>`;
}

export function showSharedMeetingPrint(printWindow, sheet) {
  printWindow.document.open();
  printWindow.document.write(buildSharedMeetingPrintHtml(sheet));
  printWindow.document.close();
  printWindow.document.getElementById("print").addEventListener("click", async () => {
    await printWindow.document.fonts.ready;
    if (!printWindow.closed) printWindow.print();
  });
}
