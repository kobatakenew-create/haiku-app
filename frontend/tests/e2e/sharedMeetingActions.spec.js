import { test, expect } from "@playwright/test";

const entriesPath = "/api/shared-meetings/1/my-entries";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function openSharedMeeting(page, entries, onWrite) {
  const writes = [];
  let reads = 0;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!path.startsWith("/api/")) return route.continue();
    const method = request.method();
    if (method === "GET" && path === "/api/session") {
      return route.fulfill({ json: { userId: 1, loginId: "ya", sharedMeeting: true } });
    }
    if (method === "GET" && path === "/api/shared-meetings") {
      return route.fulfill({ json: [{ id: 1, name: "冬の句会", date: "2026-12-10", theme: "雪" }] });
    }
    if (method === "GET" && path === entriesPath) {
      reads += 1;
      return route.fulfill({ json: entries });
    }
    if ((path === entriesPath || /^\/api\/shared-meetings\/1\/my-entries\/\d+$/.test(path))
      && ["POST", "PUT", "DELETE"].includes(method)) {
      expect(request.headers()["x-posting-key"]).toMatch(/^[0-9a-f]{64}$/);
      const write = { method, path, body: request.postData() ? request.postDataJSON() : undefined };
      writes.push(write);
      return onWrite(route, write, writes);
    }
    await route.abort();
    throw new Error(`Unexpected API request: ${method} ${path}`);
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByLabel("①投句する句会", { exact: true }).selectOption("1");
  const input = page.getByLabel("②俳句", { exact: true });
  const submit = page.getByRole("button", { name: "③投句", exact: true });
  await expect(input).toBeEnabled();
  await expect(submit).toBeEnabled();
  return { input, submit, writes, readCount: () => reads,
    poems: page.locator(".shared-entry-text"), rows: page.locator(".shared-entry-list > li") };
}

test("訂正をやめると原句を保ち、保存すると対象句だけ更新して大きい一行表示を維持する", async ({ page }) => {
  const original = "古池や蛙飛びこむ水の音";
  const other = "柿くへば鐘が鳴るなり法隆寺";
  const updated = "一二三四五六七八九十１２３４５６７８９０";
  const entries = [{ id: 11, text: original }, { id: 22, text: other }];
  const ui = await openSharedMeeting(page, entries, (route, write) => {
    expect(write).toEqual({ method: "PUT", path: `${entriesPath}/11`, body: { text: updated } });
    entries[0] = { id: 11, text: write.body.text };
    return route.fulfill({ status: 204 });
  });
  const edit = ui.rows.first().getByRole("button", { name: "訂正", exact: true });
  await edit.click();
  await expect(ui.input).toHaveValue(original);
  await ui.input.fill(updated);
  await page.getByRole("button", { name: "訂正をやめる", exact: true }).click();
  await expect(ui.input).toHaveValue("");
  await expect(ui.submit).toBeEnabled();
  await expect(ui.poems).toHaveText([original, other]);
  expect(ui.writes).toEqual([]);

  await edit.click();
  await ui.input.fill(updated);
  const readsBeforeSave = ui.readCount();
  await page.getByRole("button", { name: "訂正を保存", exact: true }).click();
  await expect(ui.poems).toHaveText([updated, other]);
  await expect.poll(ui.readCount).toBeGreaterThan(readsBeforeSave);
  expect(ui.writes).toHaveLength(1);
  await expect(ui.input).toHaveValue("");
  await expect(ui.submit).toBeEnabled();
  await expect(page.getByRole("button", { name: "訂正をやめる", exact: true })).toHaveCount(0);
  for (const poem of await ui.poems.all()) {
    await expect(poem).toHaveCSS("font-size", "20px");
    await expect(poem).toHaveCSS("font-weight", "600");
    await expect(poem).toHaveCSS("white-space", "nowrap");
  }
});

test("取り消しの確認を閉じると削除せず、編集中の句を取り消すと入力も解除する", async ({ page }) => {
  const original = "古池や蛙飛びこむ水の音";
  const other = "春の海ひねもすのたりのたりかな";
  const entries = [{ id: 11, text: original }, { id: 22, text: other }];
  const ui = await openSharedMeeting(page, entries, (route, write) => {
    expect(write).toEqual({ method: "DELETE", path: `${entriesPath}/11`, body: undefined });
    entries.splice(0, 1);
    return route.fulfill({ status: 204 });
  });
  const target = ui.rows.first();
  await target.getByRole("button", { name: "訂正", exact: true }).click();
  await expect(ui.input).toHaveValue(original);
  page.once("dialog", (dialog) => dialog.dismiss());
  await target.getByRole("button", { name: "取り消し", exact: true }).click();
  await expect(ui.poems).toHaveText([original, other]);
  await expect(ui.input).toHaveValue(original);
  expect(ui.writes).toEqual([]);

  page.once("dialog", (dialog) => dialog.accept());
  await target.getByRole("button", { name: "取り消し", exact: true }).click();
  await expect(ui.poems).toHaveText([other]);
  expect(ui.writes).toHaveLength(1);
  await expect(ui.input).toHaveValue("");
  await expect(ui.submit).toBeEnabled();
  await expect(page.getByRole("button", { name: "訂正を保存", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "訂正をやめる", exact: true })).toHaveCount(0);
});

test("保存結果が届かなくても同じキーで再試行し、成功後の新しい投句には別のキーを使う", async ({ page }) => {
  const text = "春の海ひねもすのたりのたりかな";
  const entries = [];
  const savedKeys = new Set();
  const message = "保存結果を確認できませんでした";
  const ui = await openSharedMeeting(page, entries, (route, write, writes) => {
    expect(write.method).toBe("POST");
    expect(write.path).toBe(entriesPath);
    expect(write.body.text).toBe(text);
    expect(write.body.submissionKey).toMatch(uuidPattern);
    if (!savedKeys.has(write.body.submissionKey)) {
      savedKeys.add(write.body.submissionKey);
      entries.push({ id: entries.length + 1, text: write.body.text });
    }
    // The server saved the first request, but the client received an error instead of success.
    return writes.length === 1
      ? route.fulfill({ status: 503, json: { messages: [message] } })
      : route.fulfill({ status: 204 });
  });
  await ui.input.fill(text);
  await ui.submit.click();
  await expect(page.getByRole("alert")).toHaveText(message);
  await expect(ui.input).toHaveValue(text);
  await expect(ui.submit).toBeEnabled();
  await expect(ui.poems).toHaveCount(0);
  expect(entries).toHaveLength(1);

  await ui.submit.click();
  await expect(ui.poems).toHaveText([text]);
  expect(ui.writes).toHaveLength(2);
  expect(ui.writes[1].body).toEqual(ui.writes[0].body);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(ui.input).toHaveValue("");

  await ui.input.fill(text);
  await ui.submit.click();
  await expect(ui.poems).toHaveText([text, text]);
  expect(ui.writes).toHaveLength(3);
  expect(ui.writes[2].body.submissionKey).not.toBe(ui.writes[0].body.submissionKey);
  await expect(ui.input).toHaveValue("");
});

test("投句失敗後に本文を変えた場合は別のキーで送り、変更後の句だけを表示する", async ({ page }) => {
  const original = "古池や蛙飛びこむ水の音";
  const replacement = "春の海ひねもすのたりのたりかな";
  const entries = [];
  const message = "通信に失敗しました";
  const ui = await openSharedMeeting(page, entries, (route, write, writes) => {
    expect(write.method).toBe("POST");
    expect(write.path).toBe(entriesPath);
    expect(write.body.submissionKey).toMatch(uuidPattern);
    if (writes.length === 1) {
      return route.fulfill({ status: 503, json: { messages: [message] } });
    }
    entries.push({ id: 1, text: write.body.text });
    return route.fulfill({ status: 204 });
  });
  await ui.input.fill(original);
  await ui.submit.click();
  await expect(page.getByRole("alert")).toHaveText(message);
  await expect(ui.input).toHaveValue(original);
  await expect(ui.submit).toBeEnabled();
  await ui.input.fill(replacement);
  await ui.submit.click();
  await expect(ui.poems).toHaveText([replacement]);
  expect(ui.writes).toHaveLength(2);
  expect(ui.writes.map(({ body }) => body.text)).toEqual([original, replacement]);
  expect(ui.writes[1].body.submissionKey).not.toBe(ui.writes[0].body.submissionKey);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(ui.input).toHaveValue("");
});
