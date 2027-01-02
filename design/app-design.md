# How the Berea study app works

**Readers get the version on `master`. Reviewers check proposed changes on the shared `/test/` site.** An editor can suggest a correction from a phone, but the study stays the same until someone merges the pull request and GitHub Actions publishes the new version.

## 1. Who does what?

| Part | Responsibility | What it produces |
| --- | --- | --- |
| [Study authors](../public/inhoud/) | Maintain the original HTML studies, their order, images and Bible text. | Source files under `public/`. |
| [Angular app](../src/) | Shows studies, searches, opens Bible passages and remembers reading progress. It also provides the proposal editor and the **Redactie** screen. | A reading experience in the browser, local drafts and requests to the editor site. |
| [Cloudflare Worker](../worker/) | Signs people in, checks their access, validates proposals and calls GitHub on their behalf. | Public issues, recorded approvals, preview requests and confirmed merges. |
| [GitHub](../.github/workflows/) | Keeps the history of the text and code. Issues describe proposed changes. A pull request (PR) shows the actual changes to a branch. | A reviewable set of changes and, after a merge, a new commit on `master`. |
| [Build tools](../tools/) | Check study files, collect missing Bible verses, apply approved edits and prepare the files for readers. | A catalogue, search index, offline files and a complete website. |
| [GitHub Actions](../.github/workflows/) | Runs the tools, tests the app, builds the website and deploys it to GitHub Pages and Cloudflare. | A public preview or a production release, with logs for each step. |

A **build** prepares and checks the files. A **deployment** puts them online. A **merge** makes the reviewed changes part of `master` and starts the production workflow. These are separate events. For example, a test build can pass even if the following deployment fails.

### Where does each version run?

| Address | What you see | When it changes |
| --- | --- | --- |
| GitHub Pages root | Public reader built from `master`. | Every Pages deployment supplies the root from `master`. |
| GitHub Pages `/test/` | One public preview shared by all reviewers. | The latest successful Pages deployment replaces it. A production deployment puts the production version here too. |
| Cloudflare editor site | The production reader plus sign-in, issue submission and **Redactie** for authorised users. | A successful production Pages workflow allows the Cloudflare deployment to start. |

### How a correction reaches readers

```mermaid
flowchart TD
    A["Reader saves a proposal"] -->|Submit to GitHub| B["Public GitHub issue"]
    B --> C["Reviewer checks the text in Redactie"]
    C --> D["GitHub Actions creates a branch and draft PR"]
    D --> E["Tests, build and deployment to /test/"]
    E --> F{"Reviewer checks the preview and PR"}
    F -->|Needs changes| G["Update the review branch"]
    G --> E
    F -->|Confirm Publiceer| H["Worker checks the commit and GitHub rules"]
    H -->|Blocked| I["PR stays open for review or fixes"]
    H -->|Merge succeeds| J["Push to master"]
    J --> K["Deploy production to Pages"]
    K --> L["Deploy the same app and Worker to Cloudflare"]
```

The browser runs the Angular application on all three sites. It enables the editor interface at the root of a `*.workers.dev` host. The Cloudflare Worker checks permissions for every protected request. An installed copy can still show an earlier release until the device activates its update.

**Two different workers** are involved. The browser's **service worker** serves downloaded files offline. The **Cloudflare Worker** runs on the server and talks to GitHub. A phone can read offline, but it needs a connection to submit an issue, start a build or merge a PR.

[Follow a task](#2-how-the-app-handles-each-task) · [Follow a build](#3-how-github-actions-builds-and-deploys) · [Find a file](#4-file-guide) · [Diagnose a problem](#5-troubleshooting)

## 2. How the app handles each task

### Add a study to the reading menu

An author puts the HTML study under [public/inhoud/](../public/inhoud/) and adds its name to the appropriate local `catalogus.json` in reading order. The top-level [content manifest](../public/inhoud/catalogus.json) chooses the translation and lists the themes. Most themes group studies by subject. The Bible books have a shorter path directly under their theme.

Run `npm run inhoud`. The catalogue tool follows those lists, takes each title from the first heading, estimates reading time and records the searchable text. It checks each reference against the chosen Bible file. If an image is missing or a verse cannot be found, the tool reports the problem before deployment.

| File | Who maintains it? | Who uses it? |
| --- | --- | --- |
| `public/inhoud/**/catalogus.json` and study HTML | Authors choose the order and write the text. | The catalogue tool reads them at build time. The app opens the selected study at reading time. |
| `public/catalogus.json` | Generated by the build. Edit the source lists to change it. | The app uses it for navigation, titles and the selected Bible translation. |
| `public/zoekindex.json` | Generated from the text of the studies and information pages. | Full-text search uses it to find a passage without opening every HTML file. |

### Open a study, search and read a verse

1. The browser opens `src/index.html`. Its relative base address lets the app find files in the reader, in `/test/` or on Cloudflare. Angular starts in `src/main.ts` and loads the user's reading data before selecting a page.
2. `src/inhoud.ts` reads the generated `catalogus.json` and the Bible file named in it. The catalogue tells the menu which themes, subjects and studies exist. A URL with a study link opens that study. With no link, the app tries the last saved study and falls back to the introduction.
3. When you select a study, the app requests its HTML. It cancels the previous request so a slow response cannot replace the study you just opened. `src/app.html` shows the result.
4. Filtering within a theme checks titles. Searching across the site loads `zoekindex.json` when there is a search term. `src/zoeken.ts` returns the first match in each document with the words around it.
5. A Bible link such as `#vers/Johannes_3:16` opens a passage in the reader. `src/verzen.ts` finds the verses in the local Bible data. The reader shows up to 20 at a time. The build uses the same lookup rules to discover missing verses before release.

### Save a reading position or move to another device

`src/leesplek.ts` translates a study's address into a stable storage key. This lets older links and reading positions keep working after a folder change. `src/leesgegevens.ts` stores preferences, read markers and scroll positions in IndexedDB, the browser's local database. It migrates older values from local storage and reports when it can keep changes only temporarily.

**Menu → Mijn leesgegevens → Exporteren** downloads a JSON file named `berea-student-YYYYMMDD-HHmmss.json` in local time. **Back-up delen** shares the same JSON content in a `.txt` file so phones that restrict JSON attachments can open the share menu. `shareBackup()` uses the `.json` file if the browser only accepts that format. On the other device, select the file and choose **Importeren**. `src/leesbestand.ts` checks the format and size (up to 2 MiB), converts numeric font sizes and scroll positions to strings and filters each entry. The app asks before importing a partial backup. One database transaction combines read markers and gives imported settings and positions priority. The app reloads at the saved study. Proposals and sign-in details stay outside this file.

### Suggest a correction

Suppose a reader spots a mistake in a paragraph. The correction passes through three different records.

| Record | Where it lives | What it means |
| --- | --- | --- |
| **Mijn voorstellen** | Browser storage on the device | A local copy of the proposed change, possibly waiting to be sent. |
| **ReviewIssue** | Public GitHub issue | The original and proposed text, source location and version information. Readers still see the published study. |
| **Review PR** | GitHub branch and pull request | The actual file changes that reviewers can inspect, test and merge. |

1. The reader selects the pencil and taps a paragraph or list item. `src/main.ts` passes the selection to `src/review-component.ts`. Text mode preserves existing formatting. HTML mode can replace a block with multiple blocks of the same kind. An empty replacement proposes deletion.
2. `src/review.ts` recognises Bible references, builds verse links and checks the allowed markup. The app saves the proposal locally. On Pages the reader can open a prefilled GitHub form and submit it there.
3. On the editor site, a signed-in editor can queue a proposal. `src/publication.ts` sends it to `POST /api/issues`. When connectivity returns, the app checks the session and sends only queued proposals belonging to that account.
4. `worker/index.js` checks the account, study path, original block, line number and replacement against the deployed files. It builds the issue itself. A unique request ID lets the server recognise a repeated submission. If GitHub's answer is uncertain, the server holds the request for checking to avoid a duplicate issue.

### Sign in on the editor site

When an editor chooses **Aanmelden met GitHub**, the Worker redirects the browser to GitHub. On return it checks that this browser started the sign-in and that the GitHub account is on the access list. It keeps the GitHub token on Cloudflare. The browser sends a session cookie with later requests. Signing out ends the session. The table in the [file guide](#4-file-guide) shows which requests each role uses.

### Approve the exact text and start a test version

1. An authorised reviewer opens **Redactie**. `src/redactie-component.ts` asks `src/redactie.ts` for open issues. `worker/redactie.js` retrieves them from GitHub, excludes pull requests and identifies structured proposals.
2. **Label toevoegen** checks the issue again against the version on screen. The Worker adds `ready-for-preview` and records a SHA-256 hash of the issue number, title and body. A hash is a fingerprint of that text. Removing the label or closing through Redactie clears the approval.
3. **Testversie bouwen** collects the full selection across all pages. The reviewer confirms 1–20 issues with **Testversie starten**. The Worker checks the numbers and hashes again. It sends the confirmed list to `review.yml` on `master`.
4. While the workflow is active, Redactie disables another build and checks every 15 seconds. The Worker also checks GitHub before dispatch and shares a 30-second reservation across accounts to cover the delay before GitHub lists the run.

The **request ID** answers “Did we already send this proposal?” The **approval hash** answers “Is this still the text we approved?” The **commit SHA** identifies the exact repository version that was built. Each prevents a different mistake.

### Check the test site and publish

A successful build is one of several conditions for the green **Publiceer** button. `worker/publiceren.js` checks them on the server.

- **Which PR?** It looks for an open, GitHub Actions-created PR from a numbered `feature/review-*` branch in this repository to `master`. It compares the PR's latest commit with the revision in the live `/test/catalogus.json`. A different branch may have replaced the shared preview.
- **Which build?** It checks the workflow result and the successful Pages deploy job. The deploy step must name the exact commit as `Testversie <SHA>`. A later push to the review branch has its own build and must include current `master` and any required HSV additions.
- **May it merge?** The Worker checks repository write access, conflicts, checks, requested changes and GitHub's merge state. A blocked candidate gets an explanation and a disabled button.

Open **Testversie bekijken** and the PR's **Files changed** tab. Check both the study text and any added Bible verses. **Publiceer** shows the branch, PR number and commit for confirmation. **Ja, publiceer** sends the confirmed PR number, head commit, base commit and draft state. The Worker repeats the checks. For a draft it first marks the PR ready for review, then checks again. If GitHub requires another approval or check, the PR stays open. Complete that step and use **Vernieuwen**.

The merge request specifies the tested head SHA. A new commit on the PR requires another check. A successful merge starts the production build. Check the Pages and Cloudflare jobs to see when both sites have actually updated.

## 3. How GitHub Actions builds and deploys

### Which event starts which workflow?

| Event | Workflow and jobs | Website result |
| --- | --- | --- |
| A normal push to another branch in this repository | `build.yml` → `pages.yml`. May also call `hsv.yml`. | Root from a separate checkout of `master`. The pushed branch replaces `/test/`. Cloudflare keeps its production release. |
| **Testversie starten** in Redactie | `review.yml` → `prepare` → `preview` calling `pages.yml` with the new commit ID. | Root from `master`. The new review commit replaces `/test/`. |
| A push to `master`, including a merged PR | `build.yml` → `pages.yml` → `cloudflare`. A separate HSV job may also run. | Production build at both Pages addresses. Cloudflare receives the same production app after Pages succeeds. |
| A manual run of `hsv.yml` on a branch | Checks the full set of references and proposes missing verses. | A separate PR if the verse file changes. The workflow itself does not deploy a site. |

For example, issues **#69, #70 and #71** become `feature/review-69-70-71`. The first automated preview starts on `master` but checks out the **new branch commit** for the test build. A later manual push to the branch uses the ordinary push workflow instead. Both routes can replace the same test site.

### A. From approved issues to a draft PR — [review.yml](../.github/workflows/review.yml)

1. **Start on `master`.** The Worker sends the required `expected_issues` input as sorted `number:hash` pairs. The workflow accepts a dispatch and runs its preparation job only on `master`. The concurrency group prevents two batches from preparing changes at the same time.
2. **Prepare the runner.** Check out the code, set up Node.js 24 and run `npm ci --ignore-scripts`. The preparation job has permission to read issues, write the branch and create the draft PR.
3. **Check the selection.** `tools/review.mjs` asks GitHub for the currently labelled issues and open review branches. It rejects missing, duplicate or overlapping issues and changes to the confirmed list. It retrieves each issue again, checks its label and hash and applies the same text it checked.
4. **Edit safely.** The tool reads the studies from the fetched `master` commit. It stops if the base changed, if the original block is missing or ambiguous, or if two proposals replace the same block. It checks the HTML and Bible links before saving.
5. **Complete and check the content.** With HSV selected, the tool runs `tools/hsv.mjs --changed` and includes the verse file in the same commit when it changes. It then validates the whole catalogue and runs the tests. These commands run without the GitHub CLI token.
6. **Create the review branch.** The tool commits the changes, pushes the branch and opens a draft PR to `master`. Its description links the issues with `Closes #…`. The run summary contains a PR link. The job passes the new commit ID to the next job.
7. **Build that exact commit.** The automated push uses `GITHUB_TOKEN`, so it does not start the normal push workflow. The `preview` job explicitly calls `pages.yml` with `preview_sha`. A draft can therefore exist even if the build or the deployment later fails.

### B. From a push to a website — [build.yml](../.github/workflows/build.yml)

A push to any branch starts the `pages` job. Opening a PR alone does not start this workflow. The caller grants the Pages workflow source read access and permission to deploy to Pages. It grants the HSV follow-up job only the write permissions needed to create its branch and PR.

Two jobs depend on the result of `pages`.

- **`hsv`** runs when the build reports that it added verses and the run was not cancelled. It can still offer the additions for review if a later Pages step failed.
- **`cloudflare`** runs only for a push to `master` after Pages succeeds. It does not wait for an HSV follow-up PR to be merged.

### C. Build, test and deploy Pages — [pages.yml](../.github/workflows/pages.yml)

Both entry points call this reusable workflow. Pages replaces the entire site. A shared queue lets one publication run at a time and keeps the reader and preview together.

1. **Choose the source.** Skip a deleted branch. Check out the supplied `preview_sha` when present, otherwise the triggering revision. Fetch the Git history, set up Node.js 24 with the npm cache and install the locked dependencies with `npm ci`.
2. **Check changed studies on a push.** On `master` the baseline is the previous commit from the push event. On another branch it is the common ancestor with `origin/master`. With a usable baseline, run `npm run hsv -- --changed <base>`. Otherwise run the full HSV import. A Redactie batch already handled this before committing, so a build with `preview_sha` skips the import.
3. **Test and save any additions.** A change to `public/inhoud/hsv.json` sets the workflow's `hsv` output. Run `npm test`. If the verse file changed, upload it as the `hsv` artifact for one day. An artifact is a file or directory saved for another job or a maintainer to download.
4. **Build the chosen version.** Both npm build commands validate the source, compile Angular and run `tools/catalogus.mjs` again on the final browser directory. The second pass includes Angular's generated files in the offline release. Save the build artifact for seven days.

   | Source | npm command | Browser files | Artifact |
   | --- | --- | --- | --- |
   | Production push to `master` | `npm run build` | `dist/browser/` | `dist` |
   | Feature push or explicit preview commit | `npm run build:preview` | `dist2/browser/` | `dist2` |

5. **Supply the stable root.** For a preview, check out `master` separately under `stable/`. Install dependencies, check the catalogue and try the full HSV import if validation fails. Build production there. This keeps preview code out of the reader at the root.
6. **Assemble one site.** `tools/pages.mjs` copies the production build into `site/` and the preview into `site/test/`. For a production release it uses `dist/browser/` for both. It changes the test app's installation name and rebuilds its offline file list because the manifest changed.
7. **Deploy.** Upload `site/` as the Pages artifact. The `deploy` job uses the `github-pages` environment and `actions/deploy-pages@v5`. The run summary links to production and the shared test site.
8. **Record what reviewers can publish.** For an explicit review commit or a push to `feature/review-*`, the final step gets the name `Testversie <full commit SHA>` only when the build did not need uncommitted HSV additions. Redactie looks for that successful step in `preview / deploy` or `pages / deploy`. This matters because the automated workflow itself runs on `master`.

### D. What happens when verses are missing? — [hsv.yml](../.github/workflows/hsv.yml)

HSV stands for *Herziene Statenvertaling*. Bible text is stored in the repository so the reader can open verses offline. The import tool downloads chapters as needed and adds missing verses. The catalogue checks whether the selected translation covers all linked passages.

| How the change arrived | Where the added verses go |
| --- | --- |
| Approved Redactie batch | `tools/review.mjs` adds required HSV verses to the review branch **before** its commit. The texts and verses appear in one draft PR. |
| Ordinary branch push | Pages can build with the supplemented file in the runner's working directory. `hsv.yml` downloads the saved `hsv` artifact and opens a separate PR back to the pushed branch. |
| Manual **Run workflow** for `hsv.yml` | On the selected branch, install dependencies, run the full import, validate the content and run the tests. |

If there is no difference, the HSV job finishes with a summary. Otherwise it commits only `public/inhoud/hsv.json` on `feature/hsv-<run ID>-<attempt>` and opens a PR for review. Check the verse text before merging. If a review branch needed this follow-up, merge the additions into **that branch** and wait for its next successful build. This puts the verses seen on the test site into the PR itself.

### E. Publish the editor site — [build.yml, cloudflare job](../.github/workflows/build.yml)

1. After production Pages succeeds, the job enters the `cloudflare-production` environment. It checks out the Worker code and downloads the `dist` artifact from this run. It reuses the built reader files.
2. It checks that `CLOUDFLARE_ACCOUNT_ID` is configured, that the current tip of `master` still equals the run's commit, that `dist/redactie/sw.js` exists and that the built catalogue records that commit. An outdated run stops here.
3. Wrangler uses `CLOUDFLARE_API_TOKEN` to deploy the Worker and `dist/redactie/` together with `deploy --keep-vars`. The production build copies **Berea student** from `dist/browser/` to `dist/redactie/`, sets the launcher name to **Berea redactie** and regenerates the offline hashes. [wrangler.jsonc](../wrangler.jsonc) defines the asset directory, API routes and persistent storage binding. Runtime settings stay in Cloudflare.

Pages and Cloudflare finish separately. If the Cloudflare job fails, the public reader can already be on the new version while the editor still shows the previous one.

### F. How an installed app receives the update

`tools/catalogus.mjs` calculates a hash for each offline file and combines the list with `tools/offline.js` to generate `sw.js`. During installation, the service worker checks that each file matches the release. It reuses unchanged files and downloads the rest in groups of six. If one file is missing or differs, it discards the incomplete cache. The existing installation can keep serving the previous release.

`src/installatie.ts` checks for updates on startup, when the app returns to the foreground, when the connection returns and hourly while visible. **Nu bijwerken** saves the reading position and asks the waiting service worker to activate. The browser reloads when the new worker takes control. The reader, test site and editor each have their own cache scope. Requests for the editor API go to the network.

### G. What developers can run locally

Run these commands from the repository root with the Node.js version specified in [package.json](../package.json). The same file connects the npm command names to their scripts.

| Command | Result |
| --- | --- |
| `npm ci` | Installs the versions recorded in the lockfile. |
| `npm start` | Checks the content and starts Angular's local development server. |
| `npm run inhoud` | Validates the studies and generates the browser catalogue and search index under `public/`. |
| `npm run hsv -- --changed` | Checks changed studies since `HEAD` for missing HSV verses. Review any changes to the verse file. |
| `npm test` | Runs the Node.js tests under `tests/`. |
| `npm run build` or `npm run build:preview` | Produces the browser files and offline release locally. Deployment is a separate step. |
| `npm run bijwerken` | Reuses the last production build for a content-only update in `dist/publicatie/`. Rebuild Angular first if you changed the app code or styles. |

**For maintainers:** `npm run review -- 123 124` creates a local branch and commit for explicit issue numbers. Adding `--pr` pushes it and opens a draft PR. This path uses the maintainer's explicit selection. The Redactie batch runs the separate `--ready-for-preview` mode with the confirmed approval hashes.

## 4. File guide

In the tables below, click a file name to open its source. The server folder in this repository is named `worker/` (singular). The **Review** files help a reader write one proposal. The **Redactie** files help a reviewer manage many proposals and publish a tested batch.

### `.github/workflows/` — when work runs

| File | What it does |
| --- | --- |
| [`build.yml`](../.github/workflows/build.yml) | Starts on branch pushes, calls the Pages workflow, requests an HSV follow-up if needed and deploys Cloudflare only after production Pages succeeds. |
| [`review.yml`](../.github/workflows/review.yml) | Receives the approved batch, prepares a branch and draft PR, and asks Pages to publish the new commit. |
| [`pages.yml`](../.github/workflows/pages.yml) | Runs content checks, tests and Angular builds. Packages the root and preview together, deploys to Pages and records which commit reached the test site. |
| [`hsv.yml`](../.github/workflows/hsv.yml) | Turns missing HSV verses into a separate PR for the source branch. It can also run manually. |

### `src/` — what runs in the browser

#### Start, navigate and read

| File | What it does |
| --- | --- |
| [`index.html`](../src/index.html) | The first HTML document. Sets the language, base path and security policy. Links the installation manifest and icons, and provides Angular's starting element. |
| [`main.ts`](../src/main.ts) | Starts Angular and coordinates the reader. Handles navigation, search, study selection, reading positions, Bible pop-ups, settings, backups, proposal mode and updates. |
| [`app.html`](../src/app.html) | Lays out the header, menu, study lists, article, search results and dialogs. Connects buttons to the app and its two editing components. |
| [`styles.css`](../src/styles.css) | Sets shared colours, light and dark themes, typography, mobile layout, focus styles and reading controls. Imports the two editing stylesheets. |
| [`inhoud.ts`](../src/inhoud.ts) | Loads and checks the catalogue, Bible data, search index and requested HTML. Reports missing content and cancels outdated page requests. |
| [`leesplek.ts`](../src/leesplek.ts) | Creates study links, translates old addresses and reading keys, and chooses the page to open on startup. |
| [`zoeken.ts`](../src/zoeken.ts) | Connects search text to catalogue entries. Finds literal, case-insensitive matches and returns context for each result. |
| [`verzen.ts`](../src/verzen.ts) | Expands Bible references into ordered verses, including lists and ranges across chapters. Also used by the build tools. |
| [`leesgegevens.ts`](../src/leesgegevens.ts) | Owns the current reading data, database access, migration, read markers, persistence requests and backup download and restore. |
| [`leesbestand.ts`](../src/leesbestand.ts) | Defines the allowed reading keys, values, backup format and file size. Creates and validates the JSON backup. |
| [`installatie.ts`](../src/installatie.ts) | Handles installation prompts, platform instructions, copying an install link, offline readiness and waiting updates. |

#### Write a proposal

| File | What it does |
| --- | --- |
| [`review-component.ts`](../src/review-component.ts) | Matches the selected paragraph or list item to its source, edits text or HTML, manages local drafts and synchronises queued proposals for the signed-in editor. |
| [`review.html`](../src/review.html) | Displays the edit dialog, deletion prompt, sign-in options, proposal list and links to submitted issues. |
| [`review.css`](../src/review.css) | Styles the editing dialog, source text, proposal list and action buttons. |
| [`review.ts`](../src/review.ts) | Shares the issue format, repository links, study path rules, Bible reference recognition, markup checks, label, batch limit and approval hash between browser, Worker and review tool. |
| [`publication.ts`](../src/publication.ts) | Sends session, logout and issue requests. Distinguishes a confirmed issue number from sign-in, validation, permission and uncertain delivery results. |

#### Review and publish

| File | What it does |
| --- | --- |
| [`redactie-component.ts`](../src/redactie-component.ts) | Manages the reviewer screen, paging, confirmations and progress. Tracks an active preview and enables publishing only for an eligible target. |
| [`redactie.html`](../src/redactie.html) | Displays issues, old and new text, approval warnings, build details, links to the PR and test site, and the final confirmation. |
| [`redactie.css`](../src/redactie.css) | Styles the issue list, status messages and action buttons. The enabled **Publiceer** button is green. |
| [`redactie.ts`](../src/redactie.ts) | Makes the Redactie API calls, validates responses, builds GitHub links and sends the exact selection or confirmed PR version to the server. |

### `tools/` — what runs during preparation and release

| File | What it does |
| --- | --- |
| [`catalogus.mjs`](../tools/catalogus.mjs) | Reads the ordered content manifests. Checks file names, permitted HTML, headings, links, images and Bible coverage. Generates the catalogue, reading times and search index, then creates the offline file list and `sw.js` for a built site. |
| [`hsv.mjs`](../tools/hsv.mjs) | Finds Bible references in all or changed studies. Retrieves needed HSV chapters, checks the downloaded text and adds missing verses to the local JSON file. |
| [`review.mjs`](../tools/review.mjs) | Reads selected issues, checks approvals in batch mode, applies the exact old and new blocks, runs validation and tests, then commits the review branch. With `--pr` it also pushes and opens the draft PR. |
| [`pages.mjs`](../tools/pages.mjs) | Assembles the root and `test/` directories for Pages. Renames the test app and recalculates its offline version. |
| [`offline.js`](../tools/offline.js) | Supplies the browser service worker logic included in the generated `sw.js`. Verifies downloads, serves cached files, activates updates and cleans up old caches for its own scope. |
| [`bijwerken.mjs`](../tools/bijwerken.mjs) | Prepares a separate `dist/publicatie/` folder after an existing production build. Reuses Angular's compiled app and media, copies the updated content and regenerates the catalogue and offline files. Use this for a local content-only refresh. |

### `worker/` — what runs on Cloudflare

| File | What it does |
| --- | --- |
| [`index.js`](../worker/index.js) | Serves the editor entry page and routes API calls. Handles GitHub sign-in, sessions, account checks, proposal validation, duplicate submission protection and persistent storage. |
| [`redactie.js`](../worker/redactie.js) | Lists issues, changes the preview label, records or clears approvals, closes issues, checks the selection, prevents duplicate build requests and dispatches the review workflow. Routes publication checks and confirmations to the merge code. |
| [`publiceren.js`](../worker/publiceren.js) | Matches the live preview to an open review PR. Checks GitHub Actions, the deployed commit and merge requirements. On confirmation, marks a draft ready and requests a merge of the checked commit. |

### Which request reaches which file?

All routes below are on the Cloudflare editor site. `worker/index.js` checks the request and session before it hands protected work to another file.

| Request | Purpose | Server code |
| --- | --- | --- |
| `GET /api/login` and `GET /api/callback` | Start GitHub sign-in and finish it after the browser returns. | `worker/index.js` |
| `GET /api/session` and `POST /api/logout` | Identify the signed-in user and reviewer role, or end the session. | `worker/index.js` |
| `POST /api/issues` | Validate a correction and create one public issue. | `worker/index.js` |
| `GET /api/redactie?page=1` | Show one page of open issues and their approval state. | `worker/redactie.js` |
| `GET /api/redactie/batch` | Check the complete selection before confirmation. | `worker/redactie.js` |
| `GET /api/redactie/preview` | Check for a queued or running build. | `worker/redactie.js` |
| `GET /api/redactie/publication` | Explain whether the current test version can be published. | `worker/publiceren.js` |
| `POST /api/redactie` | Carry out `add`, `remove`, `close`, `preview` or `publish`. | `worker/redactie.js` calls `worker/publiceren.js` for `publish`. |

A signed-in editor must be in `EDITOR_IDS`. A reviewer must also be in `REVIEWER_IDS`. GitHub enforces the user's repository access and the installed GitHub App's permissions. The Worker checks the configured origin for writes. The browser receives a session cookie. The GitHub token stays in server storage.

Cloudflare calls its persistent storage units **Durable Objects**. Each editor has one for sessions and submitted request IDs. A shared object stores approvals and the short build reservation. That lets one reviewer check a batch that another reviewer prepared. Sessions last at most eight hours.

## 5. Troubleshooting

| What you see | What to check first |
| --- | --- |
| A submitted proposal has no issue number | Open **Mijn voorstellen** and check the account and connection. If delivery is uncertain, look on GitHub before submitting again. |
| A label is present but approval is missing | Refresh Redactie. Remove the label, compare the current wording and add it again after approval. |
| The workflow stops before it creates a branch | Open `review.yml → prepare`. Check for changed issues, overlapping PRs, duplicate text or a newer `master`. |
| A draft PR exists but the test build failed | Inspect the failed job. For a temporary failure, rerun the failed jobs of that run to reuse the prepared commit. |
| The preview opens but **Publiceer** is disabled | Compare the PR head, the live catalogue's `revision` and the deployment step's `Testversie <SHA>`. Check for an outstanding HSV PR, a changed base, or required GitHub reviews and checks. |
| Pages updated but Redactie still shows old text | Check `build.yml → cloudflare` for the latest `master` commit. If deployment succeeded, check for **Nu bijwerken** on the device. |

### Related guides

- [Changing the text](change_workflow.md) — the steps an editor follows in Dutch.
- [Automated publication](automated-publication.md) — repository settings, deployment environments and recovery.
- [Worker setup](worker-setup.md) and [editor security](editor-security.md) — GitHub App permissions, session handling and access lists.
- [System diagrams](design.md) — the reader, review and publication flows.
