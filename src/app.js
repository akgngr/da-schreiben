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
  PanelRight, X,
  PenLine,
  BookOpenText,
  Sparkles,
  Plus,
  Bookmark,
  Search,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  Highlighter,
  List,
  ListOrdered,
  TextQuote,
  Pencil,
  CloudCheck,
} from "lucide";
createIcons({
  icons: {
    BookOpen,
    Library,
    PanelRight, X,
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
  dirty = true;
  $("#status").textContent = "Kaydediliyor…";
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
    return [
      new Plugin({
        props: {
          decorations({ doc }) {
            const marks = [];
            const terms = new Set(page.words.map(([w]) => lower(w)));
            doc.descendants((node, pos) => {
              if (!node.isText) return;
              for (const m of node.text.matchAll(/[\p{L}\p{M}-]+/gu)) {
                if (terms.has(lower(m[0])))
                  marks.push(
                    Decoration.inline(
                      pos + m.index,
                      pos + m.index + m[0].length,
                      { class: "known", "data-word": m[0] },
                    ),
                  );
              }
            });
            return DecorationSet.create(doc, marks);
          },
        },
      }),
    ];
  },
});
function select(word, focus) {
  panel(true);
  selected = find(word)?.[0] || word;
  $("form").hidden = false;
  $("#term").textContent = selected;
  $("#meaning").value = find(word)?.[1] || "";
  $("#remove").hidden = !find(word);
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
  if (word && (mode !== 0 || editor.state.selection.empty)) toast(word + " · " + find(word)[1]);
};
function selection() {
  if (mode === 2 || window.getSelection().isCollapsed) return;
  const { from, to } = editor.state.selection;
  const word = editor.state.doc.textBetween(from, to, " ").trim();
  if (/^[\p{L}\p{M}-]{1,80}$/u.test(word)) select(word, false);
}
let selectionTimer;
$("#editor").ontouchend = () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(selection, 250);
};
$("#editor").onmouseup = () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(selection, 25);
};
$("#editor").onkeyup = selection;
const buttons = [
  [Undo2, "Geri al", "undo"],
  [Redo2, "Yinele", "redo"],
  null,
  [Heading2, "Başlık", "toggleHeading", "heading"],
  [Bold, "Kalın", "toggleBold", "bold"],
  [Italic, "İtalik", "toggleItalic", "italic"],
  [Underline, "Altı çizili", "toggleUnderline", "underline"],
  [Strikethrough, "Üstü çizili", "toggleStrike", "strike"],
  [Highlighter, "Vurgula", "toggleHighlight", "highlight"],
  null,
  [List, "Liste", "toggleBulletList", "bulletList"],
  [ListOrdered, "Numaralı liste", "toggleOrderedList", "orderedList"],
  [TextQuote, "Alıntı", "toggleBlockquote", "blockquote"],
];
for (const item of buttons) {
  if (!item) {
    $("#toolbar").append(document.createElement("span"));
    continue;
  }
  const [icon, title, cmd, mark] = item;
  const b = document.createElement("button");
  b.title = title;
  b.append(createElement(icon));
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () =>
    editor
      .chain()
      .focus()
      [cmd](cmd === "toggleHeading" ? { level: 2 } : undefined)
      .run();
  if (mark) b.dataset.mark = mark;
  $("#toolbar").append(b);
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
  if (innerWidth <= 850) window.scrollTo(0,0);
};
function format(open) {
  $("#toolbar").hidden = !open;
  $("#format").setAttribute("aria-expanded", String(open));
}
$("#format").onmousedown = e => e.preventDefault();
$("#format").onclick = () => format($("#toolbar").hidden);
function switchMode(i) {
  mode = i;
  $("#book").readOnly = i !== 0;
  document
    .querySelectorAll("nav button")
    .forEach((el, j) => el.classList.toggle("active", i === j));
  format(false);
  $("#format").hidden = i !== 0;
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
  editor?.destroy();
  page = data;
  id = key;
  etag = tag;
  $("#title").value = page.title;
  $("textarea").value = page.summary || "";
  $("#feedback").textContent = page.feedback || "";
  $("#search").value = "";
  showHome(false);
  $("#book").value = page.book || "";
  editor = new Editor({
    element: $("#editor"),
    extensions: [StarterKit.configure({ link: false }), Highlight, vocabulary],
    content: page.doc,
    onUpdate() {
      clearFeedback();
      count();
      changed();
    },
    onTransaction({ editor }) {
      document
        .querySelectorAll("[data-mark]")
        .forEach((b) =>
          b.classList.toggle("on", editor.isActive(b.dataset.mark)),
        );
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
  window.scrollTo(0,0);
}
$("#book").oninput = e => {
  page.book = e.target.value;
  changed();
};
$("#save").onclick = async () => {
  if (!etag && !dirty && !saving) changed();
  if (await save()) toast("Sayfa kitaplığına kaydedildi.");
};
function start(book = "") {
  openPage({title:"", doc:"", words:[], book, created:new Date().toISOString()});
  $(book ? "#title" : "#book").focus();
}
$("#start").onclick = () => start();
$("#new").onclick = async () => {
  if (await save()) start(page.book?.trim());
};
async function load(item) {
  $("#home").inert = true;
  try {
    const data = await request("pages/" + item.id);
    data.page.created ||= item.created;
    openPage(data.page, item.id, data.etag);
  } catch(e) { toast(e.message); }
  finally { $("#home").inert = false; }
}
async function library() {
  showHome(true);
  const tree = $("#pages"), resume = $("#resume");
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
      if (book) $("#books").append(new Option(book,book));
      const branch = document.createElement("details");
      const summary = document.createElement("summary");
      const count = document.createElement("small");
      count.textContent = items.length;
      summary.append(createElement(BookOpen), book || "Bağımsız sayfalar", count);
      branch.open = book === pages[0].book;
      branch.append(summary);
      items.sort((a,b)=>a.created.localeCompare(b.created));
      for (const item of items) {
        const btn = document.createElement("button");
        const date = document.createElement("time");
        date.textContent = new Date(item.date).toLocaleDateString("tr-TR");
        btn.append(item.title || "Başlıksız sayfa", date);
        btn.onclick = () => load(item);
        branch.append(btn);
      }
      const add = document.createElement("button");
      add.append(createElement(Plus),"Yeni sayfa");
      add.onclick = () => start(book);
      branch.append(add);
      tree.append(branch);
    }
  } catch(e) {
    tree.textContent = e.message + " Sayfayı yenile.";
  } finally { $("#home").inert = false; }
}
$("#library").onclick = async () => {
  if (await save()) await library();
};
$("#send").onclick = async () => {
  const text = editor.getText(),
    summary = page.summary,
    target = page;
  if (!text.trim() || !summary?.trim())
    return toast("Önce metni ve Almanca özetini yaz.");
  if (text.length > 16000)
    return toast("Analiz için metni 16.000 karaktere kısalt.");
  $("#send").disabled = true;
  $("#feedback").textContent = "İnceleniyor…";
  try {
    const result = await request("analyze", { text, summary });
    if (
      page === target &&
      page.summary === summary &&
      editor.getText() === text
    ) {
      $("#feedback").textContent = page.feedback = result;
      changed();
    }
  } catch (e) {
    if (page === target) $("#feedback").textContent = e.message;
  } finally {
    $("#send").disabled = false;
  }
};
await library();
