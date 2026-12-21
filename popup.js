let currentConfig = null;

const configNameEl = document.getElementById("configName");
const configVersionEl = document.getElementById("configVersion");
const presetSelect = document.getElementById("presetSelect");
const previewEl = document.getElementById("preview");
const clearFirstEl = document.getElementById("clearFirst");
const applyBtn = document.getElementById("applyBtn");
const statusEl = document.getElementById("status");
const fileInput = document.getElementById("fileInput");
const resetBtn = document.getElementById("resetBtn");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? "error" : "";
}

function normalizeConfig(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid JSON root object.");
  }

  // Supports both { name, version, presets: { ... } }
  // and single-set { name, version, localStorage: { ... } }
  let presets = raw.presets;
  if (!presets && (raw.localStorage || raw.values)) {
    const label = raw.name || "Default Preset";
    presets = { [label]: raw.localStorage || raw.values };
  }

  if (!presets || typeof presets !== "object") {
    throw new Error('JSON must contain a "presets" or "localStorage" object.');
  }

  return {
    name: raw.name || "LSD Switch Config",
    version: raw.version || "1.0.0",
    presets
  };
}

function renderUI(config) {
  currentConfig = config;
  configNameEl.textContent = config.name;
  configVersionEl.textContent = `v${config.version}`;

  presetSelect.innerHTML = "";
  const presetNames = Object.keys(config.presets);

  presetNames.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    presetSelect.appendChild(option);
  });

  updatePreview();
}

function updatePreview() {
  const selected = presetSelect.value;
  const entries = currentConfig?.presets?.[selected] || {};
  previewEl.textContent = JSON.stringify(entries, null, 2);
}

async function loadConfig() {
  try {
    const stored = await chrome.storage.local.get("customConfig");
    if (stored.customConfig) {
      renderUI(normalizeConfig(stored.customConfig));
      return;
    }

    const response = await fetch(chrome.runtime.getURL("presets.json"));
    const json = await response.json();
    renderUI(normalizeConfig(json));
  } catch (err) {
    setStatus(err.message, true);
  }
}

presetSelect.addEventListener("change", () => {
  updatePreview();
  setStatus("");
});

applyBtn.addEventListener("click", async () => {
  const selected = presetSelect.value;
  const entries = currentConfig?.presets?.[selected];
  if (!entries) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || tab.url.startsWith("chrome://")) {
      setStatus("Cannot access localStorage on this page.", true);
      return;
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (items, shouldClear) => {
        if (shouldClear) {
          window.localStorage.clear();
        }
        for (const [key, value] of Object.entries(items)) {
          const serialized =
            typeof value === "string" ? value : JSON.stringify(value);
          window.localStorage.setItem(key, serialized);
        }
      },
      args: [entries, clearFirstEl.checked]
    });

    const count = Object.keys(entries).length;
    setStatus(`Applied ${count} key(s) from "${selected}".`);
  } catch (err) {
    setStatus(`Failed: ${err.message}`, true);
  }
});

fileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = normalizeConfig(JSON.parse(text));
    await chrome.storage.local.set({ customConfig: parsed });
    renderUI(parsed);
    setStatus(`Loaded "${parsed.name}" (v${parsed.version}).`);
  } catch (err) {
    setStatus(`Invalid JSON: ${err.message}`, true);
  } finally {
    fileInput.value = "";
  }
});

resetBtn.addEventListener("click", async () => {
  await chrome.storage.local.remove("customConfig");
  await loadConfig();
  setStatus("Reset to bundled presets.json.");
});

loadConfig();