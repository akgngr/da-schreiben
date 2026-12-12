import {
  createElement,
  ListChecks,
  TextCursorInput,
  Grip,
  Layers,
  RotateCw,
} from "lucide";
export const modes = {
  choice: [
    "Çoktan seçmeli",
    ListChecks,
    "Stell mir eine Multiple-Choice-Frage.",
  ],
  gap: ["Boşluk doldur", TextCursorInput, "Gib mir einen Lückentext."],
  order: ["Cümle kur", Grip, "Gib mir ein Satzpuzzle."],
  card: ["Kelime kartı", Layers, "Zeig mir eine Lernkarte."],
};
function node(tag, cls, text = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function button(label, fn, cls = "") {
  const b = node("button", cls, label);
  b.onclick = fn;
  return b;
}
export function gameDock(parent, start) {
  for (const [kind, [name, icon, request]] of Object.entries(modes)) {
    const b = button(name, () => start(request, false, kind), kind);
    b.prepend(createElement(icon));
    parent.append(b);
  }
}
function shuffle(values) {
  const a = [...values];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const normalize = (s) =>
  s.trim().replace(/\s+/g, " ").normalize().toLowerCase();
export function fallbackGame(kind, text, page) {
  const words = [...text.matchAll(/[\p{L}\p{M}-]+/gu)];
  if (kind === "choice" && words.length) {
    const target = words[Math.floor(Math.random() * words.length)];
    const alternatives = [
      ...new Set([
        ...words.map((w) => w[0]),
        "heute",
        "immer",
        "hier",
        "dort",
        "noch",
      ]),
    ].filter((w) => normalize(w) !== normalize(target[0]));
    const begin = Math.max(0, target.index - 55);
    return {
      kind,
      question:
        "Welches Wort steht hier im Text? " +
        (begin ? "…" : "") +
        text.slice(begin, target.index) +
        "___" +
        text.slice(
          target.index + target[0].length,
          target.index + target[0].length + 55,
        ),
      answer: target[0],
      options: [target[0], ...shuffle(alternatives).slice(0, 3)],
    };
  }
  return localGame(kind, text, { words: page.words, chat: [] });
}
export function localGame(kind, text, page) {
  const past = page.chat
    .filter((m) => m.game?.kind === kind)
    .map((m) => m.game);
  const index = past.length;
  if (kind === "card") {
    const words = page.words.filter(([w]) =>
      normalize(text).includes(normalize(w)),
    );
    const again = past.findLast(
      (g) =>
        g.review &&
        !past.some((h) => h.question === g.question && h.points > 0),
    );
    if (again)
      return {
        kind,
        question: again.question,
        answer: again.answer,
        why: again.why,
      };
    if (!words.length) return;

    const entry = words.find(([w]) => !past.some((g) => g.question === w));
    if (!entry) return;
    const [question, answer] = entry;
    return { kind, question, answer };
  }
  if (kind !== "order" && kind !== "gap") return;
  const sentences =
    text
      .match(/[^.!?\n]+[.!?]?/g)
      ?.map((s) => s.trim())
      .filter((s) => {
        const n = s.split(/\s+/).length;
        return n >= 3 && n <= 12 && s.length < 150;
      }) || [];
  if (!sentences.length || index >= sentences.length) return;
  const sentence = sentences[index % sentences.length];
  if (kind === "order")
    return { kind, question: "Bilde den Satz aus dem Text.", answer: sentence };
  const words = [...sentence.matchAll(/[\p{L}äöüß]{3,}/gu)];
  if (!words.length) return;
  const word = words[(Math.floor(index / sentences.length) + 1) % words.length];
  return {
    kind,
    question:
      sentence.slice(0, word.index) +
      "___" +
      sentence.slice(word.index + word[0].length),
    answer: word[0],
    hint: word[0].length + " harfli sözcük, “" + word[0][0] + "” ile başlıyor.",
  };
}
export function prepare(game) {
  if (game.kind === "order") {
    game.options = shuffle(game.answer.split(/\s+/));
    if (normalize(game.options.join(" ")) === normalize(game.answer))
      game.options.push(game.options.shift());
    game.tiles = [];
  }
  if (game.kind === "choice") game.options = shuffle(game.options);
  return game;
}
export function describe(g) {
  return [
    g.question,
    g.options?.join(" | "),
    g.finished
      ? "Lösung: " + g.answer + " · " + (g.points ? "richtig" : "wiederholen")
      : g.attempts
        ? "Noch nicht richtig"
        : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export function renderGame(g, active, update, next) {
  const box = node("section", "exercise " + g.kind);
  const title = node("header", "gameTitle", modes[g.kind][0]);
  title.prepend(createElement(modes[g.kind][1]));
  box.append(title);
  if (g.finished) {
    box.append(
      node("b", "", g.question),
      node("p", "solution", g.answer),
      node(
        "output",
        "result",
        g.points ? "✓ Richtig!  +" + g.points + " puan" : "Tekrar çalış",
      ),
    );
    if (g.why) box.append(node("p", "why", g.why));
    if (active && next)
      box.append(button("Sonraki →", next, "primary advance"));
    return box;
  }
  if (!active) {
    box.append(node("b", "", g.question));
    return box;
  }
  function finish(correct) {
    g.finished = true;
    g.points = correct ? (g.attempts || g.showHint ? 5 : 10) : 0;
    update();
  }
  function check(answer) {
    if (normalize(answer) === normalize(g.answer)) return finish(true);
    g.attempts = (g.attempts || 0) + 1;
    if (g.step !== undefined && g.attempts >= 2) return finish(false);
    g.wrong = answer;
    update();
  }
  if (g.kind === "card") {
    const card = button(
      "",
      () => {
        g.flipped = !g.flipped;
        update();
      },
      "flash",
    );
    card.append(
      node("small", "", g.flipped ? "TÜRKÇE" : "DEUTSCH"),
      node("b", "", g.flipped ? g.answer : g.question),
      createElement(RotateCw),
    );
    box.append(card);
    if (g.flipped) {
      const row = node("footer", "tools");
      row.append(
        button("Tekrar çalış", () => {
          g.review = true;
          finish(false);
        }),
        button("Biliyorum", () => finish(true), "primary"),
      );
      box.append(row);
    }
    return box;
  }
  box.append(node("b", "prompt", g.question));
  if (g.kind === "choice") {
    g.options.forEach((value, i) => {
      const b = button(value, () => check(value), "answer");
      b.prepend(node("span", "letter", "ABCD"[i]));
      if (g.wrong === value) {
        b.classList.add("wrong");
        b.disabled = true;
      }
      box.append(b);
    });
  } else if (g.kind === "gap") {
    const input = node("input", "gapInput");
    input.lang = "de";
    input.placeholder = "Fehlendes Wort";
    input.maxLength = 80;
    input.value = g.input || "";
    input.oninput = () => {
      g.input = input.value;
      update(false);
    };
    const submit = () => {
      if (input.value.trim()) check(input.value);
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) submit();
    };
    box.append(input, button("Kontrol et", submit, "primary"));
  } else {
    const area = node("div", "target"),
      bank = node("div", "bank");
    if (!g.tiles.length)
      area.textContent = "Kelimeleri buraya sürükle veya dokun";
    function move(id, to) {
      if (!Number.isInteger(id) || id < 0 || id >= g.options.length) return;
      g.tiles = g.tiles.filter((n) => n !== id);
      if (to !== null) g.tiles.splice(to, 0, id);
      g.wrong = null;
      update();
    }
    function drop(el, dest) {
      el.ondragover = (e) => e.preventDefault();
      el.ondrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const raw = e.dataTransfer.getData("application/x-wort");
        if (raw) move(Number(raw), dest);
      };
    }
    drop(area, g.options.length);
    drop(bank, null);
    for (const id of [
      ...g.tiles,
      ...g.options.map((_, i) => i).filter((i) => !g.tiles.includes(i)),
    ]) {
      const chosen = g.tiles.includes(id);
      const tile = button(
        g.options[id],
        () => move(id, chosen ? null : g.options.length),
        "tile",
      );
      tile.draggable = true;
      tile.ondragstart = (e) =>
        e.dataTransfer.setData("application/x-wort", String(id));
      if (chosen) drop(tile, g.tiles.indexOf(id));
      (chosen ? area : bank).append(tile);
    }
    const test = button(
      "Kontrol et",
      () => check(g.tiles.map((i) => g.options[i]).join(" ")),
      "primary",
    );
    test.disabled = g.tiles.length !== g.options.length;
    box.append(area, bank, test);
  }
  if (g.wrong)
    box.append(node("output", "mistake", "Noch einmal! Tekrar dene."));
  if (g.showHint)
    box.append(
      node(
        "p",
        "why",
        g.hint ||
          "İlk sözcük “" +
            g.answer.split(" ")[0].slice(0, 1) +
            "…” ile başlıyor.",
      ),
    );
  const tools = node("footer", "tools");
  if (!g.showHint)
    tools.append(
      button("İpucu", () => {
        g.showHint = true;
        update();
      }),
    );
  if (g.attempts) tools.append(button("Cevabı göster", () => finish(false)));
  box.append(tools);
  return box;
}
