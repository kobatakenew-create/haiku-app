import assert from "node:assert/strict";
import test from "node:test";
import { buildSharedMeetingPrintHtml } from "../../src/utils/sharedMeetingPrint.js";

const meeting = { name: "冬の句会", date: "2026-12-05", theme: "外" };
const slots = (count) => Array.from({ length: count }, (_, index) => ({
  number: index + 1, text: `句${index + 1}`,
}));

for (const [count, pages] of [[0, 1], [35, 1], [70, 1], [71, 2], [141, 3]]) {
  test(`${count}句をA3横の${pages}枚へ割り付ける`, () => {
    const html = buildSharedMeetingPrintHtml({ meeting, slots: slots(count) });
    assert.match(html, /size: A3 landscape/);
    const sheets = [...html.matchAll(/<section class="sheet">(.*?)<\/section>/gs)];
    assert.equal(sheets.length, pages);
    for (const [index, sheet] of sheets.entries()) {
      const numbers = [...sheet[1].matchAll(/class="number">(\d+)/g)].map((match) => Number(match[1]));
      assert.deepEqual(numbers, Array.from({ length: 70 }, (_, position) => index * 70 + position + 1));
      assert.match(sheet[1], /<aside><span>冬の句会<\/span><span>兼題「外」<\/span><span class="date">2026年12月5日/);
    }
  });
}

test("取り消し位置は空欄のままにし、作者を印刷しない", () => {
  const html = buildSharedMeetingPrintHtml({
    meeting,
    slots: [{ number: 1, text: null, author: "作者名" }, { number: 2, text: "<句>" }],
  });
  assert.match(html, /"number">1<\/div><div><\/div><div class="poem"><\/div>/);
  assert.match(html, /"number">2<\/div><div><\/div><div class="poem">&lt;句&gt;<\/div>/);
  assert.doesNotMatch(html, /作者名/);
});
