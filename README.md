# LSD Switch — Local Storage Defaults (`LSD_SWITCH`)

A lightweight Manifest V3 Chrome extension that lets you switch between predefined `localStorage` key-value presets using a versioned JSON file.

## Features

- **Versioned JSON Config:** Define a config `name`, `version`, and multiple named presets in a single JSON file.
- **Live Preview:** Inspect the exact key-value pairs before injecting them into the active tab.
- **Automatic Serialization:** Non-string values (objects, arrays, booleans, numbers) are automatically serialized with `JSON.stringify()` when written to `localStorage`.
- **Clean Slate Option:** Toggle whether to clear existing `localStorage` before applying a preset.
- **Custom JSON Import:** Load an external JSON config file directly from the popup or reset back to the bundled `presets.json`.
- **Minimal Permissions:** Uses `activeTab`, `scripting`, and `storage` so it only accesses the page when you click **Apply to Active Tab**.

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

### Using a Custom JSON File

- Click **Import custom JSON** in the popup footer to load a different `.json` config file (stored locally via `chrome.storage.local`).
- Click **Reset to bundled** at any time to revert to the default `presets.json` in the extension folder.

## Limitations

- Cannot inject scripts or modify `localStorage` on restricted browser pages such as `chrome://`, `chrome-extension://`, or the Chrome Web Store.

## License

MIT