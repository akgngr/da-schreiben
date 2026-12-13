import { tokens } from "./sentence.js";

// Word-level edit distance, with the alignment retained for the reading report.
export function compare(source, heard) {
  const a = tokens(source),
    b = tokens(heard);
  const x = a.map((w) => w.normalize().toLowerCase()),
    y = b.map((w) => w.normalize().toLowerCase());
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    new Uint16Array(b.length + 1).fill(i),
  );
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] =
        x[i - 1] === y[j - 1]
          ? d[i - 1][j - 1]
          : 1 + Math.min(d[i - 1][j], d[i][j - 1], d[i - 1][j - 1]);
    }
  let i = a.length,
    j = b.length;
  const edits = [];
  while (i || j) {
    if (i && j && x[i - 1] === y[j - 1]) {
      i--;
      j--;
      continue;
    }
    if (i && j && d[i][j] === 1 + d[i - 1][j - 1])
      edits.push({ expected: a[--i], heard: b[--j] });
    else if (i && d[i][j] === 1 + d[i - 1][j]) edits.push({ expected: a[--i] });
    else edits.push({ heard: b[--j] });
  }
  return {
    edits: edits.reverse(),
    score: Math.max(0, Math.round(100 * (1 - edits.length / a.length))),
  };
}
