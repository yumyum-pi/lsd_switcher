let currentConfig = null;

const $ = (id) => document.getElementById(id);

// Source card
const sourceNameEl = $("sourceName");
const sourceMetaEl = $("sourceMeta");
const browseBtn = $("browseBtn");
const reconnectNotice = $("reconnectNotice");
const reconnectBtn = $("reconnectBtn");
const linkPathNotice = $("linkPathNotice");
const linkPathName = $("linkPathName");
const linkPathInput = $("linkPathInput");
const linkPathBtn = $("linkPathBtn");
const fileAccessNotice = $("fileAccessNotice");
const openSettingsBtn = $("openSettingsBtn");
const moreSources = $("moreSources");
const pathInput = $("pathInput");
const loadPathBtn = $("loadPathBtn");
const fileInput = $("fileInput");
const resetBtn = $("resetBtn");

// Tabs
const tabApply = $("tabApply");
const tabSave = $("tabSave");
const panelApply = $("panelApply");
const panelSave = $("panelSave");

// Apply panel
const applyEmpty = $("applyEmpty");
const applyBody = $("applyBody");
const applyEmptyText = $("applyEmptyText");
const goSaveBtn = $("goSaveBtn");
const presetSelect = $("presetSelect");
const deletePresetBtn = $("deletePresetBtn");
const deleteLabel = $("deleteLabel");
const presetKeyCount = $("presetKeyCount");
const previewBody = $("previewBody");
const clearFirstEl = $("clearFirst");
const reloadAfterEl = $("reloadAfter");
const applyBtn = $("applyBtn");

// Save panel
const readOnlyNotice = $("readOnlyNotice");
const readOnlyBrowseBtn = $("readOnlyBrowseBtn");
const presetNameInput = $("presetNameInput");
const presetNameList = $("presetNames");
const nameHint = $("nameHint");
const keyCountEl = $("keyCount");
const selectAllBtn = $("selectAll");
const selectNoneBtn = $("selectNone");
const reloadKeysBtn = $("reloadKeys");
const keyFilterInput = $("keyFilter");
const keyListEl = $("keyList");
const saveBtn = $("saveBtn");
const saveTargetEl = $("saveTarget");

const statusEl = $("status");

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

let statusTimer = null;

// Success messages fade after a few seconds; errors stay until dismissed
// or replaced.
function setStatus(message, isError = false) {
  clearTimeout(statusTimer);
  statusEl.hidden = !message;
  statusEl.textContent = message || "";
  statusEl.classList.toggle("error", isError);
  if (message && !isError) {
    statusTimer = setTimeout(() => (statusEl.hidden = true), 4000);
  }
}

statusEl.addEventListener("click", () => setStatus(""));

// ---------------------------------------------------------------------------
// Preferences (remembered between popup openings)
// ---------------------------------------------------------------------------

let prefs = { clearFirst: false, reloadAfter: false, tab: "apply", preset: null };

async function loadPrefs() {
  const { prefs: stored } = await chrome.storage.local.get("prefs");
  prefs = { ...prefs, ...stored };
  clearFirstEl.checked = prefs.clearFirst;
  reloadAfterEl.checked = prefs.reloadAfter;
}

function savePrefs(patch) {
  prefs = { ...prefs, ...patch };
  chrome.storage.local.set({ prefs }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Config parsing and rendering
// ---------------------------------------------------------------------------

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
    name: raw.name || "LSD Switcher Config",
    version: raw.version || "1.0.0",
    presets
  };
}

function renderUI(config) {
  currentConfig = config;
  const presetNames = Object.keys(config?.presets || {});

  // Keep the current selection, else the last one used, else the first.
  const wanted = [presetSelect.value, prefs.preset].find((n) => presetNames.includes(n));

  presetSelect.innerHTML = "";
  presetNameList.innerHTML = "";
  for (const name of presetNames) {
    presetSelect.add(new Option(name, name));
    presetNameList.appendChild(new Option(name));
  }
  if (wanted) presetSelect.value = wanted;

  const empty = presetNames.length === 0;
  applyEmpty.hidden = !empty;
  applyBody.hidden = empty;
  applyEmptyText.textContent = config
    ? "No presets in this file yet."
    : "No presets loaded. Choose a preset file above.";
  goSaveBtn.hidden = !config;

  renderSource();
  updatePreview();
  updateSaveUI();
  updateDeleteButton();
}

function updatePreview() {
  const entries = Object.entries(currentConfig?.presets?.[presetSelect.value] || {});
  presetKeyCount.textContent = `(${plural(entries.length, "key")})`;
  previewBody.innerHTML = "";

  if (!entries.length) {
    const row = previewBody.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 2;
    cell.className = "empty";
    cell.textContent = "This preset has no keys.";
  }

  for (const [key, value] of entries) {
    const shown = typeof value === "string" ? value : JSON.stringify(value);
    const row = previewBody.insertRow();
    const k = row.insertCell();
    const v = row.insertCell();
    k.textContent = key;
    k.title = key;
    v.textContent = shown;
    v.title = shown;
  }
  applyBtn.disabled = !presetSelect.value;
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

// Where the current config came from:
//   "file"     – chosen with Choose file… (path = file name; handle in IndexedDB)
//   "path"     – typed absolute path
//   "snapshot" – imported copy in chrome.storage
//   "bundled"  – presets.json shipped with the extension
let currentSource = { kind: "bundled", path: null };

function setSource(kind, path = null) {
  currentSource = { kind, path };
  reconnectNotice.hidden = true;
  fileAccessNotice.hidden = true;
  linkPathNotice.hidden = kind !== "file";
  linkPathName.textContent = kind === "file" ? path : "";
  linkPathInput.value = "";
  pathInput.value = kind === "path" ? path : "";
  renderSource();
  updateSaveUI();
  updateDeleteButton();
}

function renderSource() {
  const { kind, path } = currentSource;
  const names = {
    file: path,
    path: path && basename(path),
    snapshot: "Imported copy",
    bundled: "presets.json"
  };
  sourceNameEl.innerHTML = "";
  const text = document.createElement("span");
  text.className = "source-name-text";
  text.textContent = names[kind];
  sourceNameEl.title = kind === "path" ? path : names[kind];
  sourceNameEl.appendChild(text);
  const tag = { bundled: "Built-in", snapshot: "Copy" }[kind];
  if (tag) {
    const el = document.createElement("span");
    el.className = "tag";
    el.textContent = tag;
    sourceNameEl.appendChild(el);
  }

  sourceMetaEl.textContent = currentConfig
    ? `${currentConfig.name} · v${currentConfig.version}`
    : "Not loaded";
  sourceMetaEl.title = sourceMetaEl.textContent;
  browseBtn.textContent = kind === "file" || kind === "path" ? "Change…" : "Choose file…";
}

// Trims whitespace and the quotes Windows "Copy as path" adds.
function cleanPath(input) {
  return input.trim().replace(/^(["'])(.*)\1$/, "$2");
}

// Turns an absolute path ("/Users/me/presets.json", "C:\\presets.json")
// or a file:/// URL into a file:// URL we can read.
function toConfigUrl(input) {
  const value = cleanPath(input);
  if (!value) throw new Error("Enter a file path.");
  if (/^file:\/\//i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    throw new Error("Only local files are supported (e.g. /Users/me/presets.json).");
  }
  if (value.startsWith("~")) {
    throw new Error("Use an absolute path (\"~\" is not supported).");
  }
  if (value.startsWith("/")) return "file://" + encodeURI(value);
  if (/^[a-zA-Z]:[\\/]/.test(value)) {
    return "file:///" + encodeURI(value.replace(/\\/g, "/"));
  }
  throw new Error("Path must be absolute (e.g. /Users/me/presets.json).");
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

// fetch() does not support file:// URLs, so use XHR.
function readUrl(url) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.onload = () => {
      if (xhr.responseText !== "") resolve(xhr.responseText);
      else reject(new Error("File is empty or could not be read."));
    };
    xhr.onerror = () => reject(new Error("Could not read file."));
    xhr.send();
  });
}

async function ensureFileAccess() {
  const allowed = await new Promise((r) =>
    chrome.extension.isAllowedFileSchemeAccess(r)
  );
  fileAccessNotice.hidden = allowed;
  if (!allowed) {
    throw new Error('“Allow access to file URLs” is off for LSD Switcher.');
  }
}

function parseConfigText(text) {
  try {
    return normalizeConfig(JSON.parse(text));
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
}

async function loadFromUrl(url) {
  return parseConfigText(await readUrl(url));
}

// Key under which the chosen file's handle is kept in IndexedDB.
const PICKED_FILE = "picked-file";

const JSON_PICKER = {
  id: "lsd-preset-file",
  types: [{ description: "JSON", accept: { "application/json": [".json"] } }]
};

async function readHandle(handle) {
  try {
    return await (await handle.getFile()).text();
  } catch (err) {
    if (err.name === "NotFoundError") {
      throw new Error(`${handle.name} was moved or deleted. Choose it again.`);
    }
    throw err;
  }
}

async function loadFromHandle(handle) {
  return parseConfigText(await readHandle(handle));
}

async function forgetPickedFile() {
  await chrome.storage.local.remove("configFile");
  await deleteHandle(PICKED_FILE);
}

async function browseForFile() {
  try {
    const [handle] = await window.showOpenFilePicker(JSON_PICKER);
    const parsed = await loadFromHandle(handle);
    // Ask for write access now, while we have the click; saving needs it.
    await hasWriteAccess(handle).catch(() => false);
    await putHandle(PICKED_FILE, handle);
    await chrome.storage.local.set({ configFile: handle.name });
    await chrome.storage.local.remove(["configPath", "customConfig"]);
    setSource("file", handle.name);
    renderUI(parsed);
    setStatus(`Loaded ${plural(Object.keys(parsed.presets).length, "preset")} from ${handle.name}.`);
    linkPathInput.focus();
  } catch (err) {
    if (err.name !== "AbortError") setStatus(err.message, true);
  }
}

// Chrome can drop file access between popup openings; re-granting needs a click.
async function reconnectFile() {
  try {
    const handle = await getHandle(PICKED_FILE);
    if (!handle) throw new Error("File access was lost. Choose the file again.");
    if (!(await hasWriteAccess(handle))) throw new Error("Access to the file was denied.");
    const parsed = await loadFromHandle(handle);
    reconnectNotice.hidden = true;
    renderUI(parsed);
    setStatus(`Reconnected to ${handle.name}.`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

// Browsers never reveal a picked file's path, but Chrome forgets access to a
// picked file whenever the popup closes. Reading via a file:// path doesn't
// expire, so once the user gives the path we read through it and keep the
// picked file only for writing.
async function linkPath() {
  const raw = cleanPath(linkPathInput.value);
  try {
    const url = toConfigUrl(raw);
    const handle = await getHandle(PICKED_FILE);
    if (!handle) throw new Error("Choose the file again first.");
    if (basename(raw) !== handle.name) {
      throw new Error(`That path points to ${basename(raw)}, not ${handle.name}.`);
    }
    await ensureFileAccess();
    const onDisk = await readUrl(url);
    const parsed = parseConfigText(onDisk);

    // Reuse the picked file for saving only if it's provably the same file;
    // otherwise the first save asks to pick it again.
    if (await hasWriteAccess(handle).catch(() => false)) {
      if ((await readHandle(handle)) !== onDisk) {
        throw new Error(`The file at that path isn't the ${handle.name} you chose.`);
      }
      await putHandle(raw, handle);
    }

    await chrome.storage.local.set({ configPath: raw });
    await forgetPickedFile();
    setSource("path", raw);
    renderUI(parsed);
    setStatus(`Done. ${handle.name} will now load automatically.`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function loadPath() {
  const raw = cleanPath(pathInput.value);
  try {
    const url = toConfigUrl(raw);
    await ensureFileAccess();
    const parsed = await loadFromUrl(url);
    await chrome.storage.local.set({ configPath: raw });
    await chrome.storage.local.remove("customConfig");
    await forgetPickedFile();
    setSource("path", raw);
    renderUI(parsed);
    moreSources.open = false;
    setStatus(`Loaded ${plural(Object.keys(parsed.presets).length, "preset")} from ${basename(raw)}.`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function importCopy(file) {
  try {
    const parsed = parseConfigText(await file.text());
    await chrome.storage.local.set({ customConfig: parsed });
    await chrome.storage.local.remove("configPath");
    await forgetPickedFile();
    setSource("snapshot");
    renderUI(parsed);
    moreSources.open = false;
    setStatus(`Imported a copy of ${file.name}.`);
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function resetToBundled() {
  await chrome.storage.local.remove(["customConfig", "configPath"]);
  await forgetPickedFile();
  await loadConfig();
  moreSources.open = false;
  setStatus("Switched to the bundled presets.");
}

async function loadConfig() {
  try {
    const stored = await chrome.storage.local.get([
      "configFile",
      "configPath",
      "customConfig"
    ]);

    if (stored.configFile) {
      setSource("file", stored.configFile);
      const handle = await getHandle(PICKED_FILE);
      if (!handle) {
        renderUI(null);
        setStatus("File access was lost. Choose the file again.", true);
      } else if ((await handle.queryPermission({ mode: "read" })) !== "granted") {
        renderUI(null);
        reconnectNotice.hidden = false;
      } else {
        try {
          renderUI(await loadFromHandle(handle));
        } catch (err) {
          renderUI(null);
          setStatus(`Could not load file: ${err.message}`, true);
        }
      }
      return;
    }

    if (stored.configPath) {
      setSource("path", stored.configPath);
      try {
        await ensureFileAccess();
        renderUI(await loadFromUrl(toConfigUrl(stored.configPath)));
      } catch (err) {
        renderUI(null);
        setStatus(`Could not load path: ${err.message}`, true);
      }
      return;
    }

    if (stored.customConfig) {
      setSource("snapshot");
      renderUI(normalizeConfig(stored.customConfig));
      return;
    }

    setSource("bundled");
    const response = await fetch(chrome.runtime.getURL("presets.json"));
    renderUI(normalizeConfig(await response.json()));
  } catch (err) {
    renderUI(null);
    setStatus(err.message, true);
  }
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

function selectTab(name) {
  const isSave = name === "save";
  tabApply.setAttribute("aria-selected", String(!isSave));
  tabSave.setAttribute("aria-selected", String(isSave));
  tabApply.tabIndex = isSave ? -1 : 0;
  tabSave.tabIndex = isSave ? 0 : -1;
  panelApply.hidden = isSave;
  panelSave.hidden = !isSave;
  savePrefs({ tab: name });
  if (isSave) loadTabKeys();
}

tabApply.addEventListener("click", () => selectTab("apply"));
tabSave.addEventListener("click", () => selectTab("save"));
for (const tab of [tabApply, tabSave]) {
  tab.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = tab === tabApply ? tabSave : tabApply;
    next.focus();
    next.click();
  });
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^(chrome|chrome-extension|edge|about):/.test(tab.url)) {
    throw new Error("This page doesn't allow access to its localStorage.");
  }
  return tab;
}

async function applyPreset() {
  const selected = presetSelect.value;
  const entries = currentConfig?.presets?.[selected];
  if (!entries) return;

  applyBtn.disabled = true;
  applyBtn.textContent = "Applying…";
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

    const count = plural(Object.keys(entries).length, "key");
    if (reloadAfterEl.checked) {
      await chrome.tabs.reload(tab.id);
      setStatus(`Applied ${count} from “${selected}” and reloaded the page.`);
    } else {
      setStatus(`Applied ${count} from “${selected}”. Reload the page to see it.`);
    }
  } catch (err) {
    setStatus(`Couldn't apply: ${err.message}`, true);
  } finally {
    applyBtn.textContent = "Apply to this tab";
    applyBtn.disabled = !presetSelect.value;
  }
}

presetSelect.addEventListener("change", () => {
  updatePreview();
  disarmDelete();
  savePrefs({ preset: presetSelect.value });
});
clearFirstEl.addEventListener("change", () => savePrefs({ clearFirst: clearFirstEl.checked }));
reloadAfterEl.addEventListener("change", () => savePrefs({ reloadAfter: reloadAfterEl.checked }));
applyBtn.addEventListener("click", applyPreset);
goSaveBtn.addEventListener("click", () => selectTab("save"));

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
  keyCountEl.textContent = boxes.length ? `(${checked} of ${boxes.length} selected)` : "";
  updateSaveUI();
}

function showKeyListMessage(text) {
  keyListEl.innerHTML = "";
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.textContent = text;
  keyListEl.appendChild(empty);
}

function renderKeyList() {
  keyListEl.innerHTML = "";
  const keys = Object.keys(tabEntries).sort((a, b) => a.localeCompare(b));

  if (!keys.length) {
    showKeyListMessage("This page has no localStorage keys.");
    updateKeyCount();
    return;
  }

  // Replacing an existing preset? Pre-select the keys it already has.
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
  showKeyListMessage("Reading this page…");
  try {
    tabEntries = await readTabStorage();
    renderKeyList();
  } catch (err) {
    tabEntries = {};
    showKeyListMessage(err.message);
    updateKeyCount();
  }
}

function setVisibleChecked(checked) {
  for (const box of keyCheckboxes()) {
    if (!box.closest(".key-row").hidden) box.checked = checked;
  }
  updateKeyCount();
}

function updateSaveUI() {
  const { kind, path } = currentSource;
  const readOnly = kind === "bundled";
  const name = presetNameInput.value.trim();
  const existing = currentConfig?.presets?.[name];
  const selected = keyCheckboxes().filter((b) => b.checked).length;

  readOnlyNotice.hidden = !readOnly;
  saveTargetEl.hidden = readOnly;
  saveTargetEl.textContent =
    kind === "snapshot" ? "Saves to the imported copy" : `Saves to ${path ? basename(path) : ""}`;

  if (existing) {
    nameHint.textContent = `Replaces the existing “${name}” (${plural(Object.keys(existing).length, "key")}).`;
    nameHint.classList.add("replace");
  } else {
    nameHint.textContent = name
      ? "Creates a new preset."
      : "Type a new name, or pick an existing preset to replace it.";
    nameHint.classList.remove("replace");
  }

  saveBtn.disabled = readOnly || !name || !selected || !currentConfig;
  saveBtn.textContent = existing
    ? `Replace preset with ${plural(selected, "key")}`
    : selected
      ? `Save ${plural(selected, "key")} as new preset`
      : "Save preset";
}

// Ensures the raw file JSON has a "presets" object, keeping its other fields.
// Single-set files ({ localStorage: {...} }) are upgraded to { presets: {...} }.
function withPresets(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Preset file root must be a JSON object.");
  }
  if (!raw.presets || typeof raw.presets !== "object") {
    const single = raw.localStorage || raw.values;
    raw.presets = single ? { [raw.name || "Default Preset"]: single } : {};
    delete raw.localStorage;
    delete raw.values;
  }
  return raw;
}

function upsertPreset(raw, name, values) {
  withPresets(raw).presets[name] = values;
  return raw;
}

function removePreset(raw, name) {
  withPresets(raw);
  if (!(name in raw.presets)) {
    throw new Error(`“${name}” is no longer in the file. Reopen the popup to refresh.`);
  }
  delete raw.presets[name];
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
  const [handle] = await window.showOpenFilePicker(JSON_PICKER);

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

async function writeToPathFile(path, mutate) {
  const handle = await getWritableHandle(path);
  try {
    return await writeToHandle(handle, mutate);
  } catch (err) {
    if (err.name === "NotFoundError") {
      await deleteHandle(path);
      throw new Error("File was moved or deleted. Try again to re-select it.");
    }
    throw err;
  }
}

async function writeToPickedFile(mutate) {
  const handle = await getHandle(PICKED_FILE);
  if (!handle) throw new Error("File access was lost. Choose the file again.");
  if (!(await hasWriteAccess(handle))) throw new Error("Write permission was denied.");
  return writeToHandle(handle, mutate);
}

async function writeToHandle(handle, mutate) {
  const text = await readHandle(handle); // fresh read; don't clobber edits
  const updated = mutate(JSON.parse(text));
  const config = normalizeConfig(updated);
  const writable = await handle.createWritable();
  await writable.write(serialize(updated));
  await writable.close();
  return config;
}

// Applies mutate(rawJson) to the current source and persists it.
// Returns the new normalized config and a label for where it was written.
async function updateSource(mutate) {
  const { kind, path } = currentSource;
  if (kind === "file") {
    return { config: await writeToPickedFile(mutate), where: path };
  }
  if (kind === "path") {
    return { config: await writeToPathFile(path, mutate), where: basename(path) };
  }
  if (kind === "snapshot") {
    const { customConfig } = await chrome.storage.local.get("customConfig");
    const updated = mutate(structuredClone(customConfig));
    const config = normalizeConfig(updated);
    await chrome.storage.local.set({ customConfig: updated });
    return { config, where: "the imported copy" };
  }
  throw new Error("The bundled presets are read-only. Choose your own file first.");
}

async function savePreset() {
  const name = presetNameInput.value.trim();
  const keys = keyCheckboxes().filter((b) => b.checked).map((b) => b.value);
  if (saveBtn.disabled || !name || !keys.length) return;

  const values = Object.fromEntries(keys.map((k) => [k, toPresetValue(tabEntries[k])]));
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";

  try {
    const { config, where } = await updateSource((raw) => upsertPreset(raw, name, values));
    presetSelect.value = "";
    savePrefs({ preset: name });
    renderUI(config);
    setStatus(`Saved “${name}” (${plural(keys.length, "key")}) to ${where}.`);
  } catch (err) {
    if (err.name === "AbortError") setStatus("Save cancelled.", true);
    else setStatus(`Couldn't save: ${err.message}`, true);
  } finally {
    updateSaveUI();
  }
}

reloadKeysBtn.addEventListener("click", loadTabKeys);
selectAllBtn.addEventListener("click", () => setVisibleChecked(true));
selectNoneBtn.addEventListener("click", () => setVisibleChecked(false));
keyFilterInput.addEventListener("input", applyKeyFilter);
presetNameInput.addEventListener("input", () => {
  // Picking an existing preset re-selects the keys it already contains.
  const name = presetNameInput.value.trim();
  if (currentConfig?.presets?.[name] && Object.keys(tabEntries).length) renderKeyList();
  else updateSaveUI();
});
presetNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") savePreset();
});
saveBtn.addEventListener("click", savePreset);
readOnlyBrowseBtn.addEventListener("click", browseForFile);

// ---------------------------------------------------------------------------
// Delete the selected preset (click twice to confirm)
// ---------------------------------------------------------------------------

let deleteArmTimer = null;

function disarmDelete() {
  clearTimeout(deleteArmTimer);
  deleteArmTimer = null;
  deletePresetBtn.classList.remove("armed");
  deleteLabel.hidden = true;
}

function updateDeleteButton() {
  disarmDelete();
  const readOnly = currentSource.kind === "bundled";
  deletePresetBtn.disabled = readOnly || !presetSelect.value;
  deletePresetBtn.title = readOnly
    ? "The bundled presets are read-only"
    : "Delete this preset (click twice)";
}

async function deletePreset() {
  const name = presetSelect.value;
  if (!name || currentSource.kind === "bundled") return;

  if (!deleteArmTimer) {
    deletePresetBtn.classList.add("armed");
    deleteLabel.hidden = false;
    deleteArmTimer = setTimeout(disarmDelete, 3000);
    return;
  }

  disarmDelete();
  deletePresetBtn.disabled = true;
  try {
    const { config, where } = await updateSource((raw) => removePreset(raw, name));
    renderUI(config);
    savePrefs({ preset: presetSelect.value });
    setStatus(`Deleted “${name}” from ${where}.`);
  } catch (err) {
    if (err.name === "AbortError") setStatus("Delete cancelled.", true);
    else setStatus(`Couldn't delete: ${err.message}`, true);
  } finally {
    updateDeleteButton();
  }
}

deletePresetBtn.addEventListener("click", deletePreset);

// ---------------------------------------------------------------------------
// Source controls
// ---------------------------------------------------------------------------

browseBtn.addEventListener("click", browseForFile);
reconnectBtn.addEventListener("click", reconnectFile);
linkPathBtn.addEventListener("click", linkPath);
linkPathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") linkPath();
});
openSettingsBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
});
loadPathBtn.addEventListener("click", loadPath);
pathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadPath();
});
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (file) await importCopy(file);
});
resetBtn.addEventListener("click", resetToBundled);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

(async () => {
  await loadPrefs().catch(() => {});
  await loadConfig();
  selectTab(prefs.tab === "save" ? "save" : "apply");
})();
