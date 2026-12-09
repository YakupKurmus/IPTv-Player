# Emsny-IpTv

Moderner IPTV-Player für **iPhone / iPad (iOS)**, **macOS / Windows / Linux (Electron)** und **Web** — aufgebaut mit React, TypeScript, Vite, Capacitor iOS, HLS.js, MPEGTS.js und einem integrierten Express-IPTV-Proxy.

## Funktionen

- **Dark-Glass-UI (Desktop & iPhone):** Einklappbare Seitenleiste am Desktop & schwebende iOS Bottom-Tab-Bar + Safe-Area-Support auf dem iPhone
- **IPTV-Quellen:** M3U / M3U8 (URL, lokale Datei & Text-Import), Xtream Codes API (`player_api.php` + `get.php`-Fallback), XMLTV EPG (inkl. `.xml.gz`) sowie Plex/Jellyfin/Emby
- **CORS-freier `http://`-Support:** Integrierter lokaler Proxy/IPC in der Desktop-App & natives iOS `CapacitorHttp` (`NSURLSession`) + `NSAllowsArbitraryLoads` in der iPhone-App
- **TV-Programmführer (EPG):** Vollbild-Zeitleiste (*Heute*), Kategorie-Dropdown, Programmsuche, *Farbenfroh*/*Graustufen* & *Liste*/*Gitter*
- **Filme & Serien (VOD):** Full-Bleed-Detailansichten mit Bewertungen, Besetzung, Staffel-/Episoden-Auswahl, *Weiterschauen*, Favoriten & Downloads
- **Live-TV-Player & Multi-View:** Vorheriger/Nächster Kanal, Kanalliste neben Favoriten mit Kategorie-Auswahl ganz oben, HLS.js / MPEGTS.js / nativer iOS AVPlayer, Qualitätsauswahl, Bild-in-Bild, Untertitel & Multi-View (bis zu 4 Streams)

## Installation auf dem iPhone (iOS)

### Weg 1: Fertige `.ipa`-Datei per Sideloadly / AltStore / SideStore
1. Lade `Emsny-IpTv-1.1.0-iOS.ipa` vom neuesten [GitHub Release](https://github.com/YakupKurmus/IPTv-Player/releases) herunter.
2. Installiere die `.ipa` auf dein iPhone mit **Sideloadly**, **AltStore** oder **SideStore** (funktioniert mit jeder normalen kostenlosen Apple-ID).
3. Auf dem iPhone unter **Einstellungen → Allgemein → VPN & Geräteverwaltung** deiner Apple-ID vertrauen — fertig!

### Weg 2: Direkt über Xcode auf deinem Mac
```bash
git clone https://github.com/YakupKurmus/IPTv-Player.git
cd IPTv-Player
npm install
npm run ios:open
```
In Xcode unter **Signing & Capabilities** dein Team (Apple-ID) auswählen, iPhone per USB anschließen und **▶ Run** klicken.

## Desktop & Web starten

```bash
npm install
npm run dev           # Web-App + lokaler IPTV-Proxy
npm run dev:electron  # macOS / Desktop-App (Electron)
npm run build:mac     # Installierbare macOS .dmg / .zip bauen
```
