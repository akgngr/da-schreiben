import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import worker from "./src/worker.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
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
    return { response: "Wie beginnst du deinen Brief? Antworten: Lieber Max." };
  });
  assert.equal(await study.json(), "Wie beginnst du deinen Brief?");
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
  await p.click("text=Analiz");
  await p.click("#study");
  await p.getByText(/Workers AI bağlı/).waitFor();
  await p.route("**/api/analyze", (route) => {
    const data = route.request().postDataJSON();
    assert.match(data.text, /Heute/);
    if (data.message === "Es ist sonnig.") {
      assert.equal(data.history.at(-1).content, "Denk an das Wetter.");
      return route.fulfill({ json: "Güzel! Was machst du heute?" });
    }
    if (data.message.includes("ipucu")) {
      assert.equal(data.history[0].content, "Wie ist das Wetter?");
      return route.fulfill({ json: "Denk an das Wetter." });
    }
    return route.fulfill({ json: "Wie ist das Wetter?" });
  });
  await p.click("#study");
  await p.getByText("Wie ist das Wetter?").waitFor();
  await p.click("#hint");
  await p.getByText("Denk an das Wetter.").waitFor();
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
  assert.equal(await p.inputValue("#title"), "Übung");
  assert.equal(await p.innerText(".known"), "Heute");
  await p.click("#library");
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
