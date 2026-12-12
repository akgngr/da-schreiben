import {
  createElement,
  Pilcrow,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  TextQuote,
  ArrowUp,
  ArrowDown,
} from "lucide";

const choices = [
  [Pilcrow, "Paragraf", "p", (c) => c.clearNodes().setParagraph()],
  [Heading1, "Başlık 1", "h1", (c) => c.clearNodes().setHeading({ level: 1 })],
  [Heading2, "Başlık 2", "h2", (c) => c.clearNodes().setHeading({ level: 2 })],
  [Heading3, "Başlık 3", "h3", (c) => c.clearNodes().setHeading({ level: 3 })],
  [List, "Madde listesi", "ul", (c) => c.clearNodes().toggleBulletList()],
  [
    ListOrdered,
    "Numaralı liste",
    "ol",
    (c) => c.clearNodes().toggleOrderedList(),
  ],
  [TextQuote, "Alıntı", "quote", (c) => c.clearNodes().toggleBlockquote()],
];

export function installBlocks(getEditor, writable) {
  const area = document.querySelector("#editor"),
    handle = document.querySelector("#block"),
    menu = document.querySelector("#blocks");
  let active = 0,
    options = [],
    slash = null,
    block = null;
  function close() {
    menu.hidden = handle.hidden = true;
    slash = null;
    block = null;
  }
  function move(direction) {
    const editor = getEditor(),
      { doc } = editor.state;
    const pos = editor.view.posAtDOM(block, 0);
    const at = doc.resolve(pos).before(1);
    const node = doc.nodeAt(at);
    const other =
      direction < 0
        ? doc.resolve(at).nodeBefore
        : doc.nodeAt(at + node.nodeSize);
    if (!other) return;
    const dest = at + direction * other.nodeSize;
    editor.view.dispatch(
      editor.state.tr.delete(at, at + node.nodeSize).insert(dest, node),
    );
    editor.commands.focus(dest + 1);
  }
  function choose(index) {
    const action = options[index][3],
      editor = getEditor();
    if (typeof action === "number") move(action);
    else {
      let chain = editor.chain().focus();
      if (slash) chain = chain.deleteRange(slash);
      else chain = chain.setTextSelection(editor.view.posAtDOM(block, 0));
      action(chain).run();
    }
    close();
  }
  function highlight() {
    [...menu.children].forEach((el, i) =>
      el.classList.toggle("on", i === active),
    );
    menu.children[active]?.scrollIntoView({ block: "nearest" });
  }
  function show(rect, query = "") {
    options = choices.filter(
      ([, name, key]) =>
        key.startsWith(query) || name.toLocaleLowerCase("tr").includes(query),
    );
    if (!slash) {
      if (block.previousElementSibling)
        options.push([ArrowUp, "Yukarı taşı", "", -1]);
      if (block.nextElementSibling)
        options.push([ArrowDown, "Aşağı taşı", "", 1]);
    }
    if (!options.length) return close();
    active = 0;
    menu.replaceChildren();
    options.forEach(([icon, name], i) => {
      const b = document.createElement("button");
      b.setAttribute("role", "menuitem");
      b.append(createElement(icon), name);
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => choose(i);
      menu.append(b);
    });
    menu.hidden = false;
    menu.style.left =
      Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.left)) +
      "px";
    menu.style.top =
      Math.max(
        8,
        rect.bottom + menu.offsetHeight + 8 > innerHeight
          ? rect.top - menu.offsetHeight - 6
          : rect.bottom + 6,
      ) + "px";
    highlight();
  }
  function update() {
    if (!writable()) return close();
    const editor = getEditor();
    const { $from, empty } = editor.state.selection;
    const match =
      empty &&
      $from.parent.isTextblock &&
      $from.parent.textContent.match(/^\/([\p{L}0-9]*)$/u);
    if (!match || $from.parentOffset !== match[0].length) return close();
    slash = { from: $from.start(), to: $from.pos };
    handle.hidden = true;
    show(editor.view.coordsAtPos($from.pos), match[1].toLowerCase());
  }
  area.addEventListener(
    "keydown",
    (e) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End", "Tab"].includes(e.key))
        return close();
      if (menu.hidden || e.isComposing) return;
      if (!["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return close();
      if (e.key === "Enter") return choose(active);
      active =
        (active + (e.key === "ArrowUp" ? -1 : 1) + options.length) %
        options.length;
      highlight();
    },
    true,
  );
  area.addEventListener("pointermove", (e) => {
    if (!writable() || !menu.hidden || e.buttons) return;
    const node = e.target.closest(".tiptap > *");
    if (!node) return close();
    block = node;
    const rect = node.getBoundingClientRect();
    handle.style.top = rect.top + scrollY + 3 + "px";
    handle.style.left = Math.max(0, rect.left - 32) + "px";
    handle.hidden = false;
  });
  handle.onmousedown = (e) => e.preventDefault();
  handle.onclick = () => {
    if (block) show(handle.getBoundingClientRect());
  };
  document.addEventListener("pointerdown", (e) => {
    if (!menu.contains(e.target) && !handle.contains(e.target)) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  window.addEventListener("resize", close);
  window.addEventListener("scroll", close);
  return { close, update };
}
