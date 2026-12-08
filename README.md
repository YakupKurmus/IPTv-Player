# Emsny-IpTv

Moderner IPTV-Player als **Electron Desktop-App (macOS / Windows / Linux)** und **Web-App** — aufgebaut mit React, TypeScript, Vite, HLS.js, MPEGTS.js und einem integrierten Express-IPTV-Proxy (CORS-frei für M3U8, Xtream Codes & XMLTV EPG).

## Funktionen

- **Navigation & Dark-Glass-UI:** Einklappbare Seitenleiste mit *Start*, *Favoriten*, aufklappbaren Playlists (*Live TV*, *Serien*, *Filme*), *TV-Programmführer*, *Downloads*, *Aufnahmen*, *Einstellungen* und *+ Playlist hinzufügen*
- **IPTV-Quellen:** M3U / M3U8 (URL & lokale Datei), Xtream Codes API (`player_api.php`), XMLTV EPG (inkl. `.gz`-Dekomprimierung) sowie Plex/Jellyfin/Emby-Konfiguration
- **TV-Programmführer (EPG):** Vollbild-Zeitleiste (*Heute*), Kategorie-Dropdown (*Kürzlich gesehen*, *Favoriten*, *Kategorien*), Programmsuche, *Farbenfroh*/*Graustufen* & *Liste*/*Gitter*
- **Filme & Serien (VOD):** Full-Bleed-Detailansichten mit Bewertungen, Besetzung, Staffel-/Episoden-Auswahl, *Weiterschauen*, Favoriten & Downloads
- **Video-Player & Multi-View:** HLS.js + MPEGTS.js + HTML5, Qualitätsauswahl (`4K`/Auto), Bild-in-Bild, Untertitel (anpassbare Schriftgröße), Sender-/Episoden-Drawer & Multi-View (bis zu 4 Streams gleichzeitig)
- **Einstellungen & Backup:** Thema (*System* / *Hell* / *Dunkel*), Namen bereinigen, User-Agent, Live-Stream-Format (`TS` / `M3U8`), Pufferdauer, EPG-Verwaltung & JSON-Backup Export/Import

## Starten

### 1. Abhängigkeiten installieren
```bash
npm install
```

### 2. Als Web-App starten (Frontend + Proxy-Server)
```bash
npm run dev
```
Öffne anschließend `http://localhost:5173`.

### 3. Als macOS / Desktop-App (Electron) starten
```bash
npm run dev:electron
```

### 4. Als installierbare macOS-App (`.dmg` / `.zip`) bauen
```bash
npm run build:mac
```
Für Windows (`npm run build:win`) oder Linux (`npm run build:linux`). Die fertige App liegt danach im Ordner `release/`.
