import { audioControls } from "./speech.js";
import { topics, validSelection } from "./sentence.js";

export function readingPanel(request, open, getPageId, difficulty) {
  const root = document.querySelector("#sentence");
  const words = document.querySelector("#words");
  const source = root.querySelector("blockquote");
  const body = root.querySelector("#breakdown");

  let controller, timer, current;
  function reset() {
    clearTimeout(timer);
    window.speechSynthesis?.cancel();
    controller?.abort();
    controller = null;
    current = null;
    root.hidden = true;
  }
  root.querySelector("button").onclick = () => {
    reset();
    words.hidden = false;
  };
  function node(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function display(data) {
    body.replaceChildren(
      node("h3", "Türkçe anlamı"),
      node("p", data.translation),
      node("h3", "Cümle yapısı"),
      node("p", data.structure),
      node("h3", "Kelime kelime"),
    );
    const refresh = node("button", "Yeniden analiz et");
    refresh.title = "Yeni bir AI isteği gönderir";
    refresh.onclick = () => run(current, true);
    body.insertBefore(refresh, body.children[2]);
    const legend = node("small", "");
    const roles = ["Özne", "Fiil", "Akkusativ", "Dativ", "Edat"];
    source.replaceChildren();
    let offset = 0;
    const sentence = current.normalize("NFC").replace(/\s+/gu, " ");
    for (const { form, role } of data.words) {
      const start = sentence.indexOf(form, offset);
      if (start < 0) break;
      const token = node("span", form);
      if (roles.includes(role)) {
        token.dataset.role = role;
        token.title = role;
      }
      source.append(sentence.slice(offset, start), token);
      offset = start + form.length;
    }
    source.append(sentence.slice(offset));
    for (const role of roles) {
      if (!data.words.some((w) => w.role === role)) continue;
      const label = node("span", role);
      label.dataset.role = role;
      legend.append(label, " ");
    }
    body.prepend(legend, audioControls(sentence));
    const tags = node("section", "Zorlandığım konu ");
    for (const topic of topics(data)) {
      const mark = node("button", topic);
      const sync = (toggle) =>
        mark.setAttribute("aria-pressed", difficulty(sentence, topic, toggle));
      sync(false);
      mark.onclick = () => sync(true);
      tags.append(mark);
    }
    body.insertBefore(tags, body.lastElementChild);
    for (const [
      index,
      { form, base, meaning, reason },
    ] of data.words.entries()) {
      const card = document.createElement("div");
      const pair = node("b", form);
      pair.lang = "de";
      if (form !== base) pair.append(node("span", " ← " + base));
      card.append(pair, node("em", meaning), node("p", reason));
      const why = node("button", "Neden böyle?");
      why.onclick = () => {
        const input = node("input", "");
        input.placeholder = "Örn. Burada başka bir hâl olur mu?";
        input.maxLength = 400;
        const ask = node("button", "Sor");
        const answer = node("p", "");
        why.replaceWith(answer, input, ask);
        const signal = controller.signal;
        ask.onclick = async () => {
          ask.disabled = true;
          answer.textContent = "İnceleniyor…";
          try {
            const reply = await request(
              "analyze",
              {
                text: sentence,
                grammar: true,
                message:
                  index +
                  1 +
                  ". sözcük «" +
                  form +
                  "» için Türkçe kısa bir açıklama ve karşı örnek ver. " +
                  (input.value.trim() || "Neden bu biçimde kullanıldı?"),
              },
              "POST",
              signal,
            );
            answer.textContent =
              typeof reply === "string" ? reply : "Sorunu farklı ifade et.";
          } catch (e) {
            answer.textContent = e.message;
          } finally {
            ask.disabled = false;
          }
        };
        input.onkeydown = (e) => {
          if (e.key === "Enter") ask.click();
        };
        ask.click();
      };
      card.append(why);
      body.append(card);
    }
  }
  async function run(text, refresh = false) {
    if (current === text && !refresh) return;
    reset();
    current = text;
    words.hidden = true;
    root.hidden = false;
    source.textContent = text;
    body.textContent = "Cümle inceleniyor…";
    open();
    root.parentElement.scrollTop = 0;
    if (innerWidth <= 850) root.scrollIntoView({ block: "start" });
    if (!validSelection(text)) {
      body.textContent =
        "En fazla 40 kelimelik ve 600 karakterlik bir bölüm seç.";
      return;
    }

    const task = (controller = new AbortController());
    try {
      const pageId = await getPageId();
      if (task.signal.aborted) return;
      const data = await request(
        "sentence",
        { text, pageId, refresh },
        "POST",
        task.signal,
      );
      if (task.signal.aborted) return;
      display(data);
    } catch (error) {
      if (task.signal.aborted) return;
      const retry = node(
        "button",
        refresh ? "Kayıtlı analizi aç" : "Tekrar dene",
      );
      retry.onclick = () => {
        current = null;
        run(text);
      };
      body.replaceChildren(
        node(
          "p",
          error.message.includes("502")
            ? "Cümle tam çözümlenemedi. Tekrar dene veya daha kısa bir bölüm seç."
            : error.message,
        ),
        retry,
      );
    }
  }
  function schedule(text) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (window.getSelection().toString().trim() === text) run(text);
    }, 350);
  }
  return { reset, schedule, run };
}
