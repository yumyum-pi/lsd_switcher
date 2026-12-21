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
const saveSection = document.getElementById("saveSection");
const keyFilterInput = document.getElementById("keyFilter");
const keyListEl = document.getElementById("keyList");
const keyCountEl = document.getElementById("keyCount");
const selectAllBtn = document.getElementById("selectAll");
const selectNoneBtn = document.getElementById("selectNone");
const reloadKeysBtn = document.getElementById("reloadKeys");
const presetNameInput = document.getElementById("presetNameInput");
const presetNameList = document.getElementById("presetNames");
const saveBtn = document.getElementById("saveBtn");
const saveTargetEl = document.getElementById("saveTarget");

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

  presetNameList.innerHTML = "";
  presetNames.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    presetNameList.appendChild(option);
  });

  updatePreview();
  updateSaveButton();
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

// Where the current config came from: "path" | "snapshot" | "bundled".
let currentSource = { kind: "bundled", path: null };

function setSource(kind, path = null) {
  currentSource = { kind, path };
  sourceInfoEl.textContent =
    kind === "path"
      ? `Source: ${path} (re-read on open)`
      : kind === "snapshot"
        ? "Source: imported file (snapshot)"
        : "Source: bundled presets.json";
  updateSaveTarget();
}

async function loadConfig() {
  try {
    const stored = await chrome.storage.local.get(["configPath", "customConfig"]);

    if (stored.configPath) {
      pathInput.value = stored.configPath;
      setSource("path", stored.configPath);
      try {
        renderUI(await loadFromUrl(toConfigUrl(stored.configPath)));
      } catch (err) {
        setStatus(`Could not load path: ${err.message}`, true);
      }
      return;
    }

    pathInput.value = "";
    if (stored.customConfig) {
      setSource("snapshot");
      renderUI(normalizeConfig(stored.customConfig));
      return;
    }

    setSource("bundled");
    const response = await fetch(chrome.runtime.getURL("presets.json"));
    const json = await response.json();
    renderUI(normalizeConfig(json));
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^(chrome|chrome-extension|edge|about):/.test(tab.url)) {
    throw new Error("Cannot access localStorage on this page.");
  }
  return tab;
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
    const tab = await getActiveTab();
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
    setSource("snapshot");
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
  await loadConfig();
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
    setSource("path", raw);
    setStatus(`Loaded "${parsed.name}" (v${parsed.version}).`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

loadPathBtn.addEventListener("click", loadPath);
pathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadPath();
});

// ---------------------------------------------------------------------------
// Save localStorage from the active tab into a preset
// ---------------------------------------------------------------------------

let tabEntries = {}; // raw string values read from the page

// localStorage holds strings. Store JSON-looking values (objects, numbers,
// booleans) as real JSON in the preset so the file stays readable, but only
// when that round-trips exactly through Apply. Strings stay strings.
function toPresetValue(raw) {
  try {
    const value = JSON.parse(raw);
    if (typeof value !== "string" && JSON.stringify(value) === raw) return value;
  } catch {
    // not JSON — keep as string
  }
  return raw;
}

async function readTabStorage() {
  const tab = await getActiveTab();
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const out = {};
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        out[key] = window.localStorage.getItem(key);
      }
      return out;
    }
  });
  return injection?.result || {};
}

function keyCheckboxes() {
  return [...keyListEl.querySelectorAll("input[type=checkbox]")];
}

function updateKeyCount() {
  const boxes = keyCheckboxes();
  const checked = boxes.filter((b) => b.checked).length;
  keyCountEl.textContent = boxes.length ? `(${checked}/${boxes.length})` : "";
  updateSaveButton();
}

function renderKeyList() {
  keyListEl.innerHTML = "";
  const keys = Object.keys(tabEntries).sort((a, b) => a.localeCompare(b));

  if (!keys.length) {
    const empty = document.createElement("div");
    empty.className = "key-empty";
    empty.textContent = "No localStorage keys on this page.";
    keyListEl.appendChild(empty);
    updateKeyCount();
    return;
  }

  // Updating an existing preset? Pre-select the keys it already has.
  const existing = currentConfig?.presets?.[presetNameInput.value.trim()];
  const overlap = existing ? keys.filter((k) => k in existing) : [];
  const preselect = overlap.length ? new Set(overlap) : null;

  for (const key of keys) {
    const row = document.createElement("label");
    row.className = "key-row";
    row.title = `${key} = ${tabEntries[key]}`;

    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = key;
    box.checked = preselect ? preselect.has(key) : true;
    box.addEventListener("change", updateKeyCount);

    const name = document.createElement("span");
    name.className = "key-name";
    name.textContent = key;

    const value = document.createElement("span");
    value.className = "key-value";
    value.textContent = tabEntries[key];

    row.append(box, name, value);
    keyListEl.appendChild(row);
  }

  applyKeyFilter();
  updateKeyCount();
}

function applyKeyFilter() {
  const q = keyFilterInput.value.trim().toLowerCase();
  for (const row of keyListEl.querySelectorAll(".key-row")) {
    const key = row.querySelector("input").value.toLowerCase();
    row.hidden = q !== "" && !key.includes(q);
  }
}

async function loadTabKeys() {
  try {
    tabEntries = await readTabStorage();
    renderKeyList();
  } catch (err) {
    tabEntries = {};
    keyListEl.innerHTML = "";
    updateKeyCount();
    setStatus(err.message, true);
  }
}

function setVisibleChecked(checked) {
  for (const box of keyCheckboxes()) {
    if (!box.closest(".key-row").hidden) box.checked = checked;
  }
  updateKeyCount();
}

function isLocalPath(path) {
  try {
    return toConfigUrl(path).startsWith("file:");
  } catch {
    return false;
  }
}

function basename(path) {
  const isUrl = /^[a-z]+:\/\//i.test(path);
  const name = (isUrl ? path.split(/[?#]/)[0] : path).split(/[\\/]/).pop();
  if (!name) return "presets.json";
  try {
    return isUrl ? decodeURIComponent(name) : name;
  } catch {
    return name;
  }
}

function updateSaveTarget() {
  const { kind, path } = currentSource;
  if (kind === "path" && isLocalPath(path)) {
    saveTargetEl.textContent = `Writes to: ${path}`;
  } else if (kind === "snapshot") {
    saveTargetEl.textContent = "Writes to: imported snapshot (not the original file)";
  } else {
    const what = kind === "path" ? "URL sources are" : "The bundled file is";
    saveTargetEl.textContent = `${what} read-only — an updated copy will be downloaded.`;
  }
}

function updateSaveButton() {
  const name = presetNameInput.value.trim();
  const selected = keyCheckboxes().filter((b) => b.checked).length;
  saveBtn.disabled = !name || !selected;
  saveBtn.textContent =
    name && currentConfig?.presets && name in currentConfig.presets
      ? `Overwrite "${name}"`
      : "Save as New Preset";
}

// Adds/replaces a preset in the raw file JSON, keeping its other fields.
// Single-set files ({ localStorage: {...} }) are upgraded to { presets: {...} }.
function upsertPreset(raw, name, values) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Preset file root must be a JSON object.");
  }
  if (!raw.presets || typeof raw.presets !== "object") {
    const single = raw.localStorage || raw.values;
    raw.presets = single ? { [raw.name || "Default Preset"]: single } : {};
    delete raw.localStorage;
    delete raw.values;
  }
  raw.presets[name] = values;
  return raw;
}

function serialize(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}

// --- Persisted file handles (IndexedDB; chrome.storage can't hold them) ---

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("lsd-switch", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("fileHandles");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function handleStore(mode, fn) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("fileHandles", mode);
    const req = fn(tx.objectStore("fileHandles"));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

const getHandle = (path) => handleStore("readonly", (s) => s.get(path));
const putHandle = (path, h) => handleStore("readwrite", (s) => s.put(h, path));
const deleteHandle = (path) => handleStore("readwrite", (s) => s.delete(path));

async function hasWriteAccess(handle) {
  const opts = { mode: "readwrite" };
  if ((await handle.queryPermission(opts)) === "granted") return true;
  return (await handle.requestPermission(opts)) === "granted";
}

// Browsers can't write to a path directly, so the user picks the file once;
// we verify it is the same file as the configured path and remember it.
async function getWritableHandle(path) {
  const saved = await getHandle(path);
  if (saved) {
    if (!(await hasWriteAccess(saved))) throw new Error("Write permission was denied.");
    return saved;
  }

  const expected = basename(path);
  setStatus(`Select ${expected} to allow saving (one-time).`);
  const [handle] = await window.showOpenFilePicker({
    id: "lsd-preset-file",
    types: [{ description: "JSON", accept: { "application/json": [".json"] } }]
  });

  const [picked, onDisk] = await Promise.all([
    handle.getFile().then((f) => f.text()),
    readUrl(toConfigUrl(path))
  ]);
  if (handle.name !== expected || picked !== onDisk) {
    throw new Error(`The selected file doesn't match ${path}. Pick that same file.`);
  }
  if (!(await hasWriteAccess(handle))) throw new Error("Write permission was denied.");
  await putHandle(path, handle);
  return handle;
}

async function writeToPathFile(path, name, values) {
  const handle = await getWritableHandle(path);
  let text;
  try {
    text = await (await handle.getFile()).text(); // fresh read; don't clobber edits
  } catch (err) {
    if (err.name === "NotFoundError") {
      await deleteHandle(path);
      throw new Error("File was moved or deleted. Save again to re-select it.");
    }
    throw err;
  }
  const updated = upsertPreset(JSON.parse(text), name, values);
  const config = normalizeConfig(updated);
  const writable = await handle.createWritable();
  await writable.write(serialize(updated));
  await writable.close();
  return config;
}

function downloadJson(obj, filename) {
  const url = URL.createObjectURL(new Blob([serialize(obj)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function savePreset() {
  const name = presetNameInput.value.trim();
  const keys = keyCheckboxes().filter((b) => b.checked).map((b) => b.value);
  if (!name || !keys.length) return;

  const values = Object.fromEntries(keys.map((k) => [k, toPresetValue(tabEntries[k])]));
  const { kind, path } = currentSource;
  saveBtn.disabled = true;

  try {
    let config;
    let message;

    if (kind === "path" && isLocalPath(path)) {
      config = await writeToPathFile(path, name, values);
      message = `Saved ${keys.length} key(s) to "${name}" in ${basename(path)}.`;
    } else if (kind === "snapshot") {
      const { customConfig } = await chrome.storage.local.get("customConfig");
      const updated = upsertPreset(structuredClone(customConfig), name, values);
      await chrome.storage.local.set({ customConfig: updated });
      config = normalizeConfig(updated);
      message = `Saved ${keys.length} key(s) to "${name}" in the imported snapshot.`;
    } else {
      const raw =
        kind === "path"
          ? JSON.parse(await readUrl(toConfigUrl(path)))
          : await (await fetch(chrome.runtime.getURL("presets.json"))).json();
      const updated = upsertPreset(raw, name, values);
      const filename = kind === "path" ? basename(path) : "presets.json";
      downloadJson(updated, filename);
      config = normalizeConfig(updated);
      message = `Downloaded ${filename} with "${name}". Load it via Preset File Path to use it.`;
    }

    renderUI(config);
    presetSelect.value = name;
    updatePreview();
    setStatus(message);
  } catch (err) {
    if (err.name === "AbortError") setStatus("Save cancelled.", true);
    else setStatus(`Save failed: ${err.message}`, true);
  } finally {
    updateSaveButton();
  }
}

saveSection.addEventListener("toggle", () => {
  if (saveSection.open) loadTabKeys();
});
reloadKeysBtn.addEventListener("click", loadTabKeys);
selectAllBtn.addEventListener("click", () => setVisibleChecked(true));
selectNoneBtn.addEventListener("click", () => setVisibleChecked(false));
keyFilterInput.addEventListener("input", applyKeyFilter);
presetNameInput.addEventListener("input", () => {
  // Picking an existing preset re-selects the keys it already contains.
  const name = presetNameInput.value.trim();
  if (currentConfig?.presets?.[name] && Object.keys(tabEntries).length) renderKeyList();
  else updateSaveButton();
});
saveBtn.addEventListener("click", savePreset);

loadConfig();
