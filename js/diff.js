function escapeHtml(str) {
  return str.replace(/[&<>"']/g, m => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function renderDiffHtml(originalText, outputText) {
  const origSet = new Set(
    originalText.toLowerCase().replace(/[^\w\s]/g, "").split(/\s+/).filter(Boolean)
  );
  return outputText.split(/(\s+)/).map(token => {
    const clean = token.toLowerCase().replace(/[^\w]/g, "");
    if (clean && !origSet.has(clean)) {
      return `<span class="diff-changed">${escapeHtml(token)}</span>`;
    }
    return escapeHtml(token);
  }).join("");
}