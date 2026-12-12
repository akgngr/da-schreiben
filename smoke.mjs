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
  const study = await worker.fetch(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: {
        Origin: "http://localhost",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Heute scheint die Sonne." }),
    }),
    {
      LOCAL: "yes",
      AI: {
        run: async (_, input) => {
          assert.match(input.messages[0].content, /boşluk doldurma/);
          return { response: "Übung" };
        },
      },
    },
  );
  assert.equal(await study.json(), "Übung");
  const ai = await worker.fetch(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: {
        Origin: "http://localhost",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: "Heute scheint die Sonne.",
        summary: "Es ist sonnig.",
      }),
    }),
    {
      LOCAL: "yes",
      AI: {
        run: async (model, input) => {
          assert.match(input.messages[1].content, /Es ist sonnig/);
          return { response: "Test yanıtı" };
        },
      },
    },
  );
  assert.equal(await ai.json(), "Test yanıtı");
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
    if (data.summary) assert.equal(data.lesson, "1. Ergänze den Satz.");
    return route.fulfill({
      json: data.summary ? "Güzel!" : "1. Ergänze den Satz.",
    });
  });
  await p.click("#study");
  await p.waitForSelector("#lesson:not(:empty)");
  await p.fill("textarea", "Es ist sonnig.");
  await p.click("#send");
  await p.getByText("Güzel!").waitFor();
  await saved();
  await p.reload();
  await p.click("#pages details button:first-of-type");
  await saved();
  assert.equal(await p.textContent("#lesson"), "1. Ergänze den Satz.");
  assert.equal(await p.textContent("#feedback"), "Güzel!");
  assert.equal(await p.inputValue("#title"), "Übung");
  assert.equal(await p.inputValue("textarea"), "Es ist sonnig.");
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
