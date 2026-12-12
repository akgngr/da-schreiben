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
  await p.click("#start");
  assert.ok(await p.isHidden("aside"));
  assert.ok(await p.isHidden("#toolbar"));
  await p.click("#panel");
  assert.ok(await p.isVisible("aside"));
  await p.click("#collapse");
  assert.ok(await p.isHidden("aside"));
  await p.fill("#book", "Mein Buch");
  await p.fill("#title", "Übung");
  await p.locator(".tiptap").fill("Heute scheint die Sonne.");
  await p
    .getByText("Heute scheint die Sonne.")
    .dblclick({ position: { x: 18, y: 15 } });
  await p.click('[data-mark="bold"]');
  await p.waitForSelector(".tiptap strong");
  await p.click("#define");
  await p.fill("#meaning", "bugün");
  await p.click("form .primary");
  await p.click("text=Oku");
  await p.click(".known");
  assert.match(await p.innerText("#toast"), /bugün/);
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
  await p.click("#pages details button:first-of-type");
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
  await p.click("#pages details button:last-child");
  assert.equal(await p.inputValue("#book"), "Mein Buch");
  await p.fill("#title", "Zwei");
  await p.click("#save");
  await p.click("#library");
  assert.equal(await p.innerText("summary small"), "2");
  await p.click("#pages details button:first-of-type");
  await saved();
  await p.click("#library");
  await p.click("#start");
  await p.fill("#title", "Eski metin");
  await p.click("#save");
  await p.click("#library");
  await p.getByText("Bağımsız sayfalar", { exact: false }).waitFor();
  await p.click("text=Eski metin");
  await saved();
  assert.equal(await p.inputValue("#book"), "");
  console.log("PASS");
} finally {
  server.kill();
  await browser.close();
}
