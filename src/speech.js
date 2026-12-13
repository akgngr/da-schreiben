let worker,
  context,
  current,
  serial = 0,
  idle;
export function stopSpeech() {
  window.speechSynthesis?.cancel();
  if (!current) return;
  const old = current;
  current = null;
  worker?.postMessage({ id: ++serial });
  clearTimeout(idle);
  idle = setTimeout(() => {
    worker?.terminate();
    worker = null;
  }, 120000);
  for (const node of old.nodes) node.stop();
  old.status.textContent = "";
  old.stop.hidden = true;
}
function fail(
  reason = "Ses oynatılamadı. Tarayıcı ses izinlerini kontrol et.",
) {
  const item = current;
  worker?.terminate();
  worker = null;
  stopSpeech();
  if (!item) return;
  item.status.textContent = reason;
  if (window.speechSynthesis && window.SpeechSynthesisUtterance)
    item.fallback.hidden = false;
}
function receive({ data }) {
  const item = current;
  if (!item) return;
  if (data.loading) {
    item.status.textContent = "Kerstin indiriliyor…";
    return;
  }
  if (data.id !== item.id) return;
  if (data.error) return fail(data.error);
  try {
    const buffer = context.createBuffer(1, data.pcm.length, data.hz);
    buffer.copyToChannel(data.pcm, 0);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    item.nodes.add(node);
    // Keep at most one segment ahead of playback.
    const advance = () => worker?.postMessage({ id: item.id, next: true });
    const queued = item.nodes.size > 1;
    item.more = !data.last;
    if (!queued && item.more) advance();
    node.onended = () => {
      item.nodes.delete(node);
      if (current !== item) return;
      if (data.last) stopSpeech();
      else if (item.nodes.size && item.more) advance();
    };
    const start = Math.max(context.currentTime, item.next);
    node.start(start);
    item.next = start + buffer.duration + data.pause;
    item.status.textContent = "Kerstin";
  } catch {
    fail();
  }
}
export function audioControls(text) {
  const group = document.createElement("span");
  group.className = "listen";
  const status = document.createElement("small");
  status.role = "status";
  function button(label, fn) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    group.append(b);
    return b;
  }
  let speed;
  function play(rate, native = false) {
    stopSpeech();
    clearTimeout(idle);
    speed = rate;
    fallback.hidden = true;
    stop.hidden = false;
    const item = (current = {
      id: ++serial,
      stop,
      status,
      fallback,
      nodes: new Set(),
      next: 0,
    });
    if (native) {
      const voice = new SpeechSynthesisUtterance(text);
      voice.lang = "de-DE";
      voice.rate = rate;
      voice.onend = () => {
        if (current === item) stopSpeech();
      };
      voice.onerror = () => {
        if (current === item) {
          stopSpeech();
          status.textContent = "Ses kullanılamıyor.";
        }
      };
      speechSynthesis.speak(voice);
      return;
    }
    status.textContent = "Kerstin hazırlanıyor…";
    try {
      context ??= new AudioContext();
      context.resume().catch(() => {
        if (current === item) fail();
      });
      worker ??= new Worker("/piper/kerstin.js?v=3");
      worker.onmessage = receive;
      worker.onerror = () =>
        fail("Kerstin başlatılamadı. Sayfayı yenileyip tekrar dene.");
      worker.postMessage({
        id: item.id,
        text: text.replace(/\s+/gu, " ").trim(),
        rate,
      });
    } catch {
      fail();
    }
  }
  button("▶ Dinle", () => play(1)).title = "Kerstin · Almanca";
  button("Yavaş", () => play(0.75));
  const stop = button("Durdur", stopSpeech);
  const fallback = button("Tarayıcı sesi", () => play(speed, true));
  stop.hidden = fallback.hidden = true;
  group.append(status);
  return group;
}
