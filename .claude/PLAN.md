# wordsLearning: plan

Offline-first React Native app for learning English and German words (plus languages the user adds) with Russian translations. An optional account (email + password) syncs the data between devices through our backend (`backend/`); without it the app works as before.

## Concepts

```
Language (en, de, custom)
 ├─ WordSet           (belongs to the language; exists on its own)
 │   ├─ Word
 │   └─ Rule          title + Markdown text; only read, never studied
 └─ Folder            (manual drag-and-drop order; contains any number of sets)
     ┄ sets           (many-to-many; removing a folder keeps its sets)
         └─ Word      term · translation · examples[{text, translation}] · description (Markdown) · learned
```

- The **active language** is a global setting. The Folders and Sets tabs only show data for it.
- **Study modes** work on a list of words (a whole set, its not-learned words, or a selection). New modes are added to a registry without touching the data model.
- **Dictionaries** are read-only reference data (downloaded per language) used to suggest word forms and translations. They are kept apart from the user's data.

## Navigation

```
RootStack
├─ Tabs (bottom)
│  ├─ FoldersTab → FoldersStack
│  │   ├─ Folders      header: "Folders · English" + [+] → new folder sheet; drag to reorder
│  │   └─ Folder       header: [<] name, [add sets] → set picker sheet, [⋯] → Edit / Remove menu sheet
│  ├─ SetsTab          all sets of the active language, [+] → new set sheet, [⋯] → Import by code; long-press set → Pin / Rename / Share / Delete
│  ├─ LanguagesTab     en / de + custom ✓ active, dictionary Download / Remove; [+] new language; long-press custom → Rename / Delete
│  └─ SettingsTab      Account (Sign in → sync status + Sign out) · Theme (System/Light/Dark) · Export · Import · dictionary attribution
├─ Set                 Words / Rules tabs (only when the set has rules); Learn / Flashcards / Study words / Fill the gaps tiles, "To learn" / "Learned" word lists; [+] word or rule sheet, [⋯] Edit set / Select words / Study set / Study not learned / Reset progress
├─ Study               one session in one study mode (opens on top of the tabs)
├─ Flashcards          full-screen modal: [×] counter [shuffle]; swipe cards of the words to learn
├─ StudyWords          [×] "Round N of 4"; choose / choose / fill the gaps / write game over 10 words, then results
└─ FillGaps            [×] fill the gaps over all words to learn (or a selection), then the words to revise
```

`Set` and the learning screens sit in the root stack, so both Folders and Sets can open them and they cover the tab bar.

## Folder structure

The repo has three projects: `mobile/` (this app), `backend/` (sync server) and `web/` (website). Paths below are inside `mobile/`.

```
src/
  app/App.tsx                 providers: gesture root, safe area, theme, navigation, bottom sheets
  navigation/                 RootNavigator, TabNavigator, FoldersStack, typed params
  screens/<tab>/              one folder per tab; screens stay thin
  components/                 shared UI (ListRow, EmptyState, HeaderIconButton, …)
  theme/                      colors and ThemeProvider (light/dark/system → nav theme)
  store/                      zustand: settings (theme, active language)
  domain/types.ts             Language, Folder, WordSet, Word, BackupFile
  config/languages.ts         bundled languages, dictionary download URLs and format version
  db/                         op-sqlite connection, migrations, repositories
  features/dictionary/        search keys, lookup queries, download/install store
  features/study/             study modes registry and session reducer (pure + unit tests)
  features/backup/            backup format, import planner (pure + unit tests), save/share/pick
  features/markdown/          small Markdown parser (pure + unit tests); components/Markdown.tsx renders it
scripts/dictionary/           Wiktionary → SQLite dictionary build (dict:fetch, dict:build)
```

## Tech choices

| Concern | Choice | Why |
|---|---|---|
| Navigation | React Navigation 7 (bottom-tabs + native-stack) | standard, typed |
| Bottom sheet | @gorhom/bottom-sheet 5 (+ reanimated 4, gesture-handler 2) | the "bottomSheet modal" you asked for |
| UI state | zustand | small, no boilerplate |
| Persistence | **op-sqlite** for user data and dictionaries | dictionaries have hundreds of thousands of rows, so they need indexed lookup; one engine for everything |
| Settings persistence | zustand `persist` → SQLite `settings` table (or MMKV) | |
| Icons | lucide-react-native (+ react-native-svg) | autolinked, no font setup |
| Downloads, files | @dr.pogodin/react-native-fs | dictionary downloads with progress; backup will reuse it |
| Backup files | @react-native-documents/picker + react-native-share | pick, "save as" and share sheet |

## Database (SQLite)

```sql
folders  (id TEXT PK, language_code, name, position, created_at, updated_at)
sets     (id TEXT PK, language_code, name, created_at, updated_at)
folder_sets (folder_id → folders CASCADE, set_id → sets CASCADE, added_at, PK(folder_id, set_id))
words    (id TEXT PK, set_id → sets ON DELETE CASCADE, language_code,
          term, term_norm, translation, examples_json ([{text, translation}]),
          description (Markdown, '' = none),
          learned_at (NULL = to learn), favorite_at (NULL = not starred, v10),
          sort_at (list order), created_at, updated_at)
          INDEX (language_code, term_norm)          -- used by import merge
rules    (id TEXT PK, set_id → sets ON DELETE CASCADE, language_code, title ('' for rules made before v8), text (Markdown), created_at, updated_at)
settings (key PK, value)
languages (code TEXT PK 'x-<id>', name, created_at)   -- custom languages only; bundled ones are in config
```

`term_norm` = trim, collapse whitespace, Unicode NFC. **Case-sensitive**: "das Essen", "essen", "isst" and "hat gegessen" are all different words.

Words are **not unique**: the same term can be in several sets of one language.

## Backup ✅

- **File**: JSON `BackupFile` (`domain/types.ts`, `version: 1`).
  - `kind: 'full'` (Settings → Export) holds every language: sets with words (term, translation, example pairs, learned, dates), and folders in manual order with the names of their sets.
  - `kind: 'sets'` is a shared set: sets only, no folders.
- **Export** (Settings → Export) offers two choices:
  - **Save to device**: the system "save as" dialog.
  - **Share**: the share sheet (Drive, Telegram, e-mail, …).
- **Share set** (the set's ⋯ menu → Share set → **Share as file**) sends a `kind: 'sets'` file. The other person imports it with Settings → Import. **Share code** is the other way (see Share by code).
- **Import** (merge, never deletes). Before writing anything, the app shows a preview ("X added, Y updated, …") and asks for confirmation:
  1. Sets and folders are matched by name per language, or created. Sets listed for a folder are added to it.
  2. A word matching by exact `(language_code, term_norm)` fully replaces translation, examples and description on **every** matching word. Each one keeps its set and its learned state.
  3. Other words are added to their set from the file, with their learned state.
  3a. Rules are added to their set unless that set already has a rule with exactly the same text. Files from older versions have no descriptions or rules; both are optional in the format (still `version: 1`).
  4. Custom languages are exported with their `name`. On import they match by code, then by name among custom languages, or are created. Unknown languages without a name are skipped and reported.
  5. Everything runs in one transaction.
- **Code**:
  - `features/backup/format.ts`: validation of untrusted files.
  - `merge.ts`: the pure planner.
  - `backupFiles.ts`: save, share and pick.
  - `db/repositories/backup.ts`: export, snapshot and apply.

## Account sync ✅

- **Backend** (`backend/`): NestJS 12 + TypeORM 1 + PostgreSQL. Its README covers the API, protocol and schema. It is used only for accounts and sync; the app never reads from it.
- **Account**: a unique email and a password (min. 6), no confirmation. Settings → Account → **Sign in**. If the email has no account, the app asks "Create an account …?" and registers it with the typed password. Signed in, the row shows the email and the sync state (tap to sync now), and **Sign out** replaces Sign in. The token never expires; sign out revokes it and keeps every word on the phone.
- **Source of truth**: the phone. Its rows overwrite the server's. A pulled row is skipped when the phone changed it since its push, and a deletion from another device doesn't remove a set, folder or language that still holds local changes not pushed yet.
- **When**:
  - On sign in: a full sync that merges both sides by id. Nothing is deleted. Rows only on the phone go up, rows only on the server come down.
  - After every change (debounced 1.5 s), on app foreground, when the network comes back, and as retries (5 s doubling to 5 min).
  - Offline, changes wait in the queue. Changes made while signed out are queued too, and go up at the next sign in.
- **Synced**: custom languages, sets, folders (order, pins), folder membership, words (learned state and order included), rules. Not synced: theme, active language, dictionaries.
- **Website**: works directly on the server's copy through the library routes (same tables, `deleted = false`); its changes get the next sync version, so phones pull them.
- **Live updates**: open clients (phones in the foreground, visible website tabs) keep a server-sent events stream (`GET /events`) and hear about every change another client commits: phones sync right away, the website refetches. A client's own changes aren't echoed back (`X-Client-Id`).

## Share by code ✅

- **Share**: the set's ⋯ menu (or long-press in the Sets tab) → Share set → **Share code**. Needs an account. The app uploads the set as a `kind: 'sets'` backup file and shows the code (`ABCD-EFGH`) with **Send code** (share sheet with a text message).
  - The server keeps a **snapshot**: later edits to the set aren't included. Share again for a fresh code.
  - Codes are 8 characters without look-alikes (no 0/O, 1/I/L), typed ignoring case, spaces and dashes.
  - A code works **once** and for **7 days**. Up to 100 unused codes per account.
- **Import**: Sets tab → ⋯ → **Import by code**. No account needed. The app reads the set behind the code (the code stays valid), shows the usual import preview, and only **Import** uses the code up (the server deletes it in the same statement that returns it). Then the normal backup merge runs. If the set's language isn't the active one, the result says where to find it.
- **Server**: `shared_sets` table (code, owner, payload jsonb, expires_at). Expired rows stop working at once; a cleanup deletes them on server start and every 7 days.
- **Later, website links**: `https://<site>/s/<CODE>` opens the app (Android App Links / iOS Universal Links) with the code filled in, or shows the set on the site. The API already allows reading and redeeming without an account.

## Dictionaries

Built from **Wiktionary** via kaikki.org / wiktextract (CC BY-SA 4.0). The original wikidict files were Wikipedia title pairs (no verbs, `Apfel → Апфель`) and were dropped.

- **Sources** (`npm run dict:fetch` in `mobile/`, into gitignored `mobile/dictionaries/source/`):
  - Russian Wiktionary raw dump (295 MB gz). It provides Russian glosses, forms and translated examples for German and English.
  - English Wiktionary German extract (1 GB). It's used only for the verb auxiliary (haben/sein) and adjective comparison, which Russian Wiktionary lacks.
- **Build** (`npm run dict:build`, about 20 s) writes `mobile/dictionaries/build/<lang>-ru.db`. Sizes: de about 18 MB (85k entries), en about 14 MB (64k entries).
- **Display forms**:
  - German nouns: `der Apfel, die Äpfel`.
  - German verbs: `essen, isst, aß, hat gegessen` (or `ist` / `hat/ist`).
  - German adjectives: `gut, besser, am besten`.
  - English irregular verbs: `go, went, gone`.
- **Lookup**: prefix search over the lemma and every form, with umlauts folded. Typing `isst` finds essen, and `apfel` finds Äpfel.
- **Distribution**: the backend serves them (`GET /dictionaries/<lang>/file`, files uploaded into its `dictionaries/` folder; see backend/README.md). The Languages tab downloads them with progress and checks `meta.format`. The website looks words up through the backend instead of downloading.
- **In the word sheet**:
  - The word field suggests entries, and picking one fills in the full forms.
  - The translation field then suggests that entry's Russian glosses. You can still type freely.
  - The word field warns (never blocks) when the language already has the same word (main form, ignoring case and `der/die/das/to`) or, with the dictionary, another form of the same entry (`isst` ↔ `essen`, `went` ↔ `go`). Logic: `features/similarWords/similarWords.ts`.
- **No CEFR levels** (A1…C2): neither Wiktionary dump has them (checked 2026-11). Showing levels needs a separate word list as a source; the open ones are limited (Goethe and Oxford lists are copyrighted).

## Study modes

Registry in `src/features/study/modes.ts`; session logic in `session.ts` (pure reducer, memory only):

1. **Translation → word**: tap to reveal or hide the word.
2. **Word → translation**: tap to reveal or hide the translation.
3. **Writing the word**:
   - **Hint** adds the next letter of the answer.
   - **Check** compares the whole string, case-insensitive.
   - Correct turns green and shows **Hide** (this session) and **Learned** (sets the Learned flag in the database and hides the card).
   - Correct after a Hint, or after holding Hint to peek, turns dark yellow and shows only **Try again**. It doesn't count for Hide learned.
   - Wrong turns red, shows the right answer below the input right away, and offers **Mark as correct** and **Try again**.
4. **Writing the translation**: the same, for the translation.

Every mode has **Shuffle** and **Hide learned**. Hide learned hides revealed or correct words for the rest of the session and doesn't change the Learned flag in the set.

## Set tiles and flashcards

- **Learn** tile: a menu of the study modes over the words to learn (all words once every word is learned).
- **Flashcards** tile (`FlashcardsScreen`, reducer in `features/study/flashcards.ts`):
  - Cards are the set's words that are **not learned**, snapshot at open. If all are learned, the tile offers "Reset and start".
  - Header: close, counter `3 / 12`, shuffle (shuffles the cards not answered yet).
  - The card shows the translation; tap flips it to the word. "Word first" / "Translation first" swaps the sides.
  - Swipe right = learned, swipe left = to learn. **Both write the Learned flag to the database** (only when it changes).
  - Undo goes back one card and restores its Learned flag.
  - At the end: "Repeat N to learn" starts a round over the cards still to learn.
## Study words

`features/study/studyWords.ts` (pure reducer, unit tested) + `screens/study/StudyWordsScreen.tsx`.

- **Words**: up to 10 random words. From the tile: the set's words to learn. From the Learn menu (or a selection → Study): picked from those words.
- **Rounds**: 1. see the word, choose the translation of 4; 2. see the translation, choose the word of 4; 3. **fill the gaps** (see below); 4. see the translation, type the word (Hint adds a letter, Check).
  - Wrong options come from other words of the set, then (if there are too few) from other sets of the same language, all different from the answer.
  - After an answer: the right option is green, a wrong pick red; typed answers are green, dark yellow (with a hint) or red with the right answer. A wrong typed answer offers **Mark as correct** for typos: it then counts as right, unless a Hint was used (still a mistake, still repeated, not learned). Then Next.
  - Each round ends with one repeat pass over the words answered wrong (or with a hint) in it. Mistakes in the repeat pass don't repeat again. The gaps round has two repeat passes instead (see below).
- **Fill the gaps** (`features/study/gaps.ts`, pure; UI `screens/study/GapsAnswer.tsx`, web `pages/study/GapsAnswer.tsx`):
  - See the translation and the word with 80% of its letters hidden (rounded, at least one). Only letters and digits are hidden; spaces, commas, semicolons, hyphens, apostrophes etc. stay visible. Mistakes of the pass come back with 60% hidden, the mistakes of that pass with 30%, then the round ends (`GAP_RATIOS`). Gaps are picked anew every pass.
  - Every gap is a one-letter input shown as `_`. A typed letter jumps to the next gap; focusing a filled gap selects its letter, so the next key replaces it; Backspace on an empty gap goes back. Filling the last gap when all are filled checks the word (also Check / Done). Case doesn't matter.
  - Right: the word in a green frame, then Next. Wrong: the right word with the wrong gap letters in red, then **I was correct** (a typo: counts as right) and Next.
  - The screen scrolls to the top for every question, so the word stays above the keyboard.
  - The same game is its own mode: the **Fill the gaps** tile (and the Learn menu, for a selection) runs only the gaps round (`FILL_GAPS_ROUNDS`) over every word to learn, shuffled. It writes nothing to the database; the end lists the words with mistakes to revise, with "Practice mistakes" to go again over them.
- **End**: words without any mistake or hint in the whole game are marked learned in the database. No mistakes at all: "Well done!" screen; otherwise Learned / To learn lists. Close returns to the set; Continue learning starts a new game with 10 words to learn, this game's mistakes first.

- **Reset progress** (set ⋯ menu): marks every word of the set as not learned, after a confirmation.

## Steps

1. ✅ **Scaffold**: dependencies, providers, bottom tabs, Folders stack, theme switching, language switching, placeholder screens.
2. ✅ **DB layer + Folders/Sets CRUD**: op-sqlite, migrations, repositories, create and rename bottom sheet, long-press Rename / Delete, Sets tab grouped by folder, persisted settings.
3. ✅ **Words**: shared bottom-sheet form (fields, required, suggestions, example pairs), Set screen with "To learn" / "Learned" parts, swipe to Edit / Delete, tap to expand examples, and selection mode. Remaining: search.
4. ✅ **Backup**: export (save / share), import with preview and merge, share a set, unit and round-trip tests.
5. ✅ **Dictionaries**: Wiktionary build script, download flow, and forms and translation suggestions. Files are uploaded to the server's `dictionaries/` folder; the app downloads via `/dictionaries/<lang>/file` because the host blocks `.db` URLs.
6. ✅ **Study modes**: registry plus the first 4 modes. Later: more modes, and spaced repetition.
7. Polish: app icon, iOS build check on the Mac.
8. ✅ **Set tiles + flashcards**: Learn / Flashcards tiles on the Set screen, flashcards game, Reset progress.
9. ✅ **Custom languages**: add / rename / delete languages without a dictionary; backups carry them.
10. ✅ **Study words**: three-round game with learned marking and Continue learning.
11. ✅ **Descriptions and rules**: Markdown description per word ("+ Add description" in the word sheet, "Description" link on the row opens a read-only sheet); rules in sets (Word | Rule switch in the new-entry sheet, Words / Rules tabs on the Set screen); both in backups.
12. ✅ **Account sync**: NestJS backend (register / login / logout, `/sync`), triggers + sync queue in the app (migration v9), Settings → Account.
13. ✅ **Share by code**: `/shares` on the backend (7-day, one-time codes, weekly cleanup), Share code in the set menus, Import by code in the Sets tab. Later: website links that open the app.
14. ✅ **Pronunciation**: speaker button under Learned on word rows and on the word side of flashcards; system text-to-speech (offline), English and German only (custom languages have no voice locale). Without an installed voice it asks to install one.
15. ✅ **Duplicate warning**: the word sheet warns about the same or a related word (another form of the same dictionary entry) already added in the language, naming its set.
16. ✅ **Website** (`web/`): React + Redux Toolkit (RTK Query) + Tailwind, desktop (sidebar) and phone (bottom tabs) layouts. A client of the backend's library routes (account required, nothing stored locally but the session), with dictionary suggestions from the server, the app's backup files and `/s/<CODE>` share links. Deployed as a cPanel Node.js app (`web/README.md`).
17. ✅ **Starred words and manual order** (app UI; the backend routes support them too): a star next to the speaker on word rows keeps the word at the top of its part ("To learn" / "Learned"); long press drags a word to reorder it within its group. Stars sync (backend migration) and are kept in backups.
19. ✅ **Rule images**: attach up to 20 images to a rule (app: camera or gallery; website: file picker, drag & drop, paste). Every image is converted to JPEG (quality 0.8) and scaled down to fit Full HD in its orientation (1920 × 1080 or 1080 × 1920), keeping the aspect ratio; the server accepts only JPEG. The rule sheet shows thumbnails; tapping opens a zoomable viewer (app: pinch, pan, double tap, swipe between images and down to close; website: wheel / ctrl+wheel, drag, +/−/fit buttons, keys). Images sync, and backups and share codes carry them.
20. ✅ **Fill the gaps**: a third Study words round (the word with 80% / 60% / 30% of its letters hidden over the passes) and a separate Fill the gaps mode over the set's words to learn (app; the website has the round). Later: the separate mode on the website.
18. ✅ **Backend library + dictionaries**: REST routes for everything the website does (languages, folders, sets, words, rules, learned, ordering, backup import/export, share codes), writing the synced tables so phones pull the changes; dictionaries served from the backend instead of a GitHub Release, with lookup routes for the website.
21. ✅ **Starred-word reminders** (app, local notifications; no Firebase or server): one set at a time sends its starred words, one per notification (word + translation) every 15 or 30 minutes within active hours (default 09:00–22:00). Turned on in the set's ⋯ menu, active hours and off in Settings → Reminders. Tapping a reminder opens the set scrolled to the word and highlights it. Device settings, not synced. Later: iOS check, a setting for the sound.

## Decisions

- Sync is optional and offline-first: the phone's database is the source of truth, and the server is a copy for other devices (and a future website). A sign-in merges by id and never deletes. Signing into another account pushes this phone's words into that account too.
- Words are not unique per language. Import fully updates every word with the same exact term.
- Updated words stay in their current set.
- Term matching is case-sensitive and exact.
- Platforms: Android and iOS. You'll sign and install the iOS build yourself as an .ipa.
- Dictionaries come from Wiktionary, are kept out of git, and are served by our backend: the app downloads them, the website queries them.
- The website has no offline mode: it reads and writes through the backend and needs an account. The phone stays offline-first.
- Writing modes check the whole string (case-insensitive), and "Mark as correct" covers typos or a missing article.
- "Hide learned" in study is session-only. The **Learned** button on a correct written answer is the one study action that changes the Learned flag.
- **Custom languages**: the user can add a language by name (Languages tab → +). It has no dictionary, so words are always typed by hand. Its code is `x-<id>`. Deleting it (long-press → Delete, after a confirmation with counts) deletes its folders, sets and words; bundled languages can't be deleted. Names are unique, ignoring case.
- Chinese (`zh`) is no longer bundled; add it as a custom language. Migration v6 turns existing Chinese data into a custom language "Chinese" (code `zh`).
- Flashcards are the exception: their swipes change the Learned flag in the database. They show only the words to learn.
- Sets are independent of folders. A folder contains sets (a set can be in several folders), and removing a folder keeps its sets. Sets created from inside a folder are added to it.
- Folders are sorted manually with drag and drop. New folders go to the end.
- Up to 5 folders and 5 sets per language can be pinned to the top of their lists. Use the "⋯" menu on a folder or set screen, or long-press a set.
- **Descriptions and rules** use Markdown, rendered by our own small parser (`features/markdown/markdown.ts`): headings, bold / italic / strike, inline and fenced code, lists (nested), quotes, horizontal rules, pipe tables, links (http/mailto only). A single line break stays a line break. No Markdown library: none was installed, and a pure parser is easy to test and has no React / RN version risk.
- A word's description is **not** shown with the examples: the row has a "Description" link that opens it in a read-only bottom sheet. It isn't used in study modes.
- **Rules** belong to a set and have a required title and Markdown text. The Rules tab lists only titles with a "More…" link; tapping the card or More… opens the whole rule in the read-only sheet, which has a Close button pinned at the bottom (word descriptions use the same sheet). Rules from before titles existed show their first line instead (`ruleTitle()`). They are never studied or offered as options (separate `rules` table, so word queries can't pick them up). They are listed oldest first and edited / deleted with swipe-left like words (delete asks for confirmation). The Words / Rules tabs show only while the set has rules; a set with only rules opens on Rules. A new entry opens as a rule when + is tapped on the Rules tab.
- **Rule images** are attachments shown below the rule's text, not inline Markdown. The rule lists them (`images: [{id, width, height}]`, a synced field); the bytes are stored apart: files on the phone, `rule_images` (bytea) on the server, base64 inside backup files and share codes. An id always names the same bytes. After each sync the app asks `POST /images/missing`, uploads what the server lacks and downloads what it lacks itself; an image on screen downloads on its own when missing. Unlisted images are deleted after a grace period (phone: 1 day, on start; server: 7 days, daily). Importing gives images new ids.
- App icon: fanned flashcards with a teal "learned" check on an indigo → violet gradient. The splash screen shows the same mark on #6A5DF0.
