<!-- markdownlint-disable MD041 MD001 -->
<div align="center">

# NexusLib

### *Collaborative Multimedia Platform & Progressive Web App (PWA)*

Real-time tracking and synchronization of **Video Games, Movies/Series, Books, Manga, and Collectibles**.
Cloud-synced via **Supabase** (Postgres + Auth + Edge Functions), statically hosted on **GitHub Pages**.

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Live%20Demo-brightgreen?style=for-the-badge&logo=github)](https://angellrnzo.github.io/nexuslib/)
[![PWA Ready](https://img.shields.io/badge/PWA-Installable%20Mobile%20%26%20Desktop-orange?style=for-the-badge&logo=pwa)](https://angellrnzo.github.io/nexuslib/)
[![Supabase](https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com)
[![Discord](https://img.shields.io/badge/Community-Discord-5865F2?style=for-the-badge&logo=discord)](https://discord.gg/UKPUUABgZP)

---

[Live App](https://angellrnzo.github.io/nexuslib/) • [CHANGELOG](CHANGELOG.md) • [HANDOFF](HANDOFF.md) • [TESTING](TESTING.md) • [Design System](docs/DISENO.md) • [Wiki](https://github.com/angellrnzo/nexuslib/wiki) • [Discord](https://discord.gg/UKPUUABgZP)

> **Status (2026-12-01):** v2 (Supabase) in production on `main`. All epics complete (playtime + price history phase 2), technical debt closed, `client_errors` spike alerting to Discord. `beta` is the working branch — merge to `main` once validated on standby (see `HANDOFF.md`).

</div>

---

## Table of Contents

- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Deployment & Setup](#deployment--setup)
- [Automation & Backups](#automation--backups)
- [Documentation](#documentation)
- [Author](#author)
- [License](#license)

---

## Key Features

### Multi-Category Media Management

- **Video Games:** Steam/AppID detection, stable builds, beta branches, patch notes, Steam Deck compatibility, mods tracker, review statistics, update history.
- **Movies & Series:** TMDB catalog, seasons/episodes, airing status, streaming availability, trailers (HLS/YouTube).
- **Books:** Open Library search (ISBN/Work ID), editions browser, "my edition" ownership, chapter progress.
- **Manga:** AniList GraphQL search, volumes, demographics, chapter tracking.
- **Collectibles:** Vendor Tools (Funko, Pokémon, LEGO, Comics), Discogs, Rebrickable, BoardGameGeek — per-source technical datasheet, manual entry with 15 fields, ownership/condition/value tracking.

### Couple & Social Layer

- **Independent profiles** per linked user: status, notes, wishlist, ratings, per-persona visibility matrix.
- **Couple Match:** cross-references both libraries for mutual pending/wishlist items.
- **Comparative Statistics:** per-persona metrics, Balance y Retos card.
- **Social 5D:** item "touches" (toques), activity inbox (FAB, Actividad/Vínculos tabs), unread dots, PWA badge via Badging API.
- **Vínculos:** link requests with per-relationship visibility editor and shared notes.

### Data Portability & Discovery

- **Library backup:** JSON export/import with merge/replace modes and dry-run preview (`export_library_backup` / `import_library_backup` RPCs).
- **Bulk import:** CSV/JSON batch import per category (`bulk_import_library_items`).
- **Release calendar:** upcoming releases from your own library (all categories) + future TCG sets (Magic via Scryfall, Pokémon via pokemontcg.io) with monthly timeline.
- **Smart Cache:** versioned `localStorage` cache with 12h expiration; invalidated via `CACHE_VERSION` bumps.

### PWA Experience

- Installable, offline read-only shell, 60 FPS virtualization, swipe navigation, Android back-button aware modals.
- Full ES/EN internationalization (UI + provider metadata).

---

## System Architecture

```mermaid
flowchart TD
    subgraph Frontend["Frontend Layer (GitHub Pages / PWA)"]
        UI["index.html + css/app.css + js/{core,i18n,app,stats,calendar,backup,boot,umami}.js (vanilla JS SPA)"]
        SW["service-worker.js (network-first same-origin)"]
        Manifest["manifest.json"]
    end

    subgraph Backend["Backend Layer (Supabase)"]
        Auth["Supabase Auth (email+password, magic link)"]
        DB[("Postgres (media_items, library_items, user_media_tracking, links, touches...)")]
        RPC["RPCs security definer (get_items_merged, backup, bulk_import, touches)")]
        EF["Edge Functions (Deno): catalog-search/add, item-refresh, catalog-ttl-refresh, collectibles-search, releases-calendar, notify-users, discord-announce, client-errors, push-subscribe, steam-reviews/updates, book-editions, health"]
        Cron["pg_cron -> pg_net (TTL refresh + notify-users daily)"]
    end

    subgraph ExternalAPIs["External Metadata Providers"]
        Steam["Steam API / Store / PICS / SteamGridDB"]
        TMDB["TMDB API v3"]
        OpenLib["Open Library REST"]
        AniList["AniList GraphQL"]
        Jikan["Jikan/MAL (manga fallback)"]
        IGDB["IGDB/Twitch (time_to_beat)"]
        Discogs["Discogs API (OAuth)"]
        VT["Vendor Tools (Funko/Pokémon/LEGO/Comics)"]
        Scryfall["Scryfall /sets"]
        PokeTCG["pokemontcg.io /v2"]
    end

    UI --> |PostgREST + RPC| DB
    UI --> |functions.invoke| EF
    UI --> |JWT| Auth
    EF --> ExternalAPIs
    EF --> |service role| DB
    Cron --> EF
    DB -.-> |row level security| UI
```

Two Supabase projects: **prod** (`main` branch) and **standby** (`beta` branch, full mirror incl. auth users) — selector `?env=standby` works on localhost only.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Semantic HTML5, CSS3 custom properties (`--*` tokens only), vanilla JS ES6+ split into `css/` + `js/` modules, Service Worker |
| **Backend** | Supabase (Postgres + Auth + PostgREST + Edge Functions Deno/TS), pg_cron + pg_net |
| **Database** | Postgres 15, RLS on all user tables, `security definer` RPCs, soft deletes, versioned SQL migrations (`database/NN_*.sql`) |
| **External APIs** | Steam, TMDB, Open Library, AniList, Jikan/MAL, IGDB (Twitch), TVmaze, Discogs, Vendor Tools, Rebrickable, BoardGameGeek, Scryfall, pokemontcg.io, Deezer (covers) |
| **CI/CD** | GitHub Pages (native `main` deploy), Supabase GitHub integration (Edge Functions auto-deploy on `main`) |
| **Community** | Discord server (invite in app menu) |

---

## Repository Structure

```text
NexusLib/
├── .github/workflows/         # backup-excel.yml (legacy weekly export)
├── AppScript/                 # LEGACY v1 backend (frozen — WebAPP.legacy.gs, road.md)
├── assets/                    # Static assets
├── database/                  # SQL migrations (00-26) + apply_schema.py + backup/restore/sync tools
│   ├── NN_*.sql               # Versioned, idempotent migrations
│   ├── FUNCTIONS.md           # Canonical version of redefined SQL functions
│   ├── apply_schema.py        # Applies migrations to a Supabase project
│   ├── backup_local.py        # Encrypted DB dumps -> ../_local/backups/
│   ├── RESTORE.md             # Restore procedure
│   └── SQL_STANDARDS.md       # SQL conventions
├── docs/standards/            # Per-flow standards (POR-FLUJO.md)
├── icons/                     # PWA icons (192/512/maskable)
├── supabase/                  # Edge Functions source + email templates
│   └── functions/             # catalog-*, item-refresh, notify-users, discord-announce, ...
├── index.html                 # App markup (~850 lines) — head, icon sprite, modales
├── css/app.css                # All styles (~2.3k lines, --* tokens)
├── js/core.js                 # Env/auth/Supabase core (~1.9k lines)
├── js/i18n.js                 # STR dictionary ES/EN (~460 lines)
├── js/app.js                  # App logic: categories, grid, filters, modals, social (~4k lines)
├── js/stats.js                # Statistics view + cards
├── js/calendar.js             # Release calendar (own items + TCG sets)
├── js/backup.js               # Library JSON export/import
├── js/boot.js                 # Error beacon, bulk import parser, SW registration (~370 lines)
├── js/umami.js                # Umami analytics
├── manifest.json              # PWA manifest
├── service-worker.js          # Network-first same-origin, CDN never cached
├── privacy.html               # Privacy policy page
├── 404.html                   # Themed error page
├── AGENTS.md                  # Project rules (mandatory norms)
├── HANDOFF.md                 # Granular project state + deploy checklist
├── HANDOFF_LOG.md             # Session log (append-only)
├── CHANGELOG.md               # Release notes
├── TESTING.md                 # Absolute E2E checklist
├── AUDIT.md                   # Static-analysis bug registry
├── DESIGN.md                  # Design system conventions
├── MAPA.md                    # Frontend code map (html/css/js)
├── MOVIL.md                   # Native apps plan (Capacitor — roadmap, no rush)
├── EPIC_playtime.md           # Playtime epic spec (COMPLETE)
├── EPIC_precios.md            # Price history epic spec (COMPLETE)
├── WIKI.md                    # Legacy technical wiki (v1 Apps Script era — historical)
├── README.md                  # This file
└── search.py                  # Quick pattern searcher (html+css+js)
```

Local secrets live in `master_nexuslib/_local/` (never committed — see `SOLO_LOCAL.txt`).

---

## Install as an app (PWA)

NexusLib is a Progressive Web App — installable on Android, iOS and desktop
with no app store. In the app: **menu (☰) → "Instalar app"** shows the
steps for your platform automatically. Quick reference:

- **Android (Chrome):** Chrome menu ⋮ → "Install app" / "Add to Home screen" → Install.
- **iPhone / iPad (Safari):** Share button → "Add to Home Screen" → Add.
- **Desktop (Chrome / Edge):** install icon in the address bar, or menu ⋮ → "Install NexusLib".
- **Firefox / others:** use Chrome, Edge or Safari — they support PWA install.

Once installed it runs full-screen with its own icon and works offline
(service worker caches the app shell; data syncs when back online).

Native Android/iOS store apps are planned — see [MOVIL.md](MOVIL.md).

---

## Deployment & Setup

### Environments

| Env | Branch | Supabase project | URL |
| :--- | :--- | :--- | :--- |
| **prod** | `main` | `vkmgnwnlceycauleluwl` | https://angellrnzo.github.io/nexuslib/ |
| **standby** | `beta` | `uxixiwrvobkulkjkicjm` | localhost `?env=standby` only |

### Deploy flow

1. Work happens on `beta` (push freely). `main` = production — NexusLib rule: merge to `main` once validated on standby (user authorization 2026-12).
2. Migrations: `python database/apply_schema.py` against the target project (see `database/RESTORE.md`); must be applied to **both** prod and standby.
3. Edge Functions: `npx supabase functions deploy <fn> --project-ref <ref>` (auto-deploys on `main` merge via GitHub integration).
4. Frontend: GitHub Pages deploys `main` automatically; `CACHE_VERSION`/SW bumps invalidate client caches.
5. **User mirror rule:** account changes in prod must be replicated in standby (same `id` in `auth.users`).

### Local development

```text
python -m http.server 8960   # serve repo root, open http://localhost:8960/?env=standby
```

---

## Automation & Backups

1. **DB backups:** `database/backup_local.py` → encrypted Fernet dumps in `master_nexuslib/_local/backups/` (key: `backup_key.key` — back it up separately).
2. **In-app library backup:** users export/import their full library as versioned JSON (Profile → Copia de seguridad).
3. **TTL refresh:** `catalog-ttl-refresh` Edge Function on pg_cron keeps provider metadata fresh (daily, vault secret).
4. **Legacy:** `backup-excel.yml` weekly workflow is frozen with the v1 Apps Script stack.

---

## Documentation

| Doc | Content |
| :--- | :--- |
| [HANDOFF.md](HANDOFF.md) | Granular state, pending deploy checklist, conventions |
| [HANDOFF_LOG.md](HANDOFF_LOG.md) | Session log (append-only) |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |
| [TESTING.md](TESTING.md) | E2E verification checklist (feature-wide) |
| [AUDIT.md](AUDIT.md) | Static-analysis bug registry + lessons |
| [DESIGN.md](DESIGN.md) | Component reference — design source of truth is [docs/DISENO.md](docs/DISENO.md) |
| [docs/](docs/README.md) | Design system + pre-deploy checklist ([wiki mirror](https://github.com/angellrnzo/nexuslib/wiki)) |
| [MAPA.md](MAPA.md) | Frontend code map (html/css/js) |
| [MOVIL.md](MOVIL.md) | Native apps plan (Capacitor — roadmap, no rush) |
| [AGENTS.md](AGENTS.md) | Project rules — mandatory norms |
| [EPIC_playtime.md](EPIC_playtime.md) | Playtime epic spec (COMPLETE — phase 1+2 in prod) |
| [EPIC_precios.md](EPIC_precios.md) | Price history epic spec (COMPLETE — phase 1+2 in prod) |
| [database/FUNCTIONS.md](database/FUNCTIONS.md) | Canonical version of redefined SQL functions |
| [database/RESTORE.md](database/RESTORE.md) | DB restore procedure |
| [database/SQL_STANDARDS.md](database/SQL_STANDARDS.md) | SQL conventions |
| [docs/standards/](docs/standards/) | Per-flow standards |
| [WIKI.md](WIKI.md) | Legacy v1 technical wiki (Apps Script era — historical) |

Workspace-level rules: `../NORMS.md` (root) — mandatory for all code.

---

## Author

Developed with dedication by **Angel Lorenzo**.

<p align="left">
  <a href="https://www.linkedin.com/in/angellrnzo/" target="_blank">
    <img src="https://img.shields.io/badge/LinkedIn-Angel%20Lorenzo-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="Angel Lorenzo LinkedIn" />
  </a>
  <a href="https://github.com/angellrnzo" target="_blank">
    <img src="https://img.shields.io/badge/GitHub-angellrnzo-181717?style=for-the-badge&logo=github&logoColor=white" alt="Angel Lorenzo GitHub" />
  </a>
</p>

---

## License

This project is licensed under the **MIT License**. See the `LICENSE` file for more information.
