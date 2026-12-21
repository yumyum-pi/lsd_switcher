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
const pathInput = document.getElementById("pathInput");
const loadPathBtn = document.getElementById("loadPathBtn");
const sourceInfoEl = document.getElementById("sourceInfo");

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

// Turns an absolute path ("/Users/me/presets.json", "C:\\presets.json"),
// a file:/// URL, or an http(s):// URL into a URL we can request.
function toConfigUrl(input) {
  const value = input.trim();
  if (!value) throw new Error("Enter a file path or URL.");
  if (/^(https?|file):\/\//i.test(value)) return value;
  if (value.startsWith("~")) {
    throw new Error("Use an absolute path (\"~\" is not supported).");
  }
  if (value.startsWith("/")) return "file://" + encodeURI(value);
  if (/^[a-zA-Z]:[\\/]/.test(value)) {
    return "file:///" + encodeURI(value.replace(/\\/g, "/"));
  }
  throw new Error("Path must be absolute (e.g. /Users/me/presets.json).");
}

// fetch() does not support file:// URLs, so use XHR for everything.
function readUrl(url) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.onload = () => {
      const isFile = url.startsWith("file:");
      const ok = isFile ? xhr.responseText !== "" : xhr.status >= 200 && xhr.status < 300;
      if (ok) resolve(xhr.responseText);
      else reject(new Error(isFile ? "File is empty or could not be read." : `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Could not read file."));
    xhr.send();
  });
}

async function ensureAccess(url) {
  if (url.startsWith("file:")) {
    const allowed = await new Promise((r) =>
      chrome.extension.isAllowedFileSchemeAccess(r)
    );
    if (!allowed) {
      throw new Error(
        'Enable "Allow access to file URLs" for LSD Switch in chrome://extensions.'
      );
    }
    return;
  }
  const origin = new URL(url).origin + "/*";
  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) throw new Error(`Permission to access ${origin} was denied.`);
}

async function loadFromUrl(url) {
  const text = await readUrl(url);
  try {
    return normalizeConfig(JSON.parse(text));
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
}

function setSource(text) {
  sourceInfoEl.textContent = text;
}

async function loadConfig() {
  try {
    const stored = await chrome.storage.local.get(["configPath", "customConfig"]);

    if (stored.configPath) {
      pathInput.value = stored.configPath;
      setSource(`Source: ${stored.configPath} (re-read on open)`);
      try {
        renderUI(await loadFromUrl(toConfigUrl(stored.configPath)));
      } catch (err) {
        setStatus(`Could not load path: ${err.message}`, true);
      }
      return;
    }

    pathInput.value = "";
    if (stored.customConfig) {
      setSource("Source: imported file (snapshot)");
      renderUI(normalizeConfig(stored.customConfig));
      return;
    }

    setSource("Source: bundled presets.json");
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
    await chrome.storage.local.remove("configPath");
    pathInput.value = "";
    setSource("Source: imported file (snapshot)");
    renderUI(parsed);
    setStatus(`Loaded "${parsed.name}" (v${parsed.version}).`);
  } catch (err) {
    setStatus(`Invalid JSON: ${err.message}`, true);
  } finally {
    fileInput.value = "";
  }
});

resetBtn.addEventListener("click", async () => {
  await chrome.storage.local.remove(["customConfig", "configPath"]);
  setStatus("");
  await async function loadPath() {
  const raw = pathInput.value.trim();
  try {
    const url = toConfigUrl(raw);
    await ensureAccess(url);
    const parsed = await loadFromUrl(url);
    await chrome.storage.local.set({ configPath: raw });
    await chrome.storage.local.remove("customConfig");
    renderUI(parsed);
    setSource(`Source: ${raw} (re-read on open)`);
    setStatus(`Loaded "${parsed.name}" (v${parsed.version}).`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

loadPathBtn.addEventListener("click", loadPath);
pathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadPath();
});

loadConfig();
  setStatus("Reset to bundled presets.json.");
});

async function loadPath() {
  const raw = pathInput.value.trim();
  try {
    const url = toConfigUrl(raw);
    await ensureAccess(url);
    const parsed = await loadFromUrl(url);
    await chrome.storage.local.set({ configPath: raw });
    await chrome.storage.local.remove("customConfig");
    renderUI(parsed);
    setSource(`Source: ${raw} (re-read on open)`);
    setStatus(`Loaded "${parsed.name}" (v${parsed.version}).`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

loadPathBtn.addEventListener("click", loadPath);
pathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadPath();
});

loadConfig();