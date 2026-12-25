# Repository Guidelines

## Project Structure & Module Organization

This repository publishes 言洲 Wordscape, a React + Vite study app in `app/` covering New Concept English Books 1–4, Standard Japanese Books 5–10, Word Atlas vocabulary, and the spoken drama. Source course data remains in top-level directories and is compiled into JSON for the app.

- `book1/`, `book2/`, root, and `book4/` hold frozen New Concept English sources, lessons, exercises, and workshop packs: `source/lessons.json`, `lessons/Lxx.js` (`window.NCE_LESSONS`), `lessons/catalog.js`, `exercises/Lxx.js`, `workshops/Lxx.js` (`window.NCE_WORKSHOPS`), `book-config.js`, and audio/video indexes.
- `japanese/` holds the six Standard Japanese books (`beginner-1` … `advanced-2`) in the same layout (`window.JP_LESSONS`), plus `kana/`, `kanji/`, `vocab/`, `expressions/`, `sentence-audio/`, and authoring notes in `AUTHORING.md`.
- `vocab/` holds the Word Atlas vocabulary source (`source/`), generated JS data (`data/`), and media (`media/`).
- `spoken/` holds the spoken drama's frozen script (`source/spoken.json`) and audio; `app/public/data/spoken.json` is what the app reads.
- `app/` is the React + TypeScript frontend (`app/src`), generated JSON (`app/public/data`), and the workshop engine (`app/public/workshop/`). The old static-site entry points and shared browser scripts have been removed; do not restore them.
- `grammar/schema.json` defines lesson data fields; `workshop/schema.json` defines workshop packs.
- `scripts/` builds and validates data and deploys assets: `build-app-*.mjs` compile app JSON, `validate*.mjs` check content, `sync-r2.sh` uploads private data/media to R2, `serve.mjs` runs LAN/sync server, and `public-site.mjs` separates public from private files.
- `verification/` stores validation reports, browser evidence, and screenshots.

## Build, Test, and Development Commands

Run commands from the repository root unless noted.

- `cd app && npm install && npm run dev`: start the Vite dev server at http://127.0.0.1:5189; it serves repository data under `/__site`.
- `cd app && npm run build && node scripts/serve.mjs`: build the production app and serve it (with LAN access and sync) at http://localhost:8765/.
- `node scripts/check-all.mjs`: run syntax checks, data validators, and the app TypeScript build.
- `node scripts/check-all.mjs --rebuild`: rebuild generated data, then run the full check.
- `node scripts/build-app-data.mjs`: rebuild public catalog (`app/public/data/books.json`) and private lesson/workshop packs (`app/public/data/lessons/b<book>.json`, `w<book>.json`).
- `node scripts/build-app-course.mjs`: rebuild private course/search data and public Japanese tool data under `app/public/data/`.
- `node scripts/build-app-readings.mjs`: rebuild Word Atlas reading-room JSON and private reading links.
- `node scripts/build-app-jvocab.mjs`: rebuild Japanese vocabulary JSON and private examples/readings.
- `R2_TARGET="r2:<bucket>" scripts/sync-r2.sh [--videos]`: upload private data, audio, and optional videos to R2 under the `site/` prefix.

After editing course data, run the relevant `scripts/build-app-*.mjs` builder and upload changed private files with `scripts/sync-r2.sh`. The app fetches JSON from `app/public/data/` or the configured content source; do not reintroduce relative-script loading or local-file assumptions.

## Coding Style & Naming Conventions

Match existing formatting: two-space indentation in TypeScript, JavaScript, HTML, and JSON; semicolons in TypeScript/JavaScript; compact CSS rules. App code uses camelCase and double-quoted strings; lesson objects use double-quoted keys and strings. No formatter or linter is configured.

Name lesson files `L01.js` and sentence IDs `L01-S001`. Register NCE lessons through `window.NCE_LESSONS["L01"]` and Japanese lessons through `window.JP_LESSONS[...]`. IDs are scoped to each book. Keep Chinese explanations specific and grammar tags consistent with existing terminology.

## Testing Guidelines

No automated test framework or coverage threshold is configured. Follow `README.md` acceptance criteria and `grammar/schema.json`.

For data edits, compare metadata, paragraph text, sentence IDs, order, and English exactly against the corresponding frozen `source/lessons.json`. Update catalog counts and tags when affected. Preserve source spelling and punctuation; explain suspected errors in notes.

Run `node scripts/check-all.mjs` (which includes `npx tsc -b` in `app/`), then browser-check affected app routes for an NCE book (for example `#/books/3`, `#/read/3/L01`, `#/workshop/3`) and a Standard Japanese book (for example `#/books/5`, `#/read/5/L01`, `#/kana`, `#/jvocab`). Cover search, grammar filters, sentence deep links, analysis toggling, and switching books. Shared-reader changes require regression checks in both languages. Record new evidence under `verification/` without presenting historical results as new runs.

## Commit & Pull Request Guidelines

Use concise, imperative subjects, such as `Fix Book 4 sentence navigation`.

PR descriptions should identify affected books, lessons, app pages, or scripts, explain the change, link relevant issues, list validation performed, and include screenshots for visible changes.
