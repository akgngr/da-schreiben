import { copyFileSync, mkdirSync } from "node:fs";
const dest = "public/piper/";
mkdirSync(dest, { recursive: true });
for (const file of [
  "ort.wasm.min.js",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
])
  copyFileSync("node_modules/onnxruntime-web/dist/" + file, dest + file);
for (const ext of ["data", "js", "wasm"]) {
  const file = "piper_phonemize." + ext;
  copyFileSync(
    "node_modules/@diffusionstudio/piper-wasm/build/" + file,
    dest + file,
  );
}
copyFileSync("src/kerstin.js", dest + "kerstin.js");
