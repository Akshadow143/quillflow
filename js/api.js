const MODEL_FALLBACKS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-2.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash"
];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function buildPrompt(text, { tab, mode, strength, targetLang }) {
  const strengthMap = {
    1: "light changes",
    2: "moderate rephrasing",
    3: "deep creative rewrite"
  };

  if (tab === "grammar") {
    return `Fix all grammar, spelling, and punctuation mistakes in the text below while keeping the original meaning and tone.
Start the very first line with: ISSUES: <number>
Then on the next line, return ONLY the corrected text.

Text:
${text}`;
  }
  if (tab === "summarize") {
    return `Summarize the text below into concise, clear bullet points. Return only the summary.\n\nText:\n${text}`;
  }
  if (tab === "translate") {
    const lang = targetLang || "English";
    return `Translate the text below into ${lang}. Preserve tone, nuance, and natural dialogue flow. Return ONLY the translated text.\n\nText:\n${text}`;
  }
  return `Rewrite the text below in "${mode}" mode with ${strengthMap[strength]}. Do NOT return the exact same sentence; rephrase clearly. Return only the rewritten text.\n\nText:\n${text}`;
}

async function discoverModels(apiKey) {
  const blocked = /(tts|image|imagen|veo|lyria|transcribe|robotics|computer-use|embedding)/i;
  for (const ver of ["v1beta", "v1"]) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/${ver}/models?key=${encodeURIComponent(apiKey)}`
      );
      if (!res.ok) continue;
      const data = await res.json();
      const models = (data.models || [])
        .filter(m => {
          const methods = m.supportedGenerationMethods;
          return !methods || methods.includes("generateContent");
        })
        .map(m => m.name.replace(/^models\//, ""))
        .filter(name => !blocked.test(name));

      const ordered = [
        ...MODEL_FALLBACKS.filter(m => models.includes(m)),
        ...models.filter(m => !MODEL_FALLBACKS.includes(m))
      ];
      if (ordered.length) return ordered.map(model => ({ ver, model }));
    } catch (_) {}
  }
  return [];
}

async function tryStreamEndpoint(ver, model, apiKey, prompt, temperature, onChunk, onStatus) {
  const url = `https://generativelanguage.googleapis.com/${ver}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  for (let retry = 0; retry < 2; retry++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature }
      })
    });

    if (res.status === 503 && retry === 0) {
      onStatus?.(`${model} busy (503), retrying...`);
      await sleep(450);
      continue;
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        error: `${model} (${ver}) HTTP ${res.status}: ${errBody.slice(0, 140)}`
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let receivedAny = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const jsonStr = trimmed.replace(/^data:\s*/, "");
        if (!jsonStr || jsonStr === "[DONE]") continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const parts = parsed?.candidates?.[0]?.content?.parts || [];
          const textPart = parts.map(p => p.text || "").join("");
          if (textPart) {
            receivedAny = true;
            onChunk(textPart);
          }
        } catch (_) {}
      }
    }

    if (!receivedAny) {
      return { ok: false, status: 204, error: `Connected on ${model}, no text returned.` };
    }
    return { ok: true };
  }

  return { ok: false, status: 503, error: `${model} (${ver}) HTTP 503 (high demand)` };
}

async function streamGemini(text, state, onChunk, onStatus) {
  const keys = QFStorage.getKeys();
  if (!keys.length) throw new Error("No Gemini API keys saved.");

  const selectedModel = QFStorage.getModel();
  const prompt = buildPrompt(text, state);
  const temperature = state.tab === "translate" ? 0.3 : state.strength === 3 ? 0.95 : 0.7;
  let lastError = "Unknown API error";

  for (let keyAttempt = 0; keyAttempt < keys.length; keyAttempt++) {
    const keyIdx = (state.keyIndex + keyAttempt) % keys.length;
    const apiKey = keys[keyIdx];
    const tried = new Set();

    const candidates =
      !selectedModel || selectedModel === "auto"
        ? MODEL_FALLBACKS.map(model => ({ ver: "v1beta", model }))
        : [
            { ver: "v1beta", model: selectedModel },
            ...MODEL_FALLBACKS.filter(m => m !== selectedModel).map(model => ({ ver: "v1beta", model }))
          ];

    let rotated = false;

    for (const item of candidates) {
      const sig = `${item.ver}:${item.model}`;
      if (tried.has(sig)) continue;
      tried.add(sig);

      const result = await tryStreamEndpoint(
        item.ver,
        item.model,
        apiKey,
        prompt,
        temperature,
        onChunk,
        onStatus
      );

      if (result.ok) {
        state.keyIndex = keyIdx;
        state.lastWorkingModel = item.model;
        onStatus?.(`Streaming via ${item.model} (Key #${keyIdx + 1})`);
        return;
      }

      lastError = `Key #${keyIdx + 1} ${result.error}`;
      if (result.status === 429 || result.status === 403) {
        onStatus?.(`Key #${keyIdx + 1} hit ${result.status}, rolling over...`);
        rotated = true;
        break;
      }
      if (result.status === 404 || result.status === 503) {
        onStatus?.(`${item.model} ${result.status} on Key #${keyIdx + 1}, trying next...`);
      }
    }

    if (rotated) continue;

    onStatus?.(`Discovering models for Key #${keyIdx + 1}...`);
    const discovered = await discoverModels(apiKey);
    for (const item of discovered) {
      const sig = `${item.ver}:${item.model}`;
      if (tried.has(sig)) continue;
      tried.add(sig);

      const result = await tryStreamEndpoint(
        item.ver,
        item.model,
        apiKey,
        prompt,
        temperature,
        onChunk,
        onStatus
      );
      if (result.ok) {
        state.keyIndex = keyIdx;
        state.lastWorkingModel = item.model;
        onStatus?.(`Streaming via ${item.model} (Key #${keyIdx + 1})`);
        return;
      }
      lastError = `Key #${keyIdx + 1} ${result.error}`;
    }
  }

  throw new Error(lastError);
}