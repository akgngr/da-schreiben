export function audioControls(text) {
  const group = document.createElement("span");
  group.className = "listen";
  for (const [label, rate] of [
    ["▶ Dinle", 1],
    ["Yavaş", 0.7],
  ]) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      const fail = () => (group.textContent = "Almanca ses kullanılamıyor.");
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance)
        return fail();
      speechSynthesis.cancel();
      const voice = new SpeechSynthesisUtterance(text);
      voice.lang = "de-DE";
      voice.rate = rate;
      voice.onerror = (e) => {
        if (!["canceled", "interrupted"].includes(e.error)) fail();
      };
      speechSynthesis.speak(voice);
    };
    group.append(b);
  }
  return group;
}
