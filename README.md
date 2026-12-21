# LSD Switch — Local Storage Defaults (`LSD_SWITCH`)

A lightweight Manifest V3 Chrome extension that lets you switch between predefined `localStorage` key-value presets using a versioned JSON file.

## Features

- **Versioned JSON Config:** Define a config `name`, `version`, and multiple named presets in a single JSON file.
- **Pick Your Preset File:** Choose a JSON file with **Choose file…**. It is re-read every time the popup opens, and saved presets are written straight into it.
- **Apply Presets:** Preview a preset's keys and values in a table, then apply them to the active tab. You can clear the page's existing `localStorage` first and reload the page afterwards.
- **Save Page State as a Preset:** Read the active tab's `localStorage`, choose which keys to keep, and save them as a new preset or replace an existing one.
- **Delete Presets:** Remove a preset with a two-click confirm.
- **Remembers Your Choices:** The last tab, the selected preset and the apply options are kept between popup openings.
- **Automatic Serialization:** Non-string values (objects, arrays, booleans, numbers) are written to `localStorage` with `JSON.stringify()`.
- **Minimal Permissions:** Uses `activeTab`, `scripting`, and `storage`, so it only touches a page when you apply or save. `file:///*` access is used only to read your preset file.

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

The popup has a **preset file card** at the top and two tabs: **Apply preset** and **Save from page**.

### Choosing the Preset File

1. Click **Choose file…** (or **Change…**) in the file card and pick a `.json` file, just like a file upload. Its presets load right away.
2. The card then asks for the file's **full path**. Paste it and click **Use path**. On a Mac, select the file in Finder and press **⌥⌘C** to copy its path. This needs **Allow access to file URLs**; if it's off, the card shows an **Open settings** button that takes you to the switch.
3. From then on the file is read through its path every time the popup opens. Edits to the file show up automatically, and you never need to reconnect.

Why the path step: browsers never tell an extension where a picked file is, and Chrome forgets access to a picked file whenever the popup closes. Reading through the path doesn't expire. The picked file is still used for saving and deleting, so after reopening the popup Chrome may ask once for permission when you save.

If you skip the path step, the picked file still works, but the card shows **Reconnect** whenever Chrome has dropped access.
- Until you choose a file, the built-in `presets.json` is used. It is marked **Built-in** and is read-only.
- **More options** in the card has other ways to load presets:
  - **Load from a file path:** type an absolute path (e.g. `/Users/me/presets.json`) or a `file://` URL and click **Load** (or press Enter). This also needs **Allow access to file URLs**. The first save or delete asks you to select the same file once, so the browser can grant write access.
  - **Import a copy…:** stores a copy of a file inside the extension (marked **Copy**). Later edits to the original file are not picked up.
  - **Reset to bundled presets:** goes back to the built-in `presets.json`.

### Applying a Preset

1. Open the website whose `localStorage` you want to change, then click the **LSD_SWITCH** icon.
2. On **Apply preset**, choose a **Preset** and check its **Values**.
3. Optionally tick **Clear the page's existing localStorage first** and/or **Reload the page after applying**.
4. Click **Apply to this tab**.

### Saving the Page's localStorage as a Preset

1. Switch to **Save from page**. The page's keys are listed with their current values.
2. Enter a **Preset name**. A new name creates a preset. Picking an existing name from the suggestions replaces that preset and pre-selects the keys it already has. The hint under the field tells you which will happen.
3. Choose the keys: tick them individually, or use **Filter keys…** together with **All** / **None** (these apply to the filtered keys). **Refresh** reads the page again.
4. Click the save button (or press Enter in the name field). It shows how many keys will be saved and whether it creates or replaces a preset. The line under it shows where the preset will be written.

Values that are valid JSON (objects, arrays, numbers, booleans) are stored as JSON in the file and everything else as strings, so **Apply** writes back exactly the same `localStorage` values. Other fields in the file (`name`, `version`, other presets) are kept. A single-set file (`"localStorage"` / `"values"`) is converted to the `"presets"` format.

### Deleting a Preset

- On **Apply preset**, choose the preset and click the trash button. It turns red and shows **Delete?**. Click it again within 3 seconds to remove the preset.
- Only that preset is removed; the rest of the file is left as-is. Saving and deleting are disabled for the built-in presets.

## Limitations

- Cannot inject scripts or modify `localStorage` on restricted browser pages such as `chrome://`, `chrome-extension://`, or the Chrome Web Store.

## License

MIT