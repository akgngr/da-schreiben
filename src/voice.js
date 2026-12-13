import { audioControls } from "./speech.js";
import { tokens } from "./sentence.js";
import { compare } from "./compare.js";

const $ = (s) => document.querySelector(s);
function el(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
export function voicePanel(request, context, changed, ensureSaved) {
  const root = $("#voice"),
    record = $("#record"),
    evaluate = $("#evaluate"),
    player = $("#voice audio"),
    status = $("#voiceStatus"),
    feedback = $("#feedback"),
    history = $("#attempts"),
    keep = $("#keepAudio");
  let recorder,
    timer,
    source,
    blob,
    seconds,
    controller,
    busy = false;
  const active = () => !root.hidden;
  function release() {
    clearInterval(timer);
    if (recorder) {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach((t) => t.stop());
      recorder = null;
    }
  }
  function clearAudio() {
    player.pause();
    if (player.src) URL.revokeObjectURL(player.src);
    player.removeAttribute("src");
    player.hidden = evaluate.hidden = true;
    blob = null;
  }
  function reset() {
    controller?.abort();
    release();
    clearAudio();
    root.querySelectorAll("audio").forEach((a) => a.pause());
    window.speechSynthesis?.cancel();
    root.hidden = true;
    keep.checked = false;
    source = "";
    busy = false;
    $("#readVoice").setAttribute("aria-pressed", false);
    $("#readText").setAttribute("aria-pressed", true);
  }
  function lock(value) {
    busy = value;
    keep.disabled = record.disabled = evaluate.disabled = value;
    $("#shadow").inert = history.inert = feedback.inert = !!value;
  }
  function select(text) {
    if (busy || recorder) return;
    text = text.trim().replace(/\s+/gu, " ");
    if (source === text && text) return;
    controller?.abort();
    controller = new AbortController();
    clearAudio();
    feedback.replaceChildren();
    source = text;
    const valid =
      text.length <= 1500 &&
      tokens(text).length > 0 &&
      tokens(text).length <= 150;
    $("#voice blockquote").textContent = valid ? text : "";
    $("#shadow").replaceChildren(...(valid ? [audioControls(text)] : []));
    status.textContent = valid
      ? "En fazla 90 saniye"
      : "1–150 kelimelik bir bölüm seç (en fazla 1500 karakter).";
    lock(false);
    record.disabled = !valid;
    record.textContent = "Kaydı başlat";
    renderHistory();
  }
  function open(text) {
    root.hidden = false;
    $("#readVoice").setAttribute("aria-pressed", true);
    $("#readText").setAttribute("aria-pressed", false);
    select(text);
    $("#side").scrollTop = 0;
  }
  function report(item) {
    const { edits, score } = compare(item.source, item.heard);
    const box = el("div", "");
    box.append(
      el("h3", "%" + score + " metin uyumu · " + item.speed + " kelime/dk"),
      el(
        "small",
        "Bu ölçüm yazıya çevrilen metne dayanır. Ses tanıma yanılabilir.",
      ),
      el("h4", "Algılanan metin"),
      el("p", item.heard),
    );
    for (const { expected, heard } of edits) {
      const row = el("div", "");
      row.className = "difference";
      row.append(
        el(
          "small",
          !expected ? "Eklenen" : !heard ? "Atlanan" : "Farklı algılanan",
        ),
        el("strong", expected || heard),
      );
      if (expected && heard) row.append(" → " + heard);
      if (expected) row.append(audioControls(expected));
      box.append(row);
    }
    box.append(
      el("h4", "Okuma koçu"),
      el(
        "p",
        item.tip || "Koç yanıt veremedi. Metni yavaş dinleyip tekrar dene.",
      ),
    );
    return box;
  }
  function renderHistory() {
    history.replaceChildren();
    const { page, id } = context();
    const all = page.readings || [];
    const list = all.filter((r) => r.source === source);
    if (list.length) {
      history.append(el("h3", "Bu metindeki ilerlemem"));
      for (const r of list.slice(0, 7).reverse()) {
        const row = el("div", new Date(r.date).toLocaleDateString("tr-TR"));
        const bar = el("progress", "");
        bar.max = 100;
        bar.value = compare(source, r.heard).score;
        row.className = "voiceBar";
        row.append(bar, " %" + bar.value);
        history.append(row);
      }
    }
    const counts = new Map();
    for (const r of all)
      for (const { expected } of compare(r.source, r.heard).edits) {
        if (expected) counts.set(expected, (counts.get(expected) || 0) + 1);
      }
    const hard = [...counts]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1]);
    if (hard.length) {
      history.append(el("h3", "Telaffuz defterim"));
      for (const [w, n] of hard) {
        const line = el("div", w + " · " + n);
        line.append(audioControls(w));
        history.append(line);
      }
    }
    if (!all.length) return;
    history.append(el("h3", "Sayfanın okuma geçmişi"));
    for (const r of all) {
      const detail = el("details", "");
      detail.append(
        el(
          "summary",
          new Date(r.date).toLocaleString("tr-TR") +
            " · " +
            r.source.slice(0, 44),
        ),
      );
      detail.ontoggle = () => {
        if (!detail.open || detail.children.length > 1) return;
        const again = el("button", "Bu bölümü tekrar oku");
        again.onclick = () => {
          if (!busy && !recorder) {
            select(r.source);
            root.scrollIntoView({ block: "start" });
          }
        };
        detail.append(el("p", r.source), again);
        if (r.file) {
          const audio = el("audio", "");
          audio.controls = true;
          audio.preload = "none";
          audio.src = "/api/voice/" + id + "/" + r.file;
          detail.append(audio);
        }
        const remove = el("button", "Denemeyi sil");
        remove.onclick = async () => {
          if (!confirm("Bu deneme ve varsa ses kaydı silinsin mi?")) return;
          try {
            if (r.file)
              await request("voice/" + id + "/" + r.file, {}, "DELETE");
            if (context().page !== page) return;
            page.readings = page.readings.filter((x) => x !== r);
            changed();
            renderHistory();
          } catch (e) {
            status.textContent = e.message;
          }
        };
        detail.append(report(r), remove);
      };
      history.append(detail);
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && recorder?.state === "recording") recorder.stop();
  });
  record.onclick = async () => {
    if (recorder) {
      record.disabled = true;
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status.textContent =
        "Mikrofon için HTTPS ve kayıt destekleyen bir tarayıcı gerekli.";
      return;
    }
    const signal = controller.signal;
    lock(true);
    window.speechSynthesis?.cancel();
    root.querySelectorAll("audio").forEach((a) => a.pause());
    status.textContent = "Mikrofon izni bekleniyor…";
    let stream;
    try {
      const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!type) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        lock(false);
        status.textContent = "Kayıt için sekmeyi açık tut.";
        return;
      }
      const chunks = [];
      recorder = new MediaRecorder(stream, {
        mimeType: type,
        audioBitsPerSecond: 64000,
      });
      const start = performance.now();
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        seconds = (performance.now() - start) / 1000;
        release();
        lock(false);
        record.textContent = "Tekrar oku";
        blob = new Blob(chunks, { type });
        if (!blob.size || blob.size > 4200000 || seconds < 0.5) {
          status.textContent = "Kayıt çok kısa veya büyük. Tekrar dene.";
          return;
        }
        player.src = URL.createObjectURL(blob);
        player.hidden = evaluate.hidden = false;
        status.textContent = "Kayıt hazır · " + seconds.toFixed(1) + " sn";
      };
      recorder.start();
      clearAudio();
      feedback.replaceChildren();
      record.disabled = false;
      record.textContent = "■ Kaydı durdur";
      status.textContent = "Kayıt başladı";
      timer = setInterval(() => {
        const elapsed = Math.floor((performance.now() - start) / 1000);
        status.textContent = elapsed + " / 90 sn";
        if (elapsed >= 90 && recorder.state === "recording") recorder.stop();
      }, 500);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (signal.aborted) return;
      release();
      lock(false);
      status.textContent =
        e.name === "NotAllowedError"
          ? "Tarayıcıdan mikrofon izni ver."
          : "Mikrofon açılamadı. Cihazını ve tarayıcı desteğini kontrol et.";
    }
  };
  evaluate.onclick = async () => {
    const { page, id } = context(),
      signal = controller.signal;
    lock(true);
    status.textContent = "Almanca kayıt çözümleniyor…";
    try {
      await ensureSaved();
      if (signal.aborted) return;
      const audio = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      if (signal.aborted) return;
      const data = await request(
        "voice/" + id,
        { source, audio, type: blob.type, keep: keep.checked },
        "POST",
        signal,
      );
      if (signal.aborted) return;
      const item = {
        ...data,
        source,
        date: Date.now(),
        speed: Math.round((tokens(data.heard).length * 60) / seconds),
      };
      (page.readings ??= []).unshift(item);
      changed();
      feedback.replaceChildren(report(item));
      renderHistory();
      status.textContent = data.file
        ? "Ses kaydı R2’de saklandı."
        : "Ses dosyası kalıcı olarak saklanmadı.";
      evaluate.hidden = true;
    } catch (e) {
      if (!signal.aborted)
        status.textContent = e.message.includes("422")
          ? "Konuşma algılanamadı. Tekrar oku."
          : e.message;
    } finally {
      if (!signal.aborted) lock(false);
    }
  };
  return { reset, select, open, active };
}
