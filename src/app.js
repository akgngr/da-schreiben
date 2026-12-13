import { voicePanel } from "./voice.js";
import { study, setupStudy, record, lookupCard } from "./study.js";
import { readingPanel } from "./reading.js";
import { tokens } from "./sentence.js";
import {
  gameDock,
  renderGame,
  prepare,
  describe,
  fallbackGame,
  localGame,
  modes,
} from "./games.js";
import { activityType } from "./exercises.js";
import { installBlocks } from "./blocks.js";
import { Editor, Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  createIcons,
  createElement,
  BookOpen,
  ArrowLeft,
  GripVertical,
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
  FileText,
  Trash2,
  ChevronRight,
} from "lucide";
createIcons({
  icons: {
    BookOpen,
    ArrowLeft,
    GripVertical,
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
function place(el, rect) {
  const { width, height } = el.getBoundingClientRect();
  el.style.left =
    Math.max(
      8,
      Math.min(innerWidth - width - 8, rect.left + (rect.width - width) / 2),
    ) + "px";
  el.style.top =
    Math.max(
      8,
      rect.top > height + 12
        ? rect.top - height - 10
        : Math.min(innerHeight - height - 8, rect.bottom + 10),
    ) + "px";
}
function toast(msg, anchor) {
  const box = $("#toast");
  box.removeAttribute("style");
  box.classList.toggle("anchored", !!anchor);
  clearTimeout(toastTimer);
  $("#toast").textContent = msg;
  $("#toast").hidden = false;
  if (anchor) place(box, anchor.getBoundingClientRect());
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 3200);
}
async function request(path, data, method = "POST", signal) {
  const res = await fetch(
    "/api/" + path,
    data
      ? {
          method,
          signal,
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
let lastActivity = 0,
  activeSeconds = 0;
for (const event of ["pointerdown", "keydown", "wheel", "touchmove"])
  document.addEventListener(event, () => (lastActivity = Date.now()), {
    passive: true,
  });
function flushTime() {
  if (!activeSeconds) return;
  const seconds = study(page).seconds;
  const today = new Date().toLocaleDateString("sv-SE");
  seconds[today] = (seconds[today] || 0) + activeSeconds;
  activeSeconds = 0;
  changed();
}
setInterval(() => {
  if (
    !document.hidden &&
    !$("main").hidden &&
    etag &&
    Date.now() - lastActivity < 60000
  ) {
    if (++activeSeconds >= 60) flushTime();
  }
}, 1000);
document.onvisibilitychange = () => {
  if (document.hidden) flushTime();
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
let lookupId = 0;
async function lookup(word) {
  const n = ++lookupId;
  const list = $("#suggestions");
  list.textContent = "Sözlükte aranıyor…";
  try {
    const options = await request(
      "dictionary?word=" + encodeURIComponent(word),
    );
    if (n !== lookupId) return;
    list.textContent = options.length
      ? ""
      : "Eşleşme yok. Anlamı kendin yazabilirsin.";
    for (const option of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = option;
      b.onclick = () => {
        $("#meaning").value = option;
        $("#meaning").focus();
      };
      list.append(b);
    }
  } catch {
    if (n === lookupId)
      list.textContent = "Sözlük açılamadı. Anlamı kendin yazabilirsin.";
  }
}
function select(word, rect) {
  hideMenu();
  $("#toast").hidden = true;
  selected = find(word)?.[0] || word;
  $("form").hidden = false;
  $("#term").textContent = selected;
  $("#meaning").value = find(word)?.[1] || "";
  $("#remove").hidden = !find(word);
  lookup(word).then(() => {
    if (!$("form").hidden && selected === word) place($("form"), rect);
  });
  place($("form"), rect);
  $("#meaning").focus({ preventScroll: true });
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
    b.onclick = () => select(w, b.getBoundingClientRect());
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
  record(page, selected, meaning, "word", !meaning);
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
  if (
    word &&
    !sentenceGesture &&
    (mode !== 0 || editor.state.selection.empty)
  ) {
    lookupCard(page, find(word));
    changed();
    toast(word + " · " + find(word)[1], e.target.closest(".known"));
  }
};
const reading = readingPanel(
  request,
  () => panel(true),
  async () => {
    const pageId = id;
    if (!etag && !dirty && !saving) changed();
    if ((dirty || saving) && !(await save()))
      throw Error("Önce sayfayı kaydetmeyi tekrar dene.");
    return pageId;
  },
  (sentence, topic, toggle) => {
    const hard = study(page).hard;
    const i = hard.findIndex(([s, t]) => s === sentence && t === topic);
    if (!toggle) return i >= 0;
    if (i < 0) hard.push([sentence, topic]);
    else hard.splice(i, 1);
    changed();
    return i < 0;
  },
);
const voice = voicePanel(
  request,
  () => ({ page, id }),
  changed,
  async () => {
    if (!etag && !dirty && !saving) changed();
    if (!(await save())) throw Error("Önce sayfayı kaydetmeyi tekrar dene.");
  },
);
$("#readVoice").onclick = () => {
  if (voice.active()) return;
  const text = !$("#sentence").hidden
    ? $("#sentence blockquote").textContent
    : editor.getText().trim().split(/\n+/)[0];
  reading.reset();
  $("#words").hidden = true;
  voice.open(text);
};
$("#readText").onclick = () => {
  if (!voice.active()) return;
  const text = $("#voice blockquote").textContent;
  voice.reset();
  $("#words").hidden = false;
  if (tokens(text).length >= 2 && tokens(text).length <= 40) reading.run(text);
};
const menu = $("#toolbar");
let selectionStart,
  sentenceGesture = false;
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
  if (
    mode === 1 &&
    (voice.active()
      ? tokens(word).length > 0
      : sentenceGesture && tokens(word).length >= 2)
  ) {
    hideMenu();
    $("#toast").hidden = true;
    if (voice.active()) voice.select(word);
    else reading.schedule(word);
    return;
  }
  const single = /^[\p{L}\p{M}-]{1,80}$/u.test(word);
  if (!single && mode !== 0) return hideMenu();
  const define = $("#define");
  define.hidden = !single;
  define.textContent = single && find(word) ? "Anlamı düzenle" : "Anlam ekle";
  define.onclick = () => select(word, rect);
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
  if (!e.target.closest("#definition,#toolbar")) $("form").hidden = true;
  $("#toast").hidden = true;
  dragging = $("#editor").contains(e.target);
  sentenceGesture = false;

  selectionStart = dragging ? [e.clientX, e.clientY] : null;
  if (!menu.contains(e.target)) hideMenu();
});
document.addEventListener("pointerup", (e) => {
  sentenceGesture =
    selectionStart &&
    Math.hypot(e.clientX - selectionStart[0], e.clientY - selectionStart[1]) >
      3;
  // Chromium can start a read-only selection at the first mousemove.
  // Restore the actual press position, including on formatted words.
  if (
    mode === 1 &&
    sentenceGesture &&
    dragging &&
    e.pointerType === "mouse" &&
    !e.shiftKey
  ) {
    const sel = window.getSelection();
    const start = editor.view.posAtCoords({
      left: selectionStart[0],
      top: selectionStart[1],
    });
    if (start && sel.focusNode && $("#editor").contains(sel.focusNode)) {
      const anchor = editor.view.domAtPos(start.pos);
      sel.setBaseAndExtent(
        anchor.node,
        anchor.offset,
        sel.focusNode,
        sel.focusOffset,
      );
    }
  }
  if (dragging) scheduleMenu();
  dragging = false;
});
document.addEventListener("pointercancel", () => {
  dragging = false;
});
document.addEventListener("keydown", (e) => {
  if (e.shiftKey) sentenceGesture = true;
  if (e.key === "Escape") {
    hideMenu();
    $("form").hidden = true;
    $("#toast").hidden = true;
  }
});
window.addEventListener("scroll", () => {
  hideMenu();
  $("#toast").hidden = true;
});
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
  if (!open) {
    clearTimeout(autoTimer);
    voice.reset();
    reading.reset();
    $("#words").hidden = mode === 2;
  } else if (mode === 2) scheduleTraining();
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
  reading.reset();
  voice.reset();
  $("#readTabs").hidden = i !== 1;
  mode = i;
  window.getSelection()?.removeAllRanges();
  $("#panel").hidden = i === 0;
  blocks.close();
  $("#toast").hidden = true;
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
  if (i !== 0) count();
  if (i === 2) renderChat();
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
function openPage(data, key = crypto.randomUUID(), tag = null) {
  clearTimeout(timer);
  clearTimeout(countTimer);
  editor?.destroy();
  page = data;
  lastActivity = Date.now();
  activeSeconds = 0;
  id = key;
  etag = tag;
  $("#title").value = page.title;
  pending = null;
  page.chat ??= [];
  $("#draft").readOnly = false;
  $("#draft").value = page.draft || "";
  const old = [page.lesson, page.summary, page.feedback]
    .filter(Boolean)
    .join("\n\n");
  $("#archive").hidden = !old;
  $("#archive").open = false;
  $("#archive div").textContent = old;
  $("#notice").textContent = "";
  $("#retry").hidden = true;
  $("#search").value = "";
  showHome(false);
  document.title = (page.title || "Başlıksız sayfa") + " · Wortblatt";
  editor = new Editor({
    element: $("#editor"),
    editorProps: { attributes: { "aria-label": "Almanca metin" } },
    extensions: [StarterKit.configure({ link: false }), Highlight, vocabulary],
    content: page.doc,
    onUpdate() {
      blocks.update();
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
$("#title").onkeydown = (e) => {
  if (!mode && e.key === "Enter") {
    e.preventDefault();
    editor.commands.focus("start");
  }
};
$("#title").oninput = (e) => {
  page.title = e.target.value;
  document.title = (page.title || "Başlıksız sayfa") + " · Wortblatt";
  changed();
};
function showHome(home) {
  $("form").hidden = true;
  $("#toast").hidden = true;
  if (home) {
    hideMenu();
    voice.reset();
    reading.reset();
    clearTimeout(autoTimer);
    document.title = "Wortblatt · Kitaplığım";
    blocks.close();
  }
  $("header").classList.toggle("home", home);
  $("#home").hidden = !home;
  $("main").hidden = home;
  window.scrollTo(0, 0);
}
const blocks = installBlocks(
  () => editor,
  () => mode === 0,
);
const bookNames = new Set();
$("#newBook").onclick = () => {
  $("#book").value = "";
  $("#book").setCustomValidity("");
  $("#create").showModal();
  $("#book").focus();
};
$("#dismiss").onclick = () => $("#create").close();
$("#book").onkeydown = (e) => {
  if (e.key === "Enter") $("#createBook").click();
};
$("#createBook").onclick = () => {
  const name = $("#book").value.trim();
  $("#book").setCustomValidity(
    !name
      ? "Kitap adı yaz."
      : bookNames.has(name)
        ? "Bu kitap zaten var. Kitaplıktan sayfa ekleyebilirsin."
        : "",
  );
  if (!$("#book").reportValidity()) return;
  $("#create").close();
  start(name);
  changed();
};
function start(book = "") {
  openPage({
    title: "",
    doc: "",
    words: [],
    book,
    created: new Date().toISOString(),
  });
  $("#title").focus();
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
function manageBook(book, items, remove) {
  const dialog = $("#manage"),
    input = $("#renameInput"),
    apply = $("#applyBook");
  $("#manageTitle").textContent = remove
    ? "Kitabı silmek istediğine emin misin?"
    : "Kitabın adını değiştir";
  $("#warning").textContent = remove
    ? "“" +
      book +
      "” kitabı ve içindeki " +
      items.length +
      " sayfa, kayıtlı cümle analizleri, kelime notları ve sohbetlerle birlikte kalıcı olarak silinecek. Bu işlem geri alınamaz."
    : "Yeni ad kitabın tüm sayfalarında görünecek.";
  $("#renameLabel").hidden = remove;
  input.value = book;
  input.setCustomValidity("");
  apply.textContent = remove ? "Kitabı sil" : "Adı kaydet";
  apply.classList.toggle("danger", remove);
  $("#cancelBook").onclick = () => dialog.close();
  input.onkeydown = (e) => {
    if (!remove && e.key === "Enter") apply.click();
  };
  dialog.oncancel = (e) => {
    if (apply.disabled) e.preventDefault();
  };
  apply.onclick = async () => {
    const name = input.value.trim();
    if (!remove) {
      input.setCustomValidity(
        !name
          ? "Kitap adı yaz."
          : bookNames.has(name)
            ? "Bu ad zaten kullanılıyor."
            : "",
      );
      if (!input.reportValidity()) return;
    }
    const versions = Object.fromEntries(
      items.map((item) => [item.id, item.etag]),
    );
    apply.disabled = $("#cancelBook").disabled = input.disabled = true;
    apply.textContent = remove ? "Siliniyor…" : "Kaydediliyor…";
    let message;
    try {
      await request(
        "books",
        { book, versions, name: remove ? undefined : name },
        remove ? "DELETE" : "PATCH",
      );
      message = remove ? "Kitap silindi." : "Kitabın adı değiştirildi.";
    } catch {
      message = "İşlem tamamlanamadı. Kitaplığı kontrol edip tekrar dene.";
    } finally {
      dialog.close();
      apply.disabled = $("#cancelBook").disabled = input.disabled = false;
    }
    await library();
    toast(message);
  };
  dialog.showModal();
  if (!remove) input.select();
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
    setupStudy(pages, request, library);
    tree.replaceChildren();
    bookNames.clear();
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
      if (book) bookNames.add(book);
      const branch = document.createElement("details");
      const summary = document.createElement("summary");
      const count = document.createElement("small");
      count.textContent = items.length;
      summary.append(
        createElement(ChevronRight),
        createElement(BookOpen),
        book || "Bağımsız sayfalar",
        count,
      );
      if (book) {
        for (const [icon, label, remove] of [
          [Pencil, "Adını değiştir", false],
          [Trash2, "Kitabı sil", true],
        ]) {
          const button = document.createElement("button");
          button.title = label;
          button.setAttribute("aria-label", label + " · " + book);
          button.append(createElement(icon));
          button.onclick = (e) => {
            e.preventDefault();
            manageBook(book, items, remove);
          };
          summary.append(button);
        }
      }
      branch.open = book === pages[0].book;
      branch.append(summary);
      items.sort((a, b) => a.created.localeCompare(b.created));
      for (const item of items) {
        const btn = document.createElement("button");
        const date = document.createElement("time");
        date.textContent = new Date(item.date).toLocaleDateString("tr-TR");
        const name = document.createElement("span");
        name.textContent = item.title || "Başlıksız sayfa";
        btn.append(createElement(FileText), name, date);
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
  if (pending) return toast("Yanıtı bekle veya durdur.");
  flushTime();
  if (await save()) await library();
};
let pending = null;
const draft = $("#draft");
gameDock($("#games"), chat);
const sequence = ["card", "choice", "gap", "order"];
let autoTimer;
function scheduleTraining(delay = 0) {
  clearTimeout(autoTimer);
  const target = page;
  if (
    !page?.training?.active ||
    pending ||
    mode !== 2 ||
    $("aside").hidden ||
    $("main").hidden
  )
    return;
  autoTimer = setTimeout(() => {
    if (
      page !== target ||
      !page.training?.active ||
      pending ||
      mode !== 2 ||
      $("main").hidden ||
      $("aside").hidden ||
      document.hidden
    )
      return;
    const step = page.training.step;
    const current = page.chat.at(-1)?.game;
    if (current?.step === step && !current.finished) return;
    const kind = sequence[step % sequence.length];
    chat(modes[kind][2], false, kind, true);
  }, delay);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) scheduleTraining();
});
$("#train").onclick = () => {
  const text = editor.getText().trim();
  if (!page.training?.active && (!text || text.length > 16000))
    return toast("Eğitim için 1–16.000 karakterlik metin yaz.");
  page.training ??= { step: 0, active: false };
  page.training.active = !page.training.active;
  if (!page.training.active && pending?.automatic) pending.controller.abort();
  $("#notice").textContent = "";
  $("#retry").hidden = true;
  changed();
  renderChat();
  scheduleTraining();
};
function renderChat() {
  const training = page.training;
  const running = !!training?.active;
  $("#train").disabled = !!pending && !pending.automatic;
  $("#train").textContent = running
    ? "Ⅱ Duraklat"
    : training
      ? "▶ Devam et"
      : "▶ Eğitimi başlat";
  $("#train").setAttribute("aria-pressed", String(running));
  $("#phase").textContent = training
    ? Math.floor(training.step / 4) +
      1 +
      ". tur · " +
      ((training.step % 4) + 1) +
      "/4"
    : "4 etkinlik · Otomatik";
  $("#steps").value = training?.step % 4 || 0;
  $("#steps").hidden = !training;
  $("#games").hidden = running;
  $("#compose").hidden = running;
  $("#shortcuts").hidden = running || !page.chat.length;
  $("#score").textContent =
    "★ " + page.chat.reduce((n, m) => n + (m.game?.points || 0), 0) + " puan";
  for (const b of document.querySelectorAll("#games button"))
    b.disabled = !!pending;
  const last = page.chat.at(-1)?.game;
  $("#stop").hidden = !pending;
  const thread = $("#thread");
  const messages = $("#messages");
  messages.replaceChildren();
  for (const { role, content, game } of pending?.message && !pending.automatic
    ? [...page.chat, { role: "user", content: pending.message }]
    : page.chat) {
    const bubble = document.createElement("div");
    bubble.className = role === "user" ? "student" : "coach";
    bubble.setAttribute(
      "aria-label",
      role === "user" ? "Sen" : "Almanca koçum",
    );
    if (game) {
      const active = game === last && !pending;
      bubble.append(
        renderGame(
          game,
          active,
          (refresh = true) => {
            if (
              !game.queued &&
              (game.attempts || (game.finished && !game.points))
            ) {
              const q =
                game.kind === "order"
                  ? game.options.join(" · ")
                  : game.question;
              record(
                page,
                q,
                game.answer,
                game.kind === "card" ? "word" : game.kind,
              );
              game.queued = true;
            }
            if (
              game.finished &&
              game.step !== undefined &&
              game.step === page.training?.step
            ) {
              page.training.step++;
              scheduleTraining(2200);
            }
            changed();
            if (refresh) renderChat();
          },
          running ? null : () => chat(modes[game.kind][2], false, game.kind),
        ),
      );
    } else bubble.textContent = content;
    messages.append(bubble);
  }
  $("#welcome").hidden = !!pending || page.chat.length > 0;

  for (const id of ["study", "hint", "next", "reset", "send", "retry"])
    $("#" + id).disabled = !!pending;
  $("#send").disabled = !!pending || !draft.value.trim();
  $("#hint").hidden = !!last;
  $("#next").hidden = !!last;
  thread.scrollTop = thread.scrollHeight;
  const current = messages.lastElementChild?.querySelector(".exercise");
  if (current && current.offsetHeight > thread.clientHeight && !last.attempts)
    thread.scrollTop +=
      current.getBoundingClientRect().top -
      thread.getBoundingClientRect().top -
      6;
}
draft.oninput = () => {
  page.draft = draft.value;
  $("#send").disabled = !!pending || !draft.value.trim();
  changed();
};
async function chat(
  message = "",
  typed = false,
  activity = activityType(message),
  automatic = false,
) {
  if (pending || (typed && !message)) return;
  const text = editor.getText();
  if (automatic && (!text.trim() || text.length > 16000)) {
    page.training.active = false;
    changed();
    renderChat();
  }
  if (!text.trim()) return toast("Önce Almanca metnini yaz.");
  if (text.length > 16000)
    return toast("Çalışmak için metni 16.000 karaktere kısalt.");
  const target = page;
  const turn = { message, typed, automatic, controller: new AbortController() };
  pending = turn;
  const history = page.chat
    .slice(-12)
    .flatMap(({ role, content, game }) => {
      const item = { role, content: game ? describe(game) : content };
      return game?.step === undefined
        ? [item]
        : [{ role: "user", content: modes[game.kind][2] }, item];
    })
    .slice(-12);
  draft.readOnly = typed;
  if (typed) draft.value = "";
  $("#retry").hidden = true;
  const notice = $("#notice");
  notice.textContent = "Koçun yazıyor…";
  renderChat();
  try {
    const response =
      localGame(activity, text, page) ||
      (await request(
        "analyze",
        { text, history, message, activity },
        "POST",
        turn.controller.signal,
      ).catch((error) => {
        if (!activity || turn.controller.signal.aborted) throw error;
        const local = fallbackGame(activity, text, target);
        if (!local) throw error;
        return local;
      }));
    if (pending !== turn || target !== page) return;
    if (text !== editor.getText())
      throw Error("Metin değişti. Güncel metinle tekrar dene.");
    if (automatic) response.step = page.training.step;
    if (message && !automatic)
      page.chat.push({ role: "user", content: message });
    if (typeof response === "string")
      page.chat.push({ role: "assistant", content: response });
    else
      page.chat.push({
        role: "assistant",
        game: prepare(response),
        content: response.question,
      });
    if (typed) page.draft = draft.value;
    notice.textContent = "";
    changed();
  } catch (e) {
    if (pending !== turn || target !== page) return;

    if (automatic) {
      page.training.active = false;
      changed();
    }
    if (typed) {
      draft.value = page.draft = message;
      changed();
    }
    notice.textContent =
      e.name === "AbortError" ? "Yanıt durduruldu." : e.message;
    $("#retry").hidden = typed || automatic;
    $("#retry").onclick = () => chat(message, false, activity);
  } finally {
    if (pending === turn) {
      pending = null;
      draft.readOnly = false;
      renderChat();
      if (mode === 2 && typed) draft.focus({ preventScroll: true });
    }
  }
}
$("#stop").onclick = () => pending?.controller.abort();
$("#study").onclick = () => chat();
$("#hint").onclick = () =>
  chat("Cevabı söylemeden Türkçe küçük bir ipucu verir misin?");
$("#next").onclick = () => chat("Stell mir eine andere Frage zum Text.");
$("#send").onclick = () => chat(draft.value.trim(), true);
draft.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("#send").click();
  }
};
$("#reset").onclick = () => {
  if (!confirm("Bu sayfanın sohbet geçmişi silinsin mi?")) return;
  page.chat = [];
  delete page.training;
  clearTimeout(autoTimer);
  $("#notice").textContent = "";
  $("#retry").hidden = true;
  renderChat();
  changed();
};
await library();
