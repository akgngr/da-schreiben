import { Editor, Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  createIcons,
  createElement,
  BookOpen,
  Library,
  PanelRight,
  X,
  PenLine,
  BookOpenText,
  Sparkles,
  Plus,
  Bookmark,
  Search,
  Bold,
  Italic,
  Underline,
  Highlighter,
  Pencil,
  CloudCheck,
} from "lucide";
createIcons({
  icons: {
    BookOpen,
    Library,
    PanelRight,
    X,
    PenLine,
    BookOpenText,
    Sparkles,
    Plus,
    Bookmark,
    Search,
  },
});
const $ = (s) => document.querySelector(s);
const sample = {
  title: "Ein Morgen in den Bergen",
  words: [
    ["Sonnenaufgang", "güneşin doğuşu"],
    ["aufbrechen", "yola çıkmak"],
    ["schmalen", "dar (schmal)"],
    ["Aussicht", "manzara"],
    ["Stille", "sessizlik"],
  ],
  doc: "<p>Am frühen Morgen, kurz vor dem Sonnenaufgang, wachte ich auf. Durch das offene Fenster kam die kühle Luft der Berge. Heute wollte ich endlich aufbrechen und den Gipfel erreichen.</p><p>Ich folgte einem schmalen Pfad, der durch den dichten Wald führte. Die ersten Sonnenstrahlen fielen durch die Bäume und tauchten alles in ein warmes, goldenes Licht.</p><p>Nach einer Stunde erreichte ich eine kleine Lichtung. Die Aussicht war atemberaubend. Unter mir lag das Tal, noch in Nebel gehüllt, und in der Ferne konnte ich die schneebedeckten Gipfel sehen.</p><p>Ich setzte mich auf einen Stein und genoss die Stille. Zum ersten Mal seit Wochen hatte ich das Gefühl, wirklich angekommen zu sein.</p>",
};
let page,
  id,
  etag,
  editor,
  timer,
  dirty = false,
  saving,
  mode = 0,
  toastTimer,
  selected;
const lower = (s) => s.toLocaleLowerCase("de");
const find = (w) => page.words.find(([key]) => lower(key) === lower(w));
function toast(msg) {
  clearTimeout(toastTimer);
  $("#toast").textContent = msg;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 3200);
}
async function request(path, data, method = "POST") {
  const res = await fetch(
    "/api/" + path,
    data
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!res.ok)
    throw Error(
      {
        409: "Başka bir sekme bu metni değiştirdi. Yenilemeden önce değişikliklerini kopyala.",
        503: "Bu ortamda Workers AI bağlı değil.",
        403: "Erişim izni gerekli.",
      }[res.status] || "İşlem başarısız (" + res.status + ").",
    );
  return res.json();
}
function changed() {
  if (!dirty) $("#status").textContent = "Kaydediliyor…";
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(save, 500);
}
async function save() {
  if (saving) return saving;
  saving = (async () => {
    while (dirty) {
      dirty = false;
      try {
        page.doc = editor.getJSON();
        etag = (await request("pages/" + id, { etag, page }, "PUT")).etag;
      } catch (e) {
        dirty = true;
        $("#status").textContent = "Tekrar kaydet";
        toast(e.message);
        return false;
      }
    }
    $("#status").replaceChildren(createElement(CloudCheck), "Kaydedildi");
    return true;
  })();
  try {
    return await saving;
  } finally {
    saving = null;
  }
}
$("#status").onclick = save;
window.onbeforeunload = (e) => {
  if (dirty || saving) {
    e.preventDefault();
    e.returnValue = true;
  }
};
document.onvisibilitychange = () => {
  if (document.hidden && dirty) save();
};
const vocabulary = Extension.create({
  name: "vocabulary",
  addProseMirrorPlugins() {
    // ProseMirror shares unchanged nodes between edits. Cache their word ranges.
    let words, terms, cache, previous, decorations;
    return [
      new Plugin({
        props: {
          decorations({ doc }) {
            if (words !== page.words) {
              words = page.words;
              terms = new Set(words.map(([word]) => lower(word)));
              cache = new WeakMap();
              previous = null;
            }
            if (!terms.size) return DecorationSet.empty;
            if (doc === previous) return decorations;
            const marks = [];
            doc.descendants((node, pos) => {
              if (!node.isTextblock) return;
              let ranges = cache.get(node);
              if (!ranges) {
                ranges = [];
                const text = node.textBetween(0, node.content.size, "", " ");
                for (const match of text.matchAll(/[\p{L}\p{M}-]+/gu)) {
                  if (terms.has(lower(match[0])))
                    ranges.push([match.index, match[0]]);
                }
                cache.set(node, ranges);
              }
              for (const [offset, word] of ranges) {
                const start = pos + 1 + offset;
                marks.push(
                  Decoration.inline(start, start + word.length, {
                    class: "known",
                    "data-word": word,
                  }),
                );
              }
              return false;
            });
            previous = doc;
            return (decorations = DecorationSet.create(doc, marks));
          },
        },
      }),
    ];
  },
});
function select(word, focus) {
  hideMenu();
  panel(true);
  selected = find(word)?.[0] || word;
  $("form").hidden = false;
  $("#term").textContent = selected;
  $("#meaning").value = find(word)?.[1] || "";
  $("#remove").hidden = !find(word);
  $("aside").scrollTop = 0;
  if (focus) $("#meaning").focus();
  if (innerWidth <= 850) $("form").scrollIntoView({ block: "center" });
}
function render() {
  $("#total").textContent = page.words.length;
  $("#list").replaceChildren();
  const q = $("#search").value.toLowerCase();
  for (const [w, m] of page.words) {
    if (!(w + " " + m).toLowerCase().includes(q)) continue;
    const b = document.createElement("button"),
      span = document.createElement("span"),
      term = document.createElement("b");
    term.textContent = w;
    span.append(term, m);
    b.append(span, createElement(Pencil));
    b.onclick = () => select(w, true);
    $("#list").append(b);
  }
  if (!$("#list").children.length)
    $("#list").textContent = q
      ? "Sonuç bulunamadı."
      : "Henüz kelime eklenmedi.";
}
$("#search").oninput = render;
$("#cancel").onclick = () => ($("form").hidden = true);
function updateWord(meaning) {
  page.words = page.words.filter(([w]) => w !== selected);
  if (meaning) page.words.unshift([selected, meaning]);
  $("form").hidden = true;
  $("#search").value = "";
  editor.view.dispatch(editor.state.tr);
  render();
  changed();
}
$("form").onsubmit = (e) => {
  e.preventDefault();
  if ($("#meaning").value.trim()) updateWord($("#meaning").value.trim());
};
$("#remove").onclick = () => updateWord();
$("#editor").onclick = (e) => {
  const word = e.target.closest(".known")?.dataset.word;
  if (word && (mode !== 0 || editor.state.selection.empty))
    toast(word + " · " + find(word)[1]);
};
const menu = $("#toolbar");
let frame,
  dragging = false;
function hideMenu() {
  cancelAnimationFrame(frame);
  menu.hidden = true;
}
function updateMenu() {
  const selection = window.getSelection();
  if (
    !editor ||
    mode === 2 ||
    !selection.rangeCount ||
    selection.isCollapsed ||
    !$("#editor").contains(selection.anchorNode) ||
    !$("#editor").contains(selection.focusNode)
  )
    return hideMenu();
  const word = selection.toString().trim();
  const single = /^[\p{L}\p{M}-]{1,80}$/u.test(word);
  if (!single && mode !== 0) return hideMenu();
  const define = $("#define");
  define.hidden = !single;
  define.textContent = single && find(word) ? "Anlamı düzenle" : "Anlam ekle";
  define.onclick = () => select(word, true);
  for (const button of menu.querySelectorAll("[data-mark]")) {
    button.hidden = mode !== 0;
    button.classList.toggle("on", editor.isActive(button.dataset.mark));
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > innerHeight) return hideMenu();
  menu.hidden = false;
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left =
    Math.max(
      8,
      Math.min(innerWidth - width - 8, rect.left + (rect.width - width) / 2),
    ) + "px";
  menu.style.top =
    (rect.top > height + 14
      ? rect.top - height - 8
      : Math.min(innerHeight - height - 8, rect.bottom + 8)) + "px";
}
function scheduleMenu() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(updateMenu);
}
document.addEventListener("selectionchange", () => {
  if (dragging || window.getSelection().isCollapsed) hideMenu();
  else scheduleMenu();
});
document.addEventListener("pointerdown", (e) => {
  dragging = $("#editor").contains(e.target);
  if (!menu.contains(e.target)) hideMenu();
});
document.addEventListener("pointerup", () => {
  if (dragging) scheduleMenu();
  dragging = false;
});
document.addEventListener("pointercancel", () => {
  dragging = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideMenu();
});
window.addEventListener("scroll", hideMenu);
window.addEventListener("resize", hideMenu);
menu.onmousedown = (e) => e.preventDefault();
for (const [icon, title, cmd, mark] of [
  [Bold, "Kalın", "toggleBold", "bold"],
  [Italic, "İtalik", "toggleItalic", "italic"],
  [Underline, "Altı çizili", "toggleUnderline", "underline"],
  [Highlighter, "Vurgula", "toggleHighlight", "highlight"],
]) {
  const b = document.createElement("button");
  b.title = title;
  b.setAttribute("aria-label", title);
  b.dataset.mark = mark;
  b.append(createElement(icon));
  b.onclick = () => {
    editor.chain().focus()[cmd]().run();
    scheduleMenu();
  };
  menu.insertBefore(b, $("#define"));
}
function panel(open) {
  $("aside").hidden = !open;
  $("#panel").setAttribute("aria-expanded", String(open));
}
$("#panel").onclick = () => {
  panel($("aside").hidden);
  if (!$("aside").hidden && innerWidth <= 850) $("aside").scrollIntoView();
};
$("#collapse").onclick = () => {
  panel(false);
  if (innerWidth <= 850) window.scrollTo(0, 0);
};
function switchMode(i) {
  mode = i;
  $("#book").readOnly = i !== 0;
  document
    .querySelectorAll("nav button")
    .forEach((el, j) => el.classList.toggle("active", i === j));
  hideMenu();
  panel(i === 2);
  $("#title").readOnly = i !== 0;
  editor.setEditable(i === 0, false);
  $("#words").hidden = i === 2;
  $("#analysis").hidden = i !== 2;
  $("form").hidden = true;
  if (i === 2 && innerWidth <= 850) $("#analysis").scrollIntoView();
}
document
  .querySelectorAll("nav button")
  .forEach((el, i) => (el.onclick = () => switchMode(i)));
let countTimer;
function count() {
  $("#count").textContent =
    (editor.getText().match(/\S+/g) || []).length + " kelime";
}
function clearFeedback() {
  page.feedback = "";
  $("#feedback").textContent = "";
}
function openPage(data, key = crypto.randomUUID(), tag = null) {
  clearTimeout(timer);
  clearTimeout(countTimer);
  editor?.destroy();
  page = data;
  id = key;
  etag = tag;
  $("#title").value = page.title;
  $("textarea").value = page.summary || "";
  $("#notice").textContent = "";
  $("#lesson").textContent = page.lesson || "";
  $("#feedback").textContent = page.feedback || "";
  $("#search").value = "";
  showHome(false);
  $("#book").value = page.book || "";
  editor = new Editor({
    element: $("#editor"),
    extensions: [StarterKit.configure({ link: false }), Highlight, vocabulary],
    content: page.doc,
    onUpdate() {
      if (page.feedback) clearFeedback();
      if (page.lesson) $("#lesson").textContent = page.lesson = "";
      clearTimeout(countTimer);
      countTimer = setTimeout(count, 350);
      changed();
    },
  });
  switchMode(0);
  render();
  count();
  if (!tag) $("#status").textContent = "Yeni sayfa";
  else $("#status").replaceChildren(createElement(CloudCheck), "Kaydedildi");
}
$("#title").oninput = (e) => {
  page.title = e.target.value;
  changed();
};
$("textarea").oninput = (e) => {
  page.summary = e.target.value;
  clearFeedback();
  changed();
};

function showHome(home) {
  $("header").classList.toggle("home", home);
  $("#home").hidden = !home;
  $("main").hidden = home;
  window.scrollTo(0, 0);
}
$("#book").oninput = (e) => {
  page.book = e.target.value;
  changed();
};
$("#save").onclick = async () => {
  if (!etag && !dirty && !saving) changed();
  if (await save()) toast("Sayfa kitaplığına kaydedildi.");
};
function start(book = "") {
  openPage({
    title: "",
    doc: "",
    words: [],
    book,
    created: new Date().toISOString(),
  });
  $(book ? "#title" : "#book").focus();
}
$("#start").onclick = () => start();
async function load(item) {
  $("#home").inert = true;
  try {
    const data = await request("pages/" + item.id);
    data.page.created ||= item.created;
    openPage(data.page, item.id, data.etag);
  } catch (e) {
    toast(e.message);
  } finally {
    $("#home").inert = false;
  }
}
async function library() {
  showHome(true);
  const tree = $("#pages"),
    resume = $("#resume");
  resume.hidden = true;
  tree.textContent = "Yükleniyor…";
  $("#home").inert = true;
  try {
    const pages = await request("pages");
    tree.replaceChildren();
    $("#books").replaceChildren();
    if (!pages.length) {
      const example = document.createElement("button");
      example.textContent = "Örnek metni aç · " + sample.title;
      example.onclick = () => openPage(structuredClone(sample));
      tree.append("İlk sayfanı kaydettiğinde burada görünecek.", example);
      return;
    }
    resume.hidden = false;
    resume.textContent = "Devam et · " + (pages[0].title || "Başlıksız sayfa");
    resume.onclick = () => load(pages[0]);
    const groups = new Map();
    for (const item of pages) {
      if (!groups.has(item.book)) groups.set(item.book, []);
      groups.get(item.book).push(item);
    }
    for (const [book, items] of groups) {
      if (book) $("#books").append(new Option(book, book));
      const branch = document.createElement("details");
      const summary = document.createElement("summary");
      const count = document.createElement("small");
      count.textContent = items.length;
      summary.append(
        createElement(BookOpen),
        book || "Bağımsız sayfalar",
        count,
      );
      branch.open = book === pages[0].book;
      branch.append(summary);
      items.sort((a, b) => a.created.localeCompare(b.created));
      for (const item of items) {
        const btn = document.createElement("button");
        const date = document.createElement("time");
        date.textContent = new Date(item.date).toLocaleDateString("tr-TR");
        btn.append(item.title || "Başlıksız sayfa", date);
        btn.onclick = () => load(item);
        branch.append(btn);
      }
      const add = document.createElement("button");
      add.append(createElement(Plus), "Yeni sayfa");
      add.onclick = () => start(book);
      branch.append(add);
      tree.append(branch);
    }
  } catch (e) {
    tree.textContent = e.message + " Sayfayı yenile.";
  } finally {
    $("#home").inert = false;
  }
}
$("#library").onclick = async () => {
  if (await save()) await library();
};
async function analyze(study) {
  const text = editor.getText(),
    target = page;
  const summary = study ? "" : page.summary || "";
  if (!text.trim()) return toast("Önce Almanca metnini yaz.");
  if (!study && !summary.trim())
    return toast("Almanca yanıtını veya özetini yaz.");
  if (text.length > 16000)
    return toast("Analiz için metni 16.000 karaktere kısalt.");
  const notice = $("#notice");
  (study ? $("#study") : $("#send")).textContent = "Hazırlanıyor…";
  $("#study").disabled = $("#send").disabled = true;
  notice.textContent = study ? "Çalışma hazırlanıyor…" : "Yanıtın inceleniyor…";
  try {
    const result = await request("analyze", {
      text,
      summary,
      lesson: study ? "" : page.lesson || "",
    });
    if (page !== target) return;
    if (editor.getText() !== text || (!study && page.summary !== summary)) {
      notice.textContent = "Metin değişti. Tekrar deneyebilirsin.";
      return;
    }
    if (study) {
      $("#lesson").textContent = page.lesson = result;
      clearFeedback();
    } else $("#feedback").textContent = page.feedback = result;
    notice.textContent = "";
    changed();
  } catch (e) {
    if (page === target) notice.textContent = e.message;
  } finally {
    $("#study").textContent = "Çalışma hazırla";
    $("#send").textContent = "Yanıtımı değerlendir";
    $("#study").disabled = $("#send").disabled = false;
  }
}
$("#study").onclick = () => analyze(true);
$("#send").onclick = () => analyze(false);
await library();
