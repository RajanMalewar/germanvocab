# Wortschatz – German vocabulary trainer

An offline web app for learning German vocabulary: no install, no build step, no internet needed.

## Open it

Double-click `index.html` (or drag it into Chrome / Edge / Firefox). That's it.

Your progress is saved in that browser's local storage, so always open it in the same browser.
Use **Add / Import → Full backup** to move progress to another browser or PC.

## On your phone (installable app)

Wortschatz is a PWA: once it's online at an `https://` address, you can install it to your home screen and it then works offline.

1. Put this folder online, for example with GitHub Pages: create a public repository, upload all the files
   (keep the `icons` folder), then go to **Settings → Pages**, pick **Deploy from a branch**, `main`, `/ (root)`.
   After a minute it's at `https://<your-username>.github.io/<repo-name>/`.
2. Open that address on your phone:
   - **Android (Chrome):** menu ⋮ → **Install app** (or **Add to Home screen**).
   - **iPhone (Safari):** Share button → **Add to Home Screen**.
3. Open it once while online; after that it works offline.

Progress on the phone is stored on the phone. To bring over your PC progress: on the PC use
**Add / Import → Full backup**, get the file to your phone (email, Drive…), then **Restore backup…** in the phone app.

**After changing any file**, raise `VERSION` in `sw.js` (e.g. `wortschatz-v2`) and upload again, so installed
copies pick up the change.

## What's inside

| File | Purpose |
|---|---|
| `index.html` | Page layout and styles |
| `app.js` | All the logic (spaced repetition, quizzes, import/export) |
| `words.js` | Starter list (650 words): basics, job search, interviews & career, workplace, business, bureaucracy, IT |
| `manifest.json`, `icons/` | App name and home-screen icons |
| `sw.js` | Offline support (caches the app's files) |
| `words-b1.js` | B1 core extension (~920 words): adds to the existing topics plus Society & Politics, Verbs with Prepositions, Redemittel. Total: 1,573 words in 30 topics (A1 369 · A2 420 · B1 669 · B2 115) |

## Features

- **Study (flashcards)**: SM-2 spaced repetition. Grade each card Again / Hard / Good / Easy (keys `1`–`4`, `Space` to flip, `S` to hear it).
  Pick the level(s) to study with the **Level** menu in the Study panel (All, A1–B2, or combinations). New words come in A1 → B2 order, with a daily limit you can set (default 15).
- **Quiz modes**: German → English and English → German (multiple choice), type the German (nouns must include
  der/die/das; lenient with ä→ae and capitalisation, but tells you), der/die/das drill, plural forms, and "My mistakes".
  Words you get wrong in a quiz come back as due in Study.
- **Filters**: choose CEFR levels and a topic at the top; they apply to study, quizzes and the word list.
- **Your own words**: add, edit and delete them in the app; import CSV/JSON; export your words or a full backup.
- Pronunciation uses the browser's built-in German voice (Windows: install the German speech pack under
  Settings → Time & language → Speech for better audio).
- Colours: **der** blue, **die** red, **das** green.

## Import format

CSV with a header row (comma, semicolon or tab separated); only `german` and `english` are required:

```csv
german;english;article;plural;level;topic
Gehaltsverhandlung;salary negotiation;die;Gehaltsverhandlungen;B2;Job Search
das Gespräch;conversation;;Gespräche;A2;Job Search
sich vorstellen;to introduce oneself;;;B1;Job Search
```

JSON: an array of objects with the same keys, e.g. `[{"german":"Lohn","english":"wage","article":"der","plural":"Löhne","level":"B1"}]`.
Duplicates are skipped. Plural `-` means the word has no plural.

## Adding to the built-in list

Edit `words.js`: one word per line as `german|english|article|plural|level`, grouped under a topic.
