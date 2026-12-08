import { test, expect } from "@playwright/test";
import { buildSharedMeetingPrintHtml } from "../../src/utils/sharedMeetingPrint.js";

test("選句表の20文字の本文70句が拡大後も上下35枠の内側に収まる", async ({ page }, testInfo) => {
  const samples = [
    "春の海ひねもすのたりのたりかな",
    "冬の月「遠い山路」雪の音、風。",
    "一二三四五六七八九十１２３４５６７８９０",
    "𠮷野山春の霞に鐘の音",
  ];
  const slots = Array.from({ length: 70 }, (_, index) => ({
    number: index + 1,
    text: Array.from(samples[index % samples.length].repeat(2)).slice(0, 20).join(""),
  }));
  await page.setContent(buildSharedMeetingPrintHtml({
    meeting: { name: "冬の句会", date: "2026-12-05", theme: "外" }, slots,
  }));
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.fonts.ready);

  await expect(page.locator(".sheet")).toHaveCount(1);
  await expect(page.locator(".row")).toHaveCount(2);
  for (const row of await page.locator(".row").all()) {
    await expect(row.locator(".poem")).toHaveCount(35);
  }
  await expect(page.locator(".poem")).toHaveText(slots.map(({ text }) => text));
  await expect(page.locator(".number")).toHaveText(slots.map(({ number }) => String(number)));

  const measurements = await page.locator(".poem").evaluateAll((poems) => poems.map((poem) => {
    const cell = poem.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(poem);
    const text = range.getBoundingClientRect();
    const style = getComputedStyle(poem);
    return {
      number: poem.parentElement.querySelector(".number").textContent,
      fontSize: parseFloat(style.fontSize), fontWeight: style.fontWeight,
      fontFamily: style.fontFamily, writingMode: style.writingMode,
      cell: { left: cell.left, right: cell.right, top: cell.top, bottom: cell.bottom },
      text: { left: text.left, right: text.right, top: text.top, bottom: text.bottom },
      horizontalOverflow: poem.scrollWidth - poem.clientWidth,
      verticalOverflow: poem.scrollHeight - poem.clientHeight,
    };
  }));
  for (const measurement of measurements) {
    const { cell, text } = measurement;
    expect(measurement.fontSize).toBeCloseTo(14 * 96 / 72, 3);
    expect(measurement.fontWeight).toBe("500");
    expect(measurement.fontFamily).toBe('"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif');
    expect(measurement.writingMode).toBe("vertical-rl");
    expect(text.left, `第${measurement.number}句の左端`).toBeGreaterThanOrEqual(cell.left);
    expect(text.right, `第${measurement.number}句の右端`).toBeLessThanOrEqual(cell.right);
    expect(text.top, `第${measurement.number}句の上端`).toBeGreaterThanOrEqual(cell.top);
    expect(text.bottom, `第${measurement.number}句の下端`).toBeLessThanOrEqual(cell.bottom);
    expect(measurement.horizontalOverflow).toBeLessThanOrEqual(1);
    expect(measurement.verticalOverflow).toBeLessThanOrEqual(1);
  }
  await expect(page.locator(".number").first()).toHaveCSS("font-size", "13.3333px");
  await expect(page.locator("aside")).toHaveCSS("font-size", "16px");
  await expect(page.locator(".labels").first()).toHaveText("選句作");
  const pdf = await page.pdf({ preferCSSPageSize: true, path: testInfo.outputPath("a3-70-poems-proof.pdf") });
  expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(pdf.toString("latin1")).toMatch(/\/MediaBox\s*\[0 0 119\d(?:\.\d+)? 84\d(?:\.\d+)?\]/);
});

test("ログアウトのすぐ上にあるボタンで句会を作成できる", async ({ page }) => {
  const meetings = [{ id: 1, name: "冬の句会", date: "2026-12-05", theme: "外" }];
  const newMeeting = { name: "春の句会", date: "2027-03-15", theme: "風" };
  await page.route("**/api/session", (route) => route.fulfill({
    json: { userId: 1, loginId: "ya", sharedMeeting: true },
  }));
  await page.route("**/api/shared-meetings", (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual(newMeeting);
      const created = { id: 2, ...newMeeting };
      meetings.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ json: meetings });
  });
  await page.route("**/my-entries", (route) => route.fulfill({ json: [] }));

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const meetingSelect = page.getByLabel("①投句する句会", { exact: true });
  const divider = page.getByRole("separator");
  const nameInput = page.getByLabel("句会名", { exact: true });
  await expect(divider).toBeVisible();
  const [unselectedSelectBox, unselectedDividerBox, unselectedNameBox] = await Promise.all(
    [meetingSelect, divider, nameInput].map((control) => control.boundingBox()),
  );
  expect(unselectedSelectBox.y + unselectedSelectBox.height).toBeLessThanOrEqual(unselectedDividerBox.y);
  expect(unselectedDividerBox.y + unselectedDividerBox.height).toBeLessThanOrEqual(unselectedNameBox.y);
  await meetingSelect.selectOption("1");
  const outputButton = page.getByRole("button", { name: "句会全句PDF", exact: true });
  const createButton = page.getByRole("button", { name: "次回句会を作成", exact: true });
  const createNote = page.getByText("※代表者が作成してください", { exact: true });
  const logoutButton = page.getByRole("button", { name: "ログアウト", exact: true });
  const controls = [meetingSelect, outputButton, divider, nameInput, createButton, createNote, logoutButton];
  await Promise.all(controls.map((control) => expect(control).toBeVisible()));
  const [selectBox, outputBox, dividerBox, nameBox, createBox, noteBox, logoutBox] = await Promise.all(
    controls.map((control) => control.boundingBox()),
  );
  expect(selectBox.y + selectBox.height).toBeLessThanOrEqual(outputBox.y);
  expect(outputBox.y + outputBox.height).toBeLessThanOrEqual(dividerBox.y);
  expect(dividerBox.y + dividerBox.height).toBeLessThanOrEqual(nameBox.y);
  expect(nameBox.y + nameBox.height).toBeLessThanOrEqual(createBox.y);
  expect(createBox.y + createBox.height).toBeLessThanOrEqual(noteBox.y);
  expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(logoutBox.y);
  await expect(createButton).toHaveAccessibleDescription("※代表者が作成してください");
  await expect(page.getByRole("main").getByRole("button").nth(-2)).toHaveText("次回句会を作成");

  await nameInput.fill(newMeeting.name);
  await page.getByLabel("兼題", { exact: true }).fill(newMeeting.theme);
  await page.getByLabel("開催日", { exact: true }).fill(newMeeting.date);
  await createButton.click();
  await expect(meetingSelect.getByRole("option", { name: "春の句会（2027-03-15）" })).toHaveCount(1);
  await expect(nameInput).toHaveValue("");
});

test("投句済みの句を左に揃えて一行で表示し、長い句も末尾まで読める", async ({ page }) => {
  const entries = ["雪".repeat(20), "W".repeat(20), "𠮷".repeat(20)]
    .map((text, index) => ({ id: index + 1, text }));
  await page.route("**/api/session", (route) => route.fulfill({
    json: { userId: 1, loginId: "ya", sharedMeeting: true },
  }));
  await page.route("**/api/shared-meetings", (route) => route.fulfill({
    json: [{ id: 1, name: "やく会１月（仮）", date: "2027-01-09", theme: "忘れる" }],
  }));
  await page.route("**/my-entries", (route) => route.fulfill({ json: entries }));

  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByLabel("①投句する句会", { exact: true }).selectOption("1");
    const poems = page.locator(".shared-entry-text");
    await expect(poems).toHaveText(entries.map(({ text }) => text));
    await page.evaluate(() => document.fonts.ready);
    const typography = await poems.evaluateAll((elements) => elements.map((element) => {
      const box = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const textBox = range.getBoundingClientRect();
      const css = getComputedStyle(element);
      const actions = element.parentElement.querySelector(".shared-entry-actions").getBoundingClientRect();
      element.scrollLeft = element.scrollWidth;
      const text = element.firstChild;
      const lastCharacter = Array.from(text.textContent).at(-1);
      range.setStart(text, text.length - lastCharacter.length);
      range.setEnd(text, text.length);
      const lastCharacterBox = range.getBoundingClientRect();
      const lastCharacterLeft = lastCharacterBox.left;
      const lastCharacterRight = lastCharacterBox.right;
      element.scrollLeft = 0;
      return {
        fontSize: css.fontSize, fontWeight: css.fontWeight, fontFamily: css.fontFamily,
        whiteSpace: css.whiteSpace, lineHeight: css.lineHeight,
        left: box.left, right: box.right, bottom: box.bottom,
        textLeft: textBox.left, textHeight: textBox.height, actionsTop: actions.top,
        inputLeft: document.querySelector("#shared-poem").getBoundingClientRect().left,
        lastCharacterLeft, lastCharacterRight,
      };
    }));
    for (const poem of typography) {
      expect(poem.fontSize).toBe("20px");
      expect(poem.fontWeight).toBe("600");
      expect(poem.fontFamily).toBe('"Yu Gothic", Meiryo, sans-serif');
      expect(poem.whiteSpace).toBe("nowrap");
      expect(poem.lineHeight).toBe("32px");
      expect(poem.textHeight).toBeLessThanOrEqual(32);
      expect(poem.left).toBeCloseTo(poem.inputLeft, 3);
      expect(poem.textLeft).toBeGreaterThanOrEqual(poem.left - 1);
      expect(poem.lastCharacterLeft).toBeGreaterThanOrEqual(poem.left - 1);
      expect(poem.lastCharacterRight).toBeLessThanOrEqual(poem.right + 1);
      expect(poem.bottom).toBeLessThanOrEqual(poem.actionsTop);
    }
    await expect(page.locator(".shared-entry-list")).toHaveCSS("padding-left", "0px");
    const buttons = page.locator(".shared-entry-actions button");
    for (const button of await buttons.all()) {
      await expect(button).toHaveCSS("font-size", "16px");
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    const spacing = await page.evaluate(() => {
      const theme = document.querySelector(".shared-meeting-theme").getBoundingClientRect();
      const title = document.querySelector(".shared-meeting-entries > h2").getBoundingClientRect();
      const label = document.querySelector('label[for="shared-poem"]').getBoundingClientRect();
      return { themeToTitle: title.top - theme.bottom, titleToLabel: label.top - title.bottom,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(spacing.themeToTitle).toBe(4);
    expect(spacing.titleToLabel).toBe(12);
    expect(spacing.horizontalOverflow).toBe(false);
    await expect(page.locator(".shared-meeting-entries > h2"))
      .toHaveCSS("font-family", '"Yu Mincho", "Hiragino Mincho ProN", serif');
  }
});

test("共有用の画面には自分の句だけを表示し、全句はA3印刷画面へ出力する", async ({ page }, testInfo) => {
  const meeting = { id: 1, name: "冬の句会", date: "2026-12-05", theme: "外" };
  const meetingWithoutTheme = { id: 2, name: "次の句会", date: "2026-12-06", theme: null };
  const entries = [];
  await page.route("**/api/session", (route) => route.fulfill({
    json: { userId: 1, loginId: "ya", sharedMeeting: true },
  }));
  await page.route("**/api/shared-meetings", (route) => route.fulfill({
    json: [meeting, meetingWithoutTheme],
  }));
  await page.route("**/my-entries", (route) => {
    expect(route.request().headers()["x-posting-key"]).toMatch(/^[0-9a-f]{64}$/);
    if (route.request().method() === "POST") {
      entries.push({ id: 1, text: route.request().postDataJSON().text });
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: entries });
  });
  await page.route("**/1/output", (route) => route.fulfill({
    json: {
      meeting,
      slots: Array.from({ length: 71 }, (_, index) => ({
        number: index + 1,
        text: index === 0 ? "他の人の句" : index === 70 ? "春の海" : "春の海ひねもすのたりのたりかな",
      })),
    },
  }));

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const meetingSelect = page.getByLabel("①投句する句会", { exact: true });
  const selectedTheme = page.locator("#shared-meeting + p");
  await meetingSelect.selectOption("2");
  await expect(selectedTheme).toHaveText("兼題：なし");
  await meetingSelect.selectOption("1");
  await expect(selectedTheme).toHaveText("兼題：外");

  const submitButton = page.getByRole("button", { name: "③投句", exact: true });
  const outputButton = page.getByRole("button", { name: "句会全句PDF", exact: true });
  const poemInput = page.getByLabel("②俳句", { exact: true });
  const poemNote = "自分の句は他の作家には見えません。";
  await expect(submitButton).toBeVisible();
  await expect(page.getByText(poemNote, { exact: true })).toBeVisible();
  await expect(poemInput).toHaveAccessibleDescription(poemNote);
  await expect(page.getByText("※代表者が作成してください", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "次回句会を作成", exact: true }))
    .toHaveAccessibleDescription("※代表者が作成してください");
  await expect(outputButton).toBeVisible();
  await expect(outputButton).toHaveCSS("background-color", "rgb(239, 120, 101)");
  await expect(outputButton).toHaveCSS("color", "rgb(59, 29, 24)");
  await expect(page.getByRole("main").getByRole("button").last()).toHaveText("ログアウト");
  const outputNote = "「句会全句PDF」は、参加者の句が全て揃った段階で押してください。";
  const shuffleNote = "全投句後に「句会全句PDF」を押すと全句がシャッフルされて並べられます。";
  const printNote = "プリントする方が代表で押してください。";
  await expect(page.getByText(outputNote, { exact: true })).toBeVisible();
  await expect(page.getByText(shuffleNote, { exact: true })).toBeVisible();
  await expect(page.getByText(printNote, { exact: true })).toBeVisible();
  await expect(outputButton).toHaveAccessibleDescription(`${outputNote} ${shuffleNote} ${printNote}`);
  const [submitBox, outputBox] = await Promise.all([submitButton.boundingBox(), outputButton.boundingBox()]);
  expect(outputBox.y - (submitBox.y + submitBox.height)).toBeGreaterThanOrEqual(24);

  await poemInput.fill("春の海");
  await submitButton.click();
  await expect(page.getByText("春の海", { exact: true })).toBeVisible();
  await expect(page.getByText("他の人の句")).toHaveCount(0);

  const editButton = page.getByRole("button", { name: "訂正", exact: true });
  const withdrawButton = page.getByRole("button", { name: "取り消し", exact: true });
  await expect(editButton).toBeVisible();
  await expect(withdrawButton).toBeVisible();
  const [editBox, withdrawBox] = await Promise.all([editButton.boundingBox(), withdrawButton.boundingBox()]);
  expect(Math.abs(withdrawBox.y - editBox.y)).toBeLessThanOrEqual(1);
  expect(withdrawBox.x - (editBox.x + editBox.width)).toBeGreaterThanOrEqual(12);

  const popupEvent = page.waitForEvent("popup");
  await outputButton.click();
  const printPage = await popupEvent;
  const sheets = printPage.locator(".sheet");
  await expect(sheets).toHaveCount(2);
  await expect(sheets.nth(1).locator(".number").first()).toHaveText("71");
  await expect(sheets.first().locator(".poem").first()).toHaveText("他の人の句");
  await expect(sheets.first().locator(".poem").first()).toHaveCSS("writing-mode", "vertical-rl");
  await expect(sheets.first().locator("aside")).toHaveCSS("writing-mode", "vertical-rl");

  const columns = sheets.first().locator(".row").first().locator(".number").filter({ hasText: /^(1|35)$/ });
  const [right, left] = await Promise.all([columns.nth(0).boundingBox(), columns.nth(1).boundingBox()]);
  expect(right.x).toBeGreaterThan(left.x);
  await printPage.emulateMedia({ media: "print" });
  await expect(printPage.getByRole("button", { name: "PDF保存・印刷" })).toBeHidden();
  const pdf = await printPage.pdf({ preferCSSPageSize: true, path: testInfo.outputPath("a3-proof.pdf") });
  const metadata = pdf.toString("latin1");
  expect(metadata.match(/\/Type \/Page\b/g)).toHaveLength(2);
  expect(metadata).toMatch(/\/MediaBox\s*\[0 0 119\d(?:\.\d+)? 84\d(?:\.\d+)?\]/);
});
