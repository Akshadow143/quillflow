const state = {
  tab: "paraphrase",
  mode: "Standard",
  strength: 2,
  targetLang: "Tamil",
  showDiff: false,
  lastOutput: "",
  rawStreamOutput: "",
  keyIndex: 0
};

const el = {
  input: document.getElementById("inputText"),
  output: document.getElementById("outputBox"),
  runBtn: document.getElementById("runBtn"),
  copyBtn: document.getElementById("copyBtn"),
  clearBtn: document.getElementById("clearBtn"),
  diffToggle: document.getElementById("diffToggle"),
  slider: document.getElementById("synonymSlider"),
  sliderLabel: document.getElementById("synonymLabel"),
  translateLang: document.getElementById("translateLang"),
  inputWords: document.getElementById("inputWords"),
  inputChars: document.getElementById("inputChars"),
  inputSentences: document.getElementById("inputSentences"),
  inputParagraphs: document.getElementById("inputParagraphs"),
  outputWords: document.getElementById("outputWords"),
  issueCount: document.getElementById("issueCount"),
  latency: document.getElementById("latencyText"),
  engineBadge: document.getElementById("engineBadge"),
  keyCountInfo: document.getElementById("keyCountInfo"),
  statusMsg: document.getElementById("statusMsg"),
  modesToolbar: document.getElementById("modesToolbar"),
  outputTitle: document.getElementById("outputTitle"),
  themeToggle: document.getElementById("themeToggle"),
  settingsBtn: document.getElementById("settingsBtn"),
  settingsModal: document.getElementById("settingsModal"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  apiKeysInput: document.getElementById("apiKeysInput"),
  modelSelect: document.getElementById("modelSelect")
};

const countWords = (txt) => (txt.trim() ? txt.trim().split(/\s+/).length : 0);

function countSentences(txt) {
  const trimmed = txt.trim();
  if (!trimmed) return 0;
  return trimmed.split(/[.!?]+/).filter(s => s.trim().length > 0).length;
}

function countParagraphs(txt) {
  const trimmed = txt.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\n\s*\n/).filter(p => p.trim().length > 0).length;
}

function setIssueCount(n) {
  if (!el.issueCount) return;
  const safe = Math.max(0, Number(n) || 0);
  el.issueCount.textContent = `${safe} issue${safe === 1 ? "" : "s"}`;
}

function parseIssuesFromStream(rawText) {
  const match = rawText.match(/^ISSUES:\s*(\d+)\s*\n?/i);
  if (match) {
    setIssueCount(match[1]);
    return rawText.slice(match[0].length);
  }
  return rawText;
}

function getKeysSafe() {
  return typeof QFStorage !== "undefined"
    ? QFStorage.getKeys()
    : (localStorage.getItem("qf_api_keys") || "").split(/[\n,]+/).map(k => k.trim()).filter(Boolean);
}

function getModelSafe() {
  return typeof QFStorage !== "undefined"
    ? QFStorage.getModel()
    : (localStorage.getItem("qf_model") || "auto");
}

function updateBadge() {
  const keys = getKeysSafe();
  if (el.keyCountInfo) el.keyCountInfo.textContent = `${keys.length} API key${keys.length === 1 ? "" : "s"} saved`;
  if (el.engineBadge) el.engineBadge.textContent = keys.length ? "Live Gemini Stream" : "Demo Mode";
}

function updateCounts() {
  const val = el.input?.value || "";
  if (el.inputWords) el.inputWords.textContent = `${countWords(val)} words`;
  if (el.inputChars) el.inputChars.textContent = `${val.length} chars`;
  if (el.inputSentences) el.inputSentences.textContent = `${countSentences(val)} sentences`;
  if (el.inputParagraphs) el.inputParagraphs.textContent = `${countParagraphs(val)} paragraphs`;
  if (el.outputWords) el.outputWords.textContent = `${countWords(state.lastOutput)} words`;
}

function renderOutput() {
  if (!el.output) return;
  if (!state.showDiff || !state.lastOutput || typeof renderDiffHtml !== "function") {
    el.output.textContent = state.lastOutput;
    return;
  }
  el.output.innerHTML = renderDiffHtml(el.input?.value || "", state.lastOutput);
}

async function run() {
  const text = (el.input?.value || "").trim();
  if (!text) return;

  if (el.runBtn) el.runBtn.disabled = true;
  state.rawStreamOutput = "";
  state.lastOutput = "";
  setIssueCount(0);
  if (el.output) el.output.textContent = "";
  const start = performance.now();
  let firstToken = false;

  const onChunk = (chunk) => {
    if (!firstToken) {
      firstToken = true;
      if (el.latency) el.latency.textContent = `TTFT: ${Math.round(performance.now() - start)} ms`;
    }
    state.rawStreamOutput += chunk;
    state.lastOutput =
      state.tab === "grammar"
        ? parseIssuesFromStream(state.rawStreamOutput)
        : state.rawStreamOutput;
    renderOutput();
    updateCounts();
  };

  try {
    if (getKeysSafe().length > 0 && typeof streamGemini === "function") {
      await streamGemini(text, state, onChunk, (msg) => {
        if (el.statusMsg) el.statusMsg.textContent = msg;
      });
    } else if (typeof streamDemo === "function") {
      await streamDemo(text, state, onChunk);
    } else {
      throw new Error("No engine script loaded (check js/api.js and js/demo.js).");
    }
    if (el.statusMsg) el.statusMsg.textContent = `Done in ${Math.round(performance.now() - start)} ms`;
  } catch (err) {
    state.lastOutput = `⚠️ ${err.message}`;
    renderOutput();
    if (el.statusMsg) el.statusMsg.textContent = `Error: ${err.message}`;
  } finally {
    if (el.runBtn) el.runBtn.disabled = false;
  }
}

function openSettingsModal() {
  if (!el.settingsModal) return;
  if (el.apiKeysInput) el.apiKeysInput.value = getKeysSafe().join("\n");
  if (el.modelSelect) el.modelSelect.value = getModelSafe();
  el.settingsModal.classList.add("open");
}

el.input?.addEventListener("input", updateCounts);
el.runBtn?.addEventListener("click", run);
el.clearBtn?.addEventListener("click", () => {
  if (el.input) el.input.value = "";
  state.rawStreamOutput = "";
  state.lastOutput = "";
  setIssueCount(0);
  renderOutput();
  updateCounts();
});

el.copyBtn?.addEventListener("click", async () => {
  if (!state.lastOutput) return;
  await navigator.clipboard.writeText(state.lastOutput);
  el.copyBtn.textContent = "Copied!";
  setTimeout(() => { el.copyBtn.textContent = "Copy"; }, 1400);
});

el.diffToggle?.addEventListener("click", () => {
  state.showDiff = !state.showDiff;
  el.diffToggle.classList.toggle("active", state.showDiff);
  renderOutput();
});

el.slider?.addEventListener("input", () => {
  state.strength = Number(el.slider.value);
  if (el.sliderLabel) el.sliderLabel.textContent = ["", "Low", "Med", "High"][state.strength];
});

el.translateLang?.addEventListener("change", () => {
  state.targetLang = el.translateLang.value;
});

document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.tab = btn.dataset.tab;

    const isPara = state.tab === "paraphrase";
    if (el.modesToolbar) el.modesToolbar.style.display = isPara ? "flex" : "none";
    if (el.translateLang) el.translateLang.style.display = state.tab === "translate" ? "inline-block" : "none";

    if (el.runBtn) {
      el.runBtn.textContent =
        state.tab === "grammar" ? "Fix Grammar" :
        state.tab === "summarize" ? "Summarize" :
        state.tab === "translate" ? "Translate" : "Paraphrase";
    }
    if (el.outputTitle) {
      el.outputTitle.textContent =
        state.tab === "grammar" ? "CORRECTED TEXT" :
        state.tab === "summarize" ? "SUMMARY" :
        state.tab === "translate" ? "TRANSLATED TEXT" : "REWRITTEN OUTPUT";
    }
  });
});

document.querySelectorAll(".mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.mode = btn.dataset.mode;
  });
});

el.themeToggle?.addEventListener("click", () => {
  const html = document.documentElement;
  const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
  html.setAttribute("data-theme", next);
  if (typeof QFStorage !== "undefined") QFStorage.setTheme(next);
  else localStorage.setItem("qf_theme", next);
});

el.settingsBtn?.addEventListener("click", openSettingsModal);
el.closeModalBtn?.addEventListener("click", () => el.settingsModal?.classList.remove("open"));
el.saveSettingsBtn?.addEventListener("click", () => {
  const raw = el.apiKeysInput?.value || "";
  const model = el.modelSelect?.value || "auto";
  if (typeof QFStorage !== "undefined") {
    QFStorage.setKeys(raw);
    QFStorage.setModel(model);
  } else {
    localStorage.setItem("qf_api_keys", raw.trim());
    localStorage.setItem("qf_model", model);
  }
  state.keyIndex = 0;
  updateBadge();
  el.settingsModal?.classList.remove("open");
  if (el.statusMsg) el.statusMsg.textContent = "API settings saved!";
});

const savedTheme = typeof QFStorage !== "undefined" ? QFStorage.getTheme() : (localStorage.getItem("qf_theme") || "dark");
document.documentElement.setAttribute("data-theme", savedTheme);
if (el.translateLang) el.translateLang.style.display = "none";
updateBadge();
updateCounts();