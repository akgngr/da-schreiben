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
      enableCpuMemArena: false,
      enableMemPattern: false,
    });
    return { settings, session, phonemes };
  } catch (e) {
    console.warn(e);
    await cache?.delete("/api/kerstin/model").catch(() => {});
    throw Error("Ses modeli açılamadı. Önbellek temizlendi, tekrar dene.");
  }
}
// Prefer punctuation, then the nearest word break. A long compound may
// remain intact unless even that single word fails inference.
function divide(text, force = false) {
  const chars = Array.from(text);
  const mid = chars.length / 2;
  let cut = 0,
    best = Infinity;
  for (let i = 1; i < chars.length; i++) {
    if (!/\s/u.test(chars[i])) continue;
    const cost = Math.abs(i - mid) - (/[,;:]/.test(chars[i - 1]) ? mid / 2 : 0);
    if (cost < best) {
      best = cost;
      cut = i;
    }
  }
  if (!cut && force && chars.length > 1) cut = Math.ceil(mid);
  return cut
    ? [chars.slice(0, cut).join("").trim(), chars.slice(cut).join("").trim()]
    : null;
}
function pieces(text) {
  const sentences =
    typeof Intl.Segmenter === "function"
      ? Array.from(
          new Intl.Segmenter("de", { granularity: "sentence" }).segment(text),
          (s) => s.segment.trim(),
        )
      : text.split(/(?<=[.!?])\s+/u);
  return sentences.filter((s) => /[\p{L}\p{N}]/u.test(s));
}
let job;
onmessage = async ({ data: { id, text, rate, next } }) => {
  if (!next) {
    job = null;
    if (!text) return;
    job = { id, rate, queue: pieces(text), running: false };
  }
  const task = job;
  if (!task || task.id !== id || task.running) return;
  task.running = true;
  let ready = false;
  try {
    const { settings, session, phonemes } = await (engine ??= load());
    ready = true;
    const { noise_scale, length_scale, noise_w } = settings.inference;
    const queue = task.queue;
    while (queue.length && job === task) {
      const chunk = queue.shift();
      const halves = divide(chunk);
      if (chunk.length > 58 && halves) {
        queue.unshift(...halves);
        continue;
      }
      let pcm;
      try {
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
        if (ids.length > 128 && halves) {
          queue.unshift(...halves);
          continue;
        }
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
            Float32Array.of(noise_scale, length_scale / task.rate, noise_w),
            [3],
          ),
        });
        pcm = output.data.slice();
        output.dispose();
        if (!pcm.length || !pcm.every(Number.isFinite))
          throw Error("Invalid waveform");
      } catch (error) {
        const smaller =
          halves ?? (chunk.length > 12 ? divide(chunk, true) : null);
        if (!smaller) throw error;
        queue.unshift(...smaller);
        continue;
      }
      if (job !== task) return;
      const last = !queue.length;
      postMessage(
        {
          id,
          pcm,
          hz: settings.audio.sample_rate,
          last,
          pause: /[.!?…]["»“”]*$/u.test(chunk) ? 0.18 : 0.035,
        },
        [pcm.buffer],
      );
      if (last) job = null;
      return;
    }
    if (job === task) throw Error("No readable words");
  } catch (error) {
    console.warn(error);
    if (job === task)
      postMessage({
        id,
        error: ready
          ? "Kerstin bu bölümü okuyamadı. Tarayıcı sesiyle deneyebilirsin."
          : error.message,
      });
  } finally {
    task.running = false;
  }
};
