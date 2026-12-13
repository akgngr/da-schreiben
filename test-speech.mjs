import schema from "./node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import worker from "./src/worker.js";

import { readFile } from "node:fs/promises";
// Tiny ONNX graph with the Piper input signature. Echo the scales as PCM.
const tensor = (name, elemType, dims) => ({
  name,
  type: {
    tensorType: {
      elemType,
      shape: { dim: dims.map((dimValue) => ({ dimValue })) },
    },
  },
});
const model = schema.onnx.ModelProto.encode({
  irVersion: 8,
  opsetImport: [{ version: 13 }],
  graph: {
    name: "speech-test",
    input: [
      tensor("input", 7, [1, null]),
      tensor("input_lengths", 7, [1]),
      tensor("scales", 1, [3]),
    ],
    output: [tensor("output", 1, [3])],
    node: [{ opType: "Identity", input: ["scales"], output: ["output"] }],
  },
}).finish();
const originalFetch = globalThis.fetch;
try {
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(options.headers, undefined);
    assert.ok(url.endsWith("de_DE-kerstin-low.onnx"));
    return new Response(model);
  };
  const path = "http://localhost/api/kerstin/model";
  const request = new Request(path, { headers: { Cookie: "private" } });
  assert.equal((await worker.fetch(request, {})).status, 403);
  assert.equal(calls, 0);
  const result = await worker.fetch(request, { LOCAL: "yes" });
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), model);
  assert.equal(calls, 1);
} finally {
  globalThis.fetch = originalFetch;
}
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  p.on("console", (m) => console.log(m.text().slice(0, 350)));
  p.on("pageerror", console.error);
  let downloads = 0;
  await p.context().route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/kerstin/")) {
      if (url.pathname.endsWith("/config"))
        return route.fulfill({ status: 502 });
      downloads++;
      return route.fulfill({ body: model });
    }
    if (url.host === "huggingface.co") {
      downloads++;
      assert.ok(url.pathname.includes("de_DE-kerstin-low.onnx"));
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        body: url.pathname.endsWith(".json")
          ? JSON.stringify({
              espeak: { voice: "de" },
              audio: { sample_rate: 16000 },
              inference: { noise_scale: 0.66, length_scale: 1, noise_w: 0.8 },
            })
          : model,
      });
    }
    if (url.pathname === "/test-controls.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: await readFile("src/speech.js"),
      });
    if (process.env.SPEECH_TEST_URL) return route.continue();
    if (url.pathname === "/")
      return route.fulfill({ contentType: "text/html", body: "<body></body>" });
    const file = url.pathname;
    return route.fulfill({
      body: await readFile("public" + file),
      contentType: file.endsWith(".wasm")
        ? "application/wasm"
        : file.endsWith(".data")
          ? "application/octet-stream"
          : "text/javascript",
    });
  });
  await p.goto(process.env.SPEECH_TEST_URL || "https://localhost/");
  for (const rate of [1, 0.75]) {
    const result = await p.evaluate(
      (rate) =>
        new Promise((resolve, reject) => {
          const w = new Worker("/piper/kerstin.js");
          w.onerror = (e) => reject(Error(e.message));
          const timeout = setTimeout(() => reject(Error("timeout")), 10000);
          let n = 0;
          w.onmessage = ({ data }) => {
            if (data.loading) return;
            if (data.error) return reject(Error(data.error));
            n++;
            if (!data.last) w.postMessage({ id: 1, next: true });
            if (data.last) {
              clearTimeout(timeout);
              resolve([data.pcm[1], n]);
              w.terminate();
            }
          };
          w.postMessage({
            id: 1,
            text: "Es war früh an diesem Morgen. Gerade zeigten sich die ersten Sonnenstrahlen am Horizont und in Rocky Beach lag alles noch friedlich in den Betten. ".repeat(
              rate === 1 ? 1 : 12,
            ),
            rate,
          });
        }),
      rate,
    );
    assert.ok(Math.abs(result[0] - 1 / rate) < 0.001);
    assert.ok(result[1] >= (rate === 1 ? 2 : 24));
  }
  await p.evaluate(async () => {
    const { audioControls } = await import("/test-controls.js");
    const start = AudioBufferSourceNode.prototype.start;
    window.played = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.played++;
      return start.apply(this, args);
    };
    document.body.replaceChildren(
      audioControls(
        "Es war früh an diesem Morgen. Gerade zeigten sich die ersten Sonnenstrahlen am Horizont und in Rocky Beach lag alles noch friedlich in den Betten. ".repeat(
          4,
        ),
      ),
    );
  });
  await p.getByText("▶ Dinle").click();
  await p.waitForFunction(
    () =>
      window.played >= 12 &&
      document.querySelector(".listen small").textContent === "",
    null,
    { timeout: 10000 },
  );
  assert.equal(downloads, 2);
  console.log("Speech PASS");
} finally {
  await browser.close();
}
