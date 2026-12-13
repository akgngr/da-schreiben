import { getPlatformProxy } from "wrangler";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import worker from "./src/worker.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { grade, lookupCard, record } from "./src/study.js";
const oldPage = {};
record(oldPage, "Haus", "ev", "word");
const card = oldPage.study.cards[0];
const tomorrow = card.due;
for (const i of [1, 2, 3, 4]) {
  grade(card, true);
  assert.equal(card.level, i);
  assert.ok(card.due > tomorrow);
}
grade(card, false);
assert.equal(card.due, tomorrow);
lookupCard(oldPage, ["Haus", "ev"]);
lookupCard(oldPage, ["Haus", "ev"]);
assert.ok(card.due < tomorrow);
import { compare } from "./src/compare.js";
assert.deepEqual(
  compare("Das ist ein Buch.", "das war ein gutes Buch!").edits,
  [{ expected: "ist", heard: "war" }, { heard: "gutes" }],
);
assert.deepEqual(compare("Ein gutes Buch", "Ein Buch").edits, [
  { expected: "gutes" },
]);
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: [
    "--no-sandbox",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const server = spawn(
  "node",
  [
    "node_modules/wrangler/bin/wrangler.js",
    "dev",
    "--config",
    "local.json",
    "--local",
    "--port",
    "8798",
    "--persist-to",
    mkdtempSync("/tmp/wort-test-"),
  ],
  { stdio: ["ignore", "pipe", "inherit"] },
);
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Startup timeout")), 20000);
    server.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Ready on")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  assert.equal(
    (await worker.fetch(new Request("https://example.org/api/pages"), {}))
      .status,
    403,
  );
  assert.equal(
    (
      await worker.fetch(
        new Request("http://localhost/api/analyze", {
          method: "POST",
          headers: { Origin: "https://example.org" },
        }),
        { LOCAL: "yes" },
      )
    ).status,
    403,
  );
  const ask = (body, run) =>
    worker.fetch(
      new Request("http://localhost/api/analyze", {
        method: "POST",
        headers: {
          Origin: "http://localhost",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: "Schreiben Sie einen Brief an Ihren Freund.",
          ...body,
        }),
      }),
      { LOCAL: "yes", AI: { run } },
    );
  const study = await ask({}, async (_, input) => {
    assert.match(input.messages[0].content, /Brief/);
    assert.match(input.messages[0].content, /yalnızca Almanca/);
    assert.match(input.messages[0].content, /Türkçeyi yalnızca gerektiğinde/);
    assert.match(input.messages.at(-1).content, /Frage auf Deutsch/);
    return { response: "Wie beginnst du deinen Brief? Antworten: Lieber Max." };
  });
  assert.equal(await study.json(), "Wie beginnst du deinen Brief?");
  const fallback = await ask({}, async () => ({ response: "CEFR: A2" }));
  assert.equal(await fallback.json(), "Worum geht es in diesem Text?");
  const history = [
    { role: "assistant", content: "Wie beginnst du deinen Brief?" },
  ];
  const ai = await ask(
    { history, message: "Lieber Max," },
    async (_, input) => {
      assert.deepEqual(input.messages.slice(-2), [
        ...history,
        { role: "user", content: "Lieber Max," },
      ]);
      return { response: "Gut! Wie geht es weiter?" };
    },
  );
  assert.equal(await ai.json(), "Gut! Wie geht es weiter?");
  assert.equal(
    (
      await ask({
        history: [{ role: "system", content: "x" }],
        message: "Hallo",
      })
    ).status,
    400,
  );
  const quiz = {
    question: "Was scheint heute?",
    options: ["Die Sonne", "Der Mond", "Ein Stern", "Eine Lampe"],
    answer: "Die Sonne",
    hint: "Gökyüzünü düşün.",
    why: "Sonne dişil bir isimdir.",
  };
  const multi = await ask(
    { message: "hacim çoktan seçmeli bir soru sorarmısın" },
    async () => ({ response: JSON.stringify(quiz) }),
  );
  assert.equal((await multi.json()).kind, "choice");
  const invalid = await ask({ activity: "choice" }, async () => ({
    response: JSON.stringify({ ...quiz, answer: "B" }),
  }));
  assert.equal(invalid.status, 502);
  const breakdown = {
    translation: "Bugün güneş parlıyor.",
    structure:
      "Heute ilk konumda. Çekimli fiil ikinci konumda, özne fiilden sonra.",
    words: [
      {
        form: "Heute",
        base: "heute",
        meaning: "bugün",
        reason: "Zaman zarfı, çekim almaz.",
      },
      {
        role: "Fiil",
        form: "scheint",
        base: "scheinen",
        meaning: "parlıyor",
        reason:
          "Özne üçüncü tekil kişi olduğu için Präsens çekimi -t ile biter.",
      },
      {
        form: "die",
        base: "die",
        meaning: "belirli artikel",
        reason: "Dişil tekil özne Nominativ hâlindedir.",
      },
      {
        form: "Sonne",
        base: "die Sonne",
        meaning: "güneş",
        reason: "Tekil özne, Nominativ.",
      },
    ],
  };
  const proxy = await getPlatformProxy({
    configPath: "local.json",
    persist: false,
  });
  try {
    const { BOOKS } = proxy.env;
    const pageId = crypto.randomUUID();
    const savedPage = await BOOKS.put("local/" + pageId + ".json", "{}", {
      customMetadata: { title: "Test", book: "Test" },
    });
    let calls = 0;
    const sentence = async (text, response, refresh = false) =>
      worker.fetch(
        new Request("http://localhost/api/sentence", {
          method: "POST",
          headers: {
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text, pageId, refresh }),
        }),
        {
          LOCAL: "yes",
          BOOKS,
          AI: {
            run: async () => {
              calls++;
              return { response: JSON.stringify(response) };
            },
          },
        },
      );
    assert.equal((await sentence("Heute", breakdown)).status, 400);
    assert.equal((await sentence("Heute scheint", breakdown)).status, 502);
    assert.deepEqual(
      await (await sentence("Heute scheint die Sonne.", breakdown)).json(),
      breakdown,
    );
    const keyText = "Heute scheint die Sonne.";
    for (let i = 0; i < 31; i++)
      assert.equal(
        (await sentence(keyText + "!".repeat(i + 1), breakdown)).status,
        200,
      );
    const before = calls;
    assert.deepEqual(
      await (await sentence("Heute  scheint die Sonne.")).json(),
      breakdown,
    );
    assert.equal(calls, before);
    assert.equal((await sentence(keyText, {}, true)).status, 502);
    assert.deepEqual(await (await sentence(keyText)).json(), breakdown);
    const improved = { ...breakdown, translation: "Bugün güneş ışıldıyor." };
    await sentence(keyText, improved, true);
    assert.deepEqual(await (await sentence(keyText)).json(), improved);
    assert.equal(calls, before + 2);
    const notebook = async (cursor = "") =>
      (
        await worker.fetch(
          new Request(
            "http://localhost/api/notebook?cursor=" +
              encodeURIComponent(cursor),
          ),
          proxy.env,
        )
      ).json();
    const firstChunk = await notebook();
    assert.equal(firstChunk.entries[0].id, pageId);
    assert.ok(firstChunk.entries[0].tags.includes("Präsens"));
    assert.ok(firstChunk.cursor);
    assert.ok((await notebook(firstChunk.cursor)).entries.length);
    const voiceUrl = "http://localhost/api/voice/" + pageId;
    const voiceEnv = {
      LOCAL: "yes",
      BOOKS,
      AI: {
        run: async (model, input) => {
          if (model.includes("whisper")) {
            assert.equal(input.language, "de");
            return { text: "Heute scheint Sonne." };
          }
          return { response: "Artikel üben." };
        },
      },
    };
    const upload = async (keep) =>
      (
        await worker.fetch(
          new Request(voiceUrl, {
            method: "POST",
            headers: {
              Origin: "http://localhost",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              source: keyText,
              audio: btoa("sample"),
              type: "audio/webm",
              keep,
            }),
          }),
          voiceEnv,
        )
      ).json();
    assert.equal((await upload(false)).file, undefined);
    assert.equal((await BOOKS.list({ prefix: "_voice/" })).objects.length, 0);
    const savedVoice = await upload(true);
    assert.equal(savedVoice.tip, "Artikel üben.");
    const playback = await worker.fetch(
      new Request(voiceUrl + "/" + savedVoice.file),
      voiceEnv,
    );
    assert.equal(await playback.text(), "sample");
    const deletion = await worker.fetch(
      new Request("http://localhost/api/books", {
        method: "DELETE",
        headers: {
          Origin: "http://localhost",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          book: "Test",
          versions: { [pageId]: savedPage.etag },
        }),
      }),
      proxy.env,
    );
    assert.equal(deletion.status, 200);
    assert.equal((await BOOKS.list()).objects.length, 0);
  } finally {
    await proxy.dispose();
  }
  const p = await browser.newPage();
  p.on("dialog", (d) => d.accept());
  p.setDefaultTimeout(4000);
  p.on("pageerror", console.error);
  await p.goto("http://127.0.0.1:8798");
  const saved = () => p.getByText("Kaydedildi", { exact: true }).waitFor();
  await p.click("#newBook");
  await p.fill("#book", "Mein Buch");
  await p.click("#createBook");
  assert.ok(await p.isHidden("aside"));
  assert.ok(await p.isHidden("#toolbar"));
  assert.ok(await p.isHidden("#panel"));
  await p.click("text=Oku");
  await p.click("#panel");
  assert.ok(await p.isVisible("aside"));
  await p.click("#collapse");
  assert.ok(await p.isHidden("aside"));
  await p.click("text=Yaz");
  await p.click(".tiptap");
  await p.keyboard.type("/h2");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".tiptap h2");
  await p.keyboard.type("Abschnitt");
  await p.hover(".tiptap h2");
  await p.click("#block");
  await p.getByRole("menuitem", { name: "Paragraf" }).click();
  await p.waitForSelector(".tiptap p");
  await p.keyboard.press("End");
  await p.keyboard.press("Enter");
  await p.keyboard.type("Zweiter");
  await p.getByText("Zweiter", { exact: true }).hover();
  await p.click("#block");
  await p.getByRole("menuitem", { name: "Yukarı taşı" }).click();
  assert.equal(await p.locator(".tiptap p").first().innerText(), "Zweiter");
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
  );
  await p.fill("#title", "Übung");
  await p.locator(".tiptap").fill("Heute scheint die Sonne.");
  await p
    .getByText("Heute scheint die Sonne.")
    .dblclick({ position: { x: 18, y: 15 } });
  await p.click('[data-mark="bold"]');
  await p.waitForSelector(".tiptap strong");
  await p.click("#define");
  await p.locator("#suggestions button").first().click();
  const popup = await p.locator("#definition").boundingBox();
  assert.ok(popup.y >= 0 && popup.y + popup.height <= p.viewportSize().height);
  assert.equal(await p.inputValue("#meaning"), "bugün");
  await p.click("form .primary");
  await p.click("text=Oku");
  await p.click(".known");
  assert.match(await p.innerText("#toast"), /bugün/);
  assert.ok(
    (await p.locator("#toast").boundingBox()).y <
      (await p.locator(".known").boundingBox()).y,
  );
  const requests = [];
  await p.route("**/api/sentence", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: breakdown });
  });
  async function dragSentence() {
    const rect = await p.locator(".tiptap p").first().boundingBox();
    await p.mouse.move(rect.x + 1, rect.y + 14);
    await p.mouse.down();
    await p.mouse.move(rect.x + 3, rect.y + 14);
    await p.mouse.move(rect.x + rect.width - 3, rect.y + 14, { steps: 10 });
    await p.mouse.up();
    await p.waitForSelector("#breakdown b");
  }
  await dragSentence();
  assert.equal(await p.locator("#breakdown b").count(), 4);
  assert.match(await p.innerText("#breakdown"), /scheint ← scheinen/);
  assert.equal(
    await p.innerText("#sentence blockquote [data-role]"),
    "scheint",
  );
  await p.click("#breakdown section button");
  await p.route(
    "**/api/analyze",
    (route) => route.fulfill({ json: "Örnek açıklama" }),
    { times: 1 },
  );
  await p.locator("#breakdown div button").first().click();
  await p.getByText("Örnek açıklama").waitFor();
  await p.click("#sentence button");
  await p.waitForSelector("#words");
  await p.click("#collapse");
  await dragSentence();
  assert.equal(requests.length, 2);
  assert.equal(requests[0].text, "Heute scheint die Sonne.");
  assert.equal(requests[0].refresh, false);
  assert.match(requests[0].pageId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(requests[0], requests[1]);
  await p.click("text=Yeniden analiz et");
  await p.waitForSelector("#breakdown b");
  assert.equal(requests[2].refresh, true);
  await p.route("**/api/voice/*", (route) => {
    const v = route.request().postDataJSON();
    assert.equal(v.keep, false);
    assert.equal(v.source, "Heute scheint die Sonne.");
    assert.ok(v.audio.length > 100);
    return route.fulfill({
      json: { heard: "Heute scheint Sonne.", tip: "Artikel üben." },
    });
  });
  await p.click("#readVoice");
  await p.click("#record");
  await p.getByText("■ Kaydı durdur").waitFor();
  await p.waitForTimeout(1000);
  await p.click("#record");
  await p.click("#evaluate");
  await p.locator("#feedback").getByText("Atlanan").waitFor();
  assert.match(await p.innerText("#feedback"), /%75/);
  await p.click("#record");
  await p.getByText("■ Kaydı durdur").waitFor();
  await p.click("#collapse");
  await p.click("#panel");
  await p.click("#readVoice");
  await p.waitForSelector("#attempts details");
  await p.click("#readText");
  await p.waitForSelector("#breakdown b");
  await p.click("text=Analiz");
  await p.click("#study");
  await p.getByText(/Workers AI bağlı/).waitFor();
  await p.route("**/api/analyze", (route) => {
    const data = route.request().postDataJSON();
    assert.match(data.text, /Heute/);
    if (data.activity === "choice")
      return route.fulfill({ json: { kind: "choice", ...quiz } });
    if (data.message === "Es ist sonnig.") {
      assert.equal(data.history.at(-1).content, "Hava durumunu düşün.");
      return route.fulfill({ json: "Güzel! Was machst du heute?" });
    }
    if (data.message.includes("ipucu")) {
      assert.equal(data.history[0].content, "Wie ist das Wetter?");
      return route.fulfill({ json: "Hava durumunu düşün." });
    }
    return route.fulfill({ json: "Wie ist das Wetter?" });
  });
  await p.click("#study");
  await p.getByText("Wie ist das Wetter?").waitFor();
  await p.click("#hint");
  await p.getByText("Hava durumunu düşün.").waitFor();
  await p.fill("#draft", "Es ist sonnig.");
  await p.press("#draft", "Enter");
  await p.getByText("Güzel! Was machst du heute?").waitFor();
  await saved();
  await p.reload();
  await p.click("#pages details > button:first-of-type");
  await saved();
  await p.click("text=Analiz");
  assert.equal(await p.locator("#messages .coach").count(), 3);
  assert.equal(
    await p.locator("#messages .student").last().innerText(),
    "Es ist sonnig.",
  );
  assert.equal(await p.inputValue("#draft"), "");
  await p.route("**/api/analyze", (route) => route.fulfill({ status: 502 }), {
    times: 1,
  });
  await p.fill("#draft", "Warum?");
  await p.click("#send");
  await p.waitForSelector("#send:not(:disabled)");
  assert.equal(await p.inputValue("#draft"), "Warum?");
  assert.equal(await p.locator("#messages .student").count(), 2);
  await p.fill("#draft", "");
  await p.click("#next");
  await p.waitForSelector("#messages .coach:nth-child(7)");
  await p.click("#reset");
  await p.waitForSelector("#welcome");
  assert.equal(await p.locator("#messages div").count(), 0);
  await p.fill("#draft", "çoktan seçmeli bir soru sorar mısın?");
  await p.click("#send");
  await p.getByRole("button", { name: /Der Mond/ }).click();
  await p.waitForSelector(".mistake");
  await p.getByRole("button", { name: /Die Sonne/ }).click();
  assert.match(await p.innerText("#score"), /5 puan/);
  await p.click("#games .gap");
  await p.fill(".gapInput", "scheint");
  await p.press(".gapInput", "Enter");
  await p.click("#games .order");
  await p
    .locator(".bank .tile", { hasText: "Heute" })
    .dragTo(p.locator(".target"));
  await p.waitForSelector(".target .tile");
  for (const word of ["scheint", "die", "Sonne."])
    await p.locator(".bank .tile", { hasText: word }).click();
  await p.click(".order .primary");
  await p.click("#games .card");
  await p.click(".flash");
  assert.match(await p.innerText(".flash"), /bugün/);
  await p.click("text=Biliyorum");
  assert.match(await p.innerText("#score"), /35 puan/);
  await saved();
  await p.reload();
  await p.click("#pages details > button:first-of-type");
  await p.click("text=Analiz");
  assert.match(await p.innerText("#score"), /35 puan/);
  await p.click("#reset");
  await p.click("#train");
  await p.click(".flash");
  await p.click("text=Biliyorum");
  await p.waitForSelector(".answer");
  await p.click("#train");
  assert.equal(await p.getAttribute("#train", "aria-pressed"), "false");
  await p.click("#train");
  await p.getByRole("button", { name: /Die Sonne/ }).click();
  await p.fill(".gapInput", "scheint");
  await p.press(".gapInput", "Enter");
  await p.waitForSelector(".bank .tile");
  for (const word of ["Heute", "scheint", "die", "Sonne."])
    await p.locator(".bank .tile", { hasText: word }).click();
  await p.click(".order .primary");
  assert.match(await p.innerText("#phase"), /2. tur/);
  await p.click("#train");
  await saved();
  assert.match(await p.innerText("#score"), /40 puan/);
  assert.equal(await p.inputValue("#title"), "Übung");
  assert.equal(await p.innerText(".known"), "Heute");
  await p.click("#library");
  await p.route("**/api/notebook?*", (route) =>
    route.fulfill({
      json: {
        entries: [
          {
            id: requests[0].pageId,
            sentence: requests[0].text,
            tags: ["Präsens"],
            translation: breakdown.translation,
            structure: breakdown.structure,
          },
        ],
      },
    }),
  );
  await p.click("#notebook");
  await p.click("#progress summary");
  await p
    .locator("#progress section")
    .getByText(breakdown.translation)
    .waitFor();
  await p.click("#progress > button");
  await p.click("#stats");
  await p.getByText(/1 cümle/).waitFor();
  await p.click("#progress > button");
  await p.click("#reviews");
  await p.getByText("Şimdi çalış").click();
  await p.getByText("Yanıtı göster", { exact: true }).click();
  await p.locator("#progress").getByText("Bildim").click();
  await p.click("#progress > button");
  await p.click("#pages details > button:last-child");
  assert.equal(await p.locator("#book").isVisible(), false);
  await p.fill("#title", "Zwei");
  await saved();
  await p.click("#library");
  assert.equal(await p.innerText("summary small"), "2");
  await p.click("#pages details > button:first-of-type");
  await saved();
  await p.click("#library");
  await p.click("#start");
  await p.fill("#title", "Eski metin");
  await saved();
  await p.click("#library");
  await p.getByText("Bağımsız sayfalar", { exact: false }).waitFor();
  await p.click("text=Eski metin");
  await saved();
  await p.click("#library");
  await p.click("#newBook");
  await p.fill("#book", "Reisen");
  await p.click("#createBook");
  await p.fill("#title", "Hamburg");
  await p.click("#library");
  await p.waitForSelector("#pages details:nth-child(3)");
  assert.equal(await p.locator("#pages details").count(), 3);
  assert.equal(
    await p.locator("#pages details").first().locator("span").innerText(),
    "Hamburg",
  );
  await p.getByRole("button", { name: "Adını değiştir · Mein Buch" }).click();
  await p.fill("#renameInput", "Reisen");
  await p.click("#applyBook");
  assert.ok(await p.isVisible("#manage"));
  await p.fill("#renameInput", "Lesebuch");
  await p.click("#applyBook");
  const remove = p.getByRole("button", { name: "Kitabı sil · Lesebuch" });
  await remove.waitFor();
  await p.click("text=Übung");
  await saved();
  assert.equal(await p.innerText(".known"), "Heute");
  await p.click("#library");
  await remove.click();
  assert.match(await p.innerText("#warning"), /Lesebuch.*2 sayfa/);
  await p.click("#cancelBook");
  await remove.click();
  await p.click("#applyBook");
  await p.getByText("Kitap silindi.", { exact: true }).waitFor();
  await p.reload();
  await p.locator("#pages details").first().waitFor();
  assert.equal(await p.locator("#pages details").count(), 2);
  assert.equal(
    await p
      .locator("#pages details > button span")
      .allTextContents()
      .then((a) => a.sort().join()),
    "Eski metin,Hamburg",
  );
  console.log("PASS");
} finally {
  server.kill();
  await browser.close();
}
