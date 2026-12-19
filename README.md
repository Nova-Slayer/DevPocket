# NullKit

**A tactile, zero-lag developer instrument OS with 150 local-first utilities.**

Built by **Nova Slayer (Chandan Kumar)**.

- **Live App:** https://nullkit.web.app
- **Android APK:** [GitHub Releases](../../releases)

## Highlights

- **Multi-view app shell:** `Home`, `Tools` (all 150), `Saved`, `Sets` (Collections Studio), `Log` (Activity & Copy History), and `Prefs`
- **Customizable workspace:** `Dark / Light / System` mode, 4 surface tones (`Obsidian`, `Steel`, `Espresso`, `Pure OLED`), 3 layout densities, 3 corner profiles — applied pre-paint with zero FOUC
- **3 Catalog Views:** Sculpted Cards, Compact Grid, and Precision Table with gliding active indicators
- **Full-height Instrument Studio Sheet** with category sibling quick-switcher, pin, add-to-set & wide mode
- **Keyboard-first:** `/` to search, `⌘K` / `Ctrl+K` for Spotlight palette with arrow-key navigation, `Esc` to close
- **Offline-first PWA:** modular HTML/CSS/JS cached via Service Worker (`nullkit-v3`)

## Structure

```text
├── index.html
├── manifest.json
├── sw.js
├── firebase.json
├── assets/
│   ├── css/ (tokens.css, shell.css, studio.css)
│   ├── js/  (tools-data.js, tools-engine.js, app.js)
│   └── icons/favicon.svg
├── LICENSE
└── README.md
```

## License

MIT — see [LICENSE](LICENSE).
