function localDemoTransform(text, { tab, mode, strength }) {
  const dict = {
    very: ["remarkably", "exceptionally", "notably"],
    good: ["solid", "effective", "strong"],
    bad: ["weak", "flawed", "suboptimal"],
    fast: ["rapid", "swift", "instant"],
    slow: ["sluggish", "delayed", "gradual"],
    use: ["apply", "leverage", "utilize"],
    make: ["build", "craft", "create"],
    help: ["support", "assist", "guide"],
    important: ["crucial", "vital", "key"],
    problem: ["issue", "bottleneck", "challenge"]
  };

  return text
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
    .map((s, i) => {
      let out = s.replace(/\b([a-zA-Z]+)\b/g, (m, w) => {
        const low = w.toLowerCase();
        if (!dict[low]) return m;
        const list = dict[low];
        const pick = list[(strength + i) % list.length];
        return w[0] === w[0].toUpperCase() ? pick[0].toUpperCase() + pick.slice(1) : pick;
      });

      if (tab === "summarize") {
        const words = out.split(/\s+/);
        return "• " + words.slice(0, Math.max(4, Math.ceil(words.length * 0.6))).join(" ");
      }
      if (tab === "grammar") {
        out = out.replace(/\s+([,.!?])/g, "$1");
        out = out.charAt(0).toUpperCase() + out.slice(1);
        if (!/[.!?]$/.test(out)) out += ".";
        return out;
      }
      if (mode === "Formal") return `In formal terms, ${out.charAt(0).toLowerCase() + out.slice(1)}`;
      if (mode === "Simple") return out.replace(/\b(utilize|leverage)\b/gi, "use");
      if (mode === "Expand") return `${out} This adds clarity to the core point.`;
      if (mode === "Shorten") {
        const words = out.split(/\s+/);
        return words.slice(0, Math.max(3, Math.ceil(words.length * 0.65))).join(" ");
      }
      if (mode === "Dialogue Polish") return `“${out.replace(/^["“]|["”]$/g, "")}”`;
      return out;
    })
    .join(" ");
}

async function streamDemo(text, opts, onChunk) {
  const transformed = localDemoTransform(text, opts);
  const tokens = transformed.split(/(\s+)/);
  for (const tok of tokens) {
    onChunk(tok);
    await new Promise(r => setTimeout(r, 14));
  }
}