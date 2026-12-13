// Classic worker so the Emscripten Piper build can resolve its data files.
importScripts("ort.wasm.min.js", "piper_phonemize.js");
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", self.location.href).href;
const url =
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/kerstin/low/de_DE-kerstin-low.onnx";
let engine, ids;
async function load() {
  const cache = await self.caches
    ?.open("wortblatt-kerstin-v1")
    .catch(() => null);
  const missing = new Set();
  async function get(path) {
    const hit = await cache?.match(path);
    if (hit) return hit;
    missing.add(path);
    postMessage({ loading: true });
    const res = await fetch(path, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw Error("Model unavailable");
    return res;
  }
  const [config, model, phonemes] = await Promise.all([
    get(url + ".json"),
    get(url),
    createPiperPhonemize({
      print(line) {
        ids = JSON.parse(line).phoneme_ids;
      },
    }),
  ]);
  const settings = await config.json();
  const bytes = await model.arrayBuffer();
  const session = await ort.InferenceSession.create(bytes, {
    executionProviders: ["wasm"],
  });
  if (cache) {
    if (missing.has(url))
      await cache.put(url, new Response(bytes)).catch(() => {});
    if (missing.has(url + ".json"))
      await cache
        .put(url + ".json", new Response(JSON.stringify(settings)))
        .catch(() => {});
  }
  return { settings, session, phonemes };
}
let latest;
onmessage = async ({ data: { id, text, rate } }) => {
  latest = id;
  if (!text) return;
  try {
    const { settings, session, phonemes } = await (engine ??= load());
    const { noise_scale, length_scale, noise_w } = settings.inference;
    const chunks = text.match(/.{1,190}(?:[.!?]+\s*|\s+|$)|.{1,190}/gu);
    for (const [index, chunk] of chunks.entries()) {
      if (latest !== id) return;
      ids = null;
      phonemes.callMain([
        "-l",
        settings.espeak.voice,
        "--input",
        JSON.stringify([{ text: chunk.trim() }]),
        "--espeak_data",
        "/espeak-ng-data",
      ]);
      if (!ids?.length) throw Error("No phonemes");
      const { output } = await session.run({
        input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [
          1,
          ids.length,
        ]),
        input_lengths: new ort.Tensor(
          "int64",
          BigInt64Array.of(BigInt(ids.length)),
          [1],
        ),
        scales: new ort.Tensor(
          "float32",
          Float32Array.of(noise_scale, length_scale / rate, noise_w),
          [3],
        ),
      });
      const pcm = output.data.slice();
      postMessage(
        {
          id,
          pcm,
          hz: settings.audio.sample_rate,
          last: index === chunks.length - 1,
        },
        [pcm.buffer],
      );
    }
  } catch (error) {
    console.warn(error);
    postMessage({ id, error: true });
  }
};
