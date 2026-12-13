import { tokens } from "./sentence.js";
import { audioControls } from "./speech.js";

const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
export const study = (p) => (p.study ??= { cards: [], hard: [], seconds: {} });
export function record(p, q, a, type, remove = false) {
  const cards = study(p).cards;
  const i = cards.findIndex((c) => c.q === q && c.type === type);
  if (remove) {
    if (i >= 0) cards.splice(i, 1);
    return;
  }
  const item = { q, a, type, level: 0, due: day(1) };
  if (i >= 0) cards[i] = item;
  else cards.push(item);
}
export function lookupCard(p, [q, a]) {
  const cards = study(p).cards;
  const match = () => cards.find((c) => c.type === "word" && c.q === q);
  if (!match()) record(p, q, a, "word");
  const card = match();
  card.hits = (card.hits || 0) + 1;
  if (card.hits >= 2) Object.assign(card, { level: 0, due: day(), hits: 0 });
}
export function grade(card, ok) {
  card.level = ok ? Math.min(card.level + 1, 4) : 0;
  card.due = day([1, 3, 7, 14, 14][card.level]);
  card.hits = 0;
}
function el(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function action(text, fn) {
  const b = el("button", text);
  b.onclick = fn;
  return b;
}
function notebook(root, entries, pages) {
  const groups = new Map();
  for (const entry of entries) {
    const p = pages.get(entry.id);
    if (!p) continue;
    for (const tag of entry.tags) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push({ ...entry, p });
    }
  }
  if (!groups.size)
    root.textContent =
      "Oku modunda bir cümle seç. Analizlerin burada konulara ayrılacak.";
  for (const [tag, list] of groups) {
    const d = el("details", "");
    d.append(el("summary", tag + " · " + list.length));
    d.ontoggle = () => {
      if (!d.open || d.children.length > 1) return;
      for (const { p, sentence, translation, structure } of list) {
        const row = el("section", "");
        row.append(
          el(
            "small",
            [p.book, p.title || "Başlıksız"].filter(Boolean).join(" / "),
          ),
          el("h3", sentence),
          audioControls(sentence),
          el("p", translation),
          el("p", structure),
        );
        d.append(row);
      }
    };
    root.append(d);
  }
}
function stats(root, rows) {
  const days = Array.from({ length: 7 }, (_, i) => day(i - 6));
  const seconds = days.map(() => 0),
    hard = new Map(),
    learned = new Set();
  const content = (n) =>
    n.text ??
    (n.content || [])
      .map(content)
      .join(n.type === "paragraph" || n.type === "heading" ? "" : " ");
  let count = 0;
  for (const { page } of rows) {
    count += tokens(content(page.doc)).length;
    const data = study(page);
    for (const c of data.cards)
      if (c.type === "word" && c.level >= 3) learned.add(c.q.toLowerCase());
    for (const [, topic] of data.hard)
      hard.set(topic, (hard.get(topic) || 0) + 1);
    days.forEach((date, i) => (seconds[i] += data.seconds[date] || 0));
  }
  root.append(
    el("h3", count + " kelime yazdın · " + learned.size + " kelime öğrendin"),
    el("small", "Üç başarılı tekrara ulaşan farklı kelimeler sayılır."),
    el("h3", "Son 7 gün · aktif çalışma"),
  );
  const chart = el("div", "");
  chart.className = "week";
  seconds.forEach((s, i) => {
    const col = el("div", ""),
      bar = el("div", "");
    bar.style.height = 2 + (90 * s) / Math.max(1, ...seconds) + "px";
    col.append(
      s < 60 ? s + " sn" : Math.round(s / 60) + " dk",
      bar,
      days[i].slice(8) + "." + days[i].slice(5, 7),
    );
    chart.append(col);
  });
  root.append(chart, el("h3", "Zorlandığım konular"));
  if (!hard.size)
    root.append("Analizde zorlandığın konuları işaretleyebilirsin.");
  for (const [tag, n] of [...hard].sort((a, b) => b[1] - a[1]))
    root.append(el("p", tag + " · " + n + " cümle"));
}
function reviews(root, rows, request, dialog) {
  for (const { page } of rows) {
    const cards = study(page).cards;
    const known = new Set(
      cards.filter((c) => c.type === "word").map((c) => c.q),
    );
    for (const [q, a] of page.words) {
      if (!known.has(q))
        cards.push({ q, a, type: "word", level: 0, due: day() });
    }
  }
  const cards = rows
    .flatMap((row) => study(row.page).cards.map((card) => ({ row, card })))
    .sort((a, b) => a.card.due.localeCompare(b.card.due));
  let queue = cards.filter((x) => x.card.due <= day());
  if (!cards.length) {
    root.textContent =
      "Kaydettiğin kelimeler ve zorlandığın alıştırmalar burada görünecek.";
    return;
  }
  function next() {
    const current = queue.shift();
    if (!current) {
      root.textContent = "Bu tur tamamlandı. ✦";
      return;
    }
    const { row, card } = current;
    const reveal = action("Yanıtı göster", () => {
      reveal.replaceWith(
        el("p", card.a),
        action("Tekrar çalış", () => mark(false)),
        action("Bildim", () => mark(true)),
      );
    });
    root.replaceChildren(
      el(
        "small",
        [row.page.book, row.page.title, queue.length + 1 + " kart kaldı"]
          .filter(Boolean)
          .join(" · "),
      ),
      el("h3", card.q),
      reveal,
    );
    async function mark(ok) {
      root.textContent = "Kaydediliyor…";
      dialog.querySelector("button").disabled = true;
      dialog.oncancel = (e) => e.preventDefault();
      try {
        grade(card, ok);
        row.etag = (
          await request(
            "pages/" + row.id,
            { page: row.page, etag: row.etag },
            "PUT",
          )
        ).etag;
        next();
      } catch (e) {
        root.textContent = e.message;
      } finally {
        dialog.querySelector("button").disabled = false;
        dialog.oncancel = null;
      }
    }
  }
  if (queue.length) next();
  else
    root.append(
      el(
        "p",
        "Bugünkü tekrarların tamam. Sıradaki tarih " +
          cards[0].card.due.split("-").reverse().join("."),
      ),
      action("Şimdi çalış", () => {
        queue = cards;
        next();
      }),
    );
}
export function setupStudy(pages, request, reload) {
  const dialog = document.querySelector("#progress");
  const menu = document.querySelector("#tools");
  menu.hidden = !pages.length;
  for (const button of menu.children)
    button.onclick = async () => {
      const root = el("div", "");
      dialog.replaceChildren(
        action("Kapat", () => dialog.close()),
        el("h2", button.textContent),
        root,
      );
      dialog.onclose = () => {
        window.speechSynthesis?.cancel();
        if (button.id === "reviews") reload();
      };
      dialog.showModal();
      root.textContent = "Yükleniyor…";
      try {
        if (button.id === "notebook") {
          const entries = [];
          let cursor = "";
          do {
            const chunk = await request(
              "notebook?cursor=" + encodeURIComponent(cursor),
            );
            if (!root.isConnected || !dialog.open) return;
            entries.push(...chunk.entries);
            cursor = chunk.cursor;
          } while (cursor);
          root.replaceChildren();
          notebook(root, entries, new Map(pages.map((p) => [p.id, p])));
        } else {
          const rows = [];
          for (let i = 0; i < pages.length; i += 5) {
            rows.push(
              ...(await Promise.all(
                pages.slice(i, i + 5).map(async ({ id }) => ({
                  id,
                  ...(await request("pages/" + id)),
                })),
              )),
            );
            if (!root.isConnected || !dialog.open) return;
          }
          root.replaceChildren();
          if (button.id === "reviews") reviews(root, rows, request, dialog);
          else stats(root, rows);
        }
      } catch (e) {
        root.textContent = e.message;
      }
    };
}
