// Classic worker so the Emscripten Piper build can resolve its data files.
importScripts("ort.wasm.min.js", "piper_phonemize.js");
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", self.location.href).href;
const url =
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/kerstin/low/de_DE-kerstin-low.onnx";
let engine, ids;
async function load() {
  let cache;
  try {
    cache = await self.caches?.open("wortblatt-kerstin-v2");
  } catch {}
  async function get(config) {
    const path = config ? "/api/kerstin/config" : "/api/kerstin/model";
    const key = new URL(path, self.location.origin).href;
    const name = config ? "Ses ayarları" : "Ses modeli";
    let last;
    for (const via of ["cache", "app", "direct"]) {
      try {
        let res;
        if (via === "cache") {
          res = await cache?.match(key);
          if (!res) continue;
        } else {
          postMessage({ loading: true });
          const direct = via === "direct";
          res = await fetch(direct ? url + (config ? ".json" : "") : key, {
            credentials: direct ? "omit" : "same-origin",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout?.(120000),
          });
        }
        if (res.status !== 200) throw Error("HTTP " + res.status);
        if (res.headers.get("content-type")?.includes("text/html"))
          throw Error("HTML");
        const value = config ? await res.json() : await res.arrayBuffer();
        if (config) {
          if (
            !value?.espeak?.voice ||
            !value.audio?.sample_rate ||
            !value.inference
          )
            throw Error("config");
        } else if (!value.byteLength || new Uint8Array(value)[0] !== 8)
          throw Error("ONNX");
        if (cache && via !== "cache") {
          try {
            await cache.put(
              key,
              new Response(config ? JSON.stringify(value) : value),
            );
          } catch {}
        }
        return value;
      } catch (e) {
        last = e;
        console.warn(name, via, e);
      }
    }
    throw Error(name + " indirilemedi. Bağlantını ve oturumunu kontrol et.", {
      cause: last,
    });
  }
  const [settings, bytes, phonemes] = await Promise.all([
    get(true),
    get(false),
    createPiperPhonemize({
      print(line) {
        ids = JSON.parse(line).phoneme_ids;
      },
    }).catch(() => {
      throw Error("Almanca okuma dosyaları açılamadı.");
    }),
  ]);
  try {
    const session = await ort.InferenceSession.create(bytes, {
      executionProviders: ["wasm"],
    });
    return { settings, session, phonemes };
  } catch (e) {
    console.warn(e);
    await cache?.delete("/api/kerstin/model").catch(() => {});
    throw Error("Ses modeli açılamadı. Önbellek temizlendi, tekrar dene.");
  }
}
let latest;
onmessage = async ({ data: { id, text, rate } }) => {
  latest = id;
  if (!text) return;
  let ready = false;
  try {
    const { settings, session, phonemes } = await (engine ??= load());
    ready = true;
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
    postMessage({
      id,
      error: ready
        ? "Ses üretilemedi. Daha kısa bir metin dene."
        : error.message,
    });
  }
};
