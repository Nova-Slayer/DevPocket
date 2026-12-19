# DevPocket

**150 precision, offline-first developer instruments inside a monochrome smoked-glass workstation.**

Built by **Nova Slayer (Chandan Kumar)**.

- **Live Web App:** https://devpocket.web.app
- **Android APK:** [GitHub Releases](../../releases)

## Architecture

Clean modular multi-file structure with zero build step and zero runtime dependencies:

```text
DevPocket/
├── index.html                    # Semantic shell, workstation hero & dual-pane modal
├── manifest.json                 # PWA web app manifest
├── sw.js                         # Offline-first service worker
├── firebase.json                 # Firebase Hosting config & cache headers
├── assets/
│   ├── css/
│   │   ├── tokens.css            # Monochrome chrome palette, bevels & canvas textures
│   │   ├── layout.css            # Floating nav, hero workbench, marquee & bento matrix
│   │   └── components.css        # Instrument cards, ledger view, modal & command palette
│   ├── js/
│   │   ├── tools-data.js         # Complete 150-instrument catalog
│   │   ├── tools-engine.js       # Client-side execution engine
│   │   └── app.js                # Live mini-workbench, telemetry, overlays & SW register
│   └── icons/
│       └── favicon.svg           # Monochrome DP emblem
├── LICENSE
└── README.md
```

## Highlights

- **150 local-first tools** across 9 disciplines (`Web`, `Convert`, `Format`, `Text`, `Encode`, `Generate`, `Design`, `Security`, `Utility`)
- **Live Interactive Hero Workbench** (`JSON`, `Base64`, `UUID v4`, `Text Stats`, `Unix Time`)
- **Clickable Distribution Matrix**, **Grid ↔ Ledger List view**, **Dual-Pane Tool Modal** with sibling quick-switcher & wide mode
- **Keyboard-first workflow**: `/` to search, `⌘K` / `Ctrl+K` for Command Palette, `Esc` to close
- **Locked 60fps**: zero canvas particle loops, `backdrop-filter` strictly on floating chrome/overlays, `content-visibility: auto` on cards, GPU-only `transform`/`opacity` transitions
- **Local privacy**: favorites, recent tools, custom collections, and copy history stay inside `localStorage`

## License

MIT — see [LICENSE](LICENSE).
