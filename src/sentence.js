export const tokens = (text) =>
  text.match(/[\p{L}\p{M}\p{N}]+(?:[-’'][\p{L}\p{M}\p{N}]+)*/gu) || [];
export function validSelection(text) {
  if (typeof text !== "string" || text.length > 600) return false;
  const n = tokens(text).length;
  return n >= 2 && n <= 40;
}

export function topics(data) {
  const text = [
    data.structure,
    ...data.words.map((w) => w.reason + " " + w.role),
  ].join(" ");
  const tags = [
    "Dativ",
    "Akkusativ",
    "Genitiv",
    "Nominativ",
    "Perfekt",
    "Präsens",
    "Präteritum",
    "Passiv",
    "Konjunktiv",
    "Plusquamperfekt",
  ].filter((t) => new RegExp("\\b" + t + "\\b", "iu").test(text));
  if (/nebens[aä]tz|yan cümle/iu.test(text)) tags.push("Nebensätze");
  return tags.length ? tags : ["Cümle yapısı"];
}
