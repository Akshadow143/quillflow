const QFStorage = {
  getKeys() {
    const raw = localStorage.getItem("qf_api_keys") || "";
    return raw.split(/[\n,]+/).map(k => k.trim()).filter(Boolean);
  },
  setKeys(raw) {
    localStorage.setItem("qf_api_keys", raw.trim());
  },
  getModel() {
    return localStorage.getItem("qf_model") || "gemini-2.5-flash";
  },
  setModel(model) {
    localStorage.setItem("qf_model", model);
  },
  getTheme() {
    return localStorage.getItem("qf_theme") || "dark";
  },
  setTheme(theme) {
    localStorage.setItem("qf_theme", theme);
  }
};