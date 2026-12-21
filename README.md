# LSD Switch — Local Storage Defaults (`LSD_SWITCH`)

A lightweight Manifest V3 Chrome extension that lets you switch between predefined `localStorage` key-value presets using a versioned JSON file.

## Features

- **Versioned JSON Config:** Define a config `name`, `version`, and multiple named presets in a single JSON file.
- **Live Preview:** Inspect the exact key-value pairs before injecting them into the active tab.
- **Automatic Serialization:** Non-string values (objects, arrays, booleans, numbers) are automatically serialized with `JSON.stringify()` when written to `localStorage`.
- **Clean Slate Option:** Toggle whether to clear existing `localStorage` before applying a preset.
- **Custom JSON Import:** Load an external JSON config file directly from the popup or reset back to the bundled `presets.json`.
- **Configurable Preset Path:** Point the extension at a JSON file on disk or a URL; it is re-read each time the popup opens.
- **Save Page State as a Preset:** Read the active tab's `localStorage`, choose which keys to keep, name the preset (new or existing), and write it back into the loaded preset file.
- **Minimal Permissions:** Uses `activeTab`, `scripting`, and `storage` so it only accesses the page when you click **Apply to Active Tab**. `file:///*` access is used only to read your preset file, and web origins are requested only when you choose a URL.

## Project Structure

```text
lsd-switch/
├── manifest.json   # Extension manifest (MV3)
├── popup.html      # Extension popup UI and styling
├── popup.js        # Config loading, preview rendering, and script injection
├── presets.json    # Bundled default presets
└── README.md
```

## JSON Configuration Format

Your `presets.json` (or any imported `.json` file) should include `name`, `version`, and a `presets` object mapping preset labels to `localStorage` key-value pairs:

```json
{
  "name": "App LocalStorage Config",
  "version": "1.0.0",
  "presets": {
    "Admin (Dark Theme)": {
      "role": "admin",
      "theme": "dark",
      "onboardingComplete": true,
      "flags": {
        "betaSidebar": true,
        "verboseLogging": true
      }
    },
    "Standard User (Light Theme)": {
      "role": "user",
      "theme": "light",
      "onboardingComplete": true,
      "flags": {
        "betaSidebar": false,
        "verboseLogging": false
      }
    },
    "Fresh Guest": {
      "role": "guest",
      "theme": "system",
      "onboardingComplete": false
    }
  }
}
```

> **Note:** Single-set configs using `"localStorage"` or `"values"` at the root instead of `"presets"` are also supported automatically by `popup.js`.

## Installation (Developer Mode)

1. Clone or download this repository into a local folder (e.g., `lsd-switch`).
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the `lsd-switch` folder.
5. *(Optional)* Pin **LSD Switch** to your toolbar for quick access.

## Usage

1. Navigate to the website where you want to update `localStorage`.
2. Click the **LSD_SWITCH** extension icon in the toolbar.
3. Choose a preset from the **Choose Preset** dropdown and review the **Keys to Apply** preview.
4. Optionally check **Clear existing localStorage before applying**.
5. Click **Apply to Active Tab**.
6. Refresh the page if your web app needs to re-read `localStorage` on load.

### Choosing the Preset File Path

- Enter an absolute path (e.g. `/Users/me/presets.json`) or a `file://` / `http(s)://` URL in **Preset File Path** and click **Load** (or press Enter).
- The path is remembered and the file is **re-read every time the popup opens**, so edits to the file are picked up automatically.
- For local paths, enable **Allow access to file URLs** for LSD Switch on `chrome://extensions` (open the extension's **Details** page).
- For `http(s)` URLs, Chrome asks for permission to access that site the first time.

### Using a Custom JSON File

- Click **Import custom JSON** in the popup footer to load a different `.json` config file. This stores a one-time snapshot via `chrome.storage.local`; later edits to the file are not picked up. Use **Preset File Path** for that.
- Click **Reset to bundled** at any time to clear the saved path or import and go back to the default `presets.json` in the extension folder.

### Saving the Active Tab's localStorage to a Preset

1. Open **Save Active Tab's localStorage to Preset** in the popup. The page's keys are listed with their current values.
2. Pick the keys to save: tick them individually, use **Filter keys…**, or use **All** / **None** (these apply to the filtered keys). **Reload** reads the page again.
3. Enter a **Preset Name**. A new name adds a preset. Picking an existing name from the suggestions overwrites it and pre-selects that preset's keys.
4. Click **Save**. Where it is written depends on the current source:
   - **Local Preset File Path:** written into that file. The first save asks you to select the file once. It must be the same file, so the browser can grant write access. After that, saves go straight to it.
   - **Imported snapshot:** the stored snapshot is updated.
   - **Bundled `presets.json` or an `http(s)` URL:** read-only, so an updated copy is downloaded instead.

Values that are valid JSON (objects, arrays, numbers, booleans) are stored as JSON in the file and everything else as strings, so **Apply** writes back exactly the same `localStorage` values. Other fields in the file (`name`, `version`, other presets) are kept. A single-set file (`"localStorage"` / `"values"`) is converted to the `"presets"` format.

## Limitations

- Cannot inject scripts or modify `localStorage` on restricted browser pages such as `chrome://`, `chrome-extension://`, or the Chrome Web Store.

## License

MIT