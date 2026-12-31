# Berea design: from a reader’s correction to an app update

**Publishing a proposal creates a public GitHub issue.** Readers continue to see the original text until a maintainer merges the correction into `master` and the production build reaches their app. The team can inspect the proposed wording on a phone at `/test/` before deciding to merge.

The reader runs as an Angular progressive web app (PWA). Editors can submit proposals from a phone. A maintainer can select a batch, start a preview and merge it from a mobile browser. GitHub-hosted runners execute Git, Node.js, tests and deployment commands, so the maintainer’s desktop can stay off.

[Angular PWA](#1-the-angular-pwa) · [Issue creation](#2-creating-a-github-issue) · [Review and preview](#3-from-issues-to-a-test-version) · [Deployment](#4-building-and-deploying-the-sites) · [Offline updates](#5-how-an-installed-app-gets-the-update)

## System overview

```mermaid
flowchart TB
    Reader["Reader on phone or desktop"]
    Editor["Approved editor"]
    Pages["GitHub Pages<br/>Reader and shared test site"]
    Site["Cloudflare<br/>Editor site"]
    App["Angular PWA in the browser"]
    Worker["Cloudflare Worker<br/>Editor API"]
    Issues["GitHub Issues<br/>Public corrections"]
    Review["Maintainer selects issues<br/>and starts the workflow"]
    Actions["GitHub Actions<br/>Draft PR, tests and preview"]
    Merge["Reviewer checks the preview<br/>Maintainer merges into master"]
    Release["GitHub Actions<br/>Production build"]

    Reader --> Pages
    Editor --> Site
    Pages -->|Serve files| App
    Site -->|Serve files| App
    App -->|Manual GitHub form| Issues
    App -->|Signed-in editor sends proposal| Worker
    Worker -->|Create issue on behalf of editor| Issues
    Issues --> Review
    Review --> Actions
    Actions -->|Publish preview at /test/| Pages
    Actions --> Merge
    Merge --> Release
    Release -->|Publish reader| Pages
    Release -->|After Pages succeeds| Site
```

### Where to open the app

| Site | Purpose | Which studies are shown? | How a correction reaches GitHub |
| --- | --- | --- | --- |
| [Reader](https://johan974.github.io/b-onderwijs-app/) | Everyday reading | Production build of `master` | Reader opens a prefilled issue and submits it on GitHub. |
| [Public test site](https://johan974.github.io/b-onderwijs-app/test/) | Check proposed changes on a phone | Most recently published preview, reset to production after a production release | Same manual form as the reader. |
| [Editor](https://berea-redactie.jj974.workers.dev/) | Read and submit corrections | Latest successful Cloudflare production deployment | An approved editor can publish through the Worker. Signed-out users can save local drafts. |

GitHub Pages and Cloudflare each serve a build of the Angular application. The browser talks to the site it opened. GitHub Pages serves static files and has no direct connection to the Worker’s issue API. GitHub hosts the source files, issues, branches and pull requests. The reviewed files on `master` are the source for publication.

## 1. The Angular PWA

The app is a single-page application. Opening a study changes the part of the address after `#`. Angular loads the study inside the existing page. Reading, searching the catalog and looking up Bible verses work without a GitHub account.

```mermaid
flowchart TD
    UI["Angular screen<br/>Study, search, reading controls"]
    Content["Content service<br/>Catalog, study HTML, Bible text"]
    Data["ReadingData service<br/>Preferences and reading position"]
    Dialog["Review dialog<br/>Original and proposed text"]
    Install["Installation service<br/>Install and update controls"]
    Files["Static files from the current host"]
    Cache["Browser service worker<br/>Verified offline files"]
    DB[("IndexedDB")]
    Draft[("Local drafts")]
    UI -->|Open a study or verse| Content
    Content -->|Read a file| Cache
    Cache -->|Download on installation| Files
    UI <-->|Save and restore progress| Data
    Data --> DB
    UI -->|Pencil and paragraph| Dialog
    Dialog <-->|Save, resume or remove| Draft
    UI --> Install
    Install -->|Check or activate a version| Cache
```

| Responsibility | What happens on the device | Source |
| --- | --- | --- |
| Navigation and reading | Angular signals track the selected study, search results and dialogs. Opening another study cancels the previous page request. The app can resume a study and restore the scroll position. | [App](../src/main.ts), [content](../src/inhoud.ts), [reading links](../src/leesplek.ts) |
| Bible references | The app loads the configured local Bible text and opens the linked verses in a dialog. | [Verse lookup](../src/verzen.ts) |
| Personal settings | The browser keeps reading progress, read markers, font size and theme in IndexedDB. If storage is unavailable, the app can continue with temporary state. | [Reading data](../src/leesgegevens.ts) |
| Text proposals | The pencil lets the reader select a supported paragraph or list item in a study. The dialog shows the old text and asks for a replacement. The app preserves formatted words and turns full Bible references into internal links. | [Review component](../src/review-component.ts), [dialog](../src/review.html) |
| Offline reading and updates | Angular registers the browser service worker, tracks offline readiness and shows when an update is waiting. | [Installation](../src/installatie.ts), [offline code](../tools/offline.js) |

**Where edits live.** Saving a proposal writes a copy to `localStorage` before sending it. The published HTML stays in the study files. Drafts remain on that browser profile until removed, even after logout. The reader and preview share a browser origin and use distinct path-based storage keys and cache scopes. The editor uses a separate origin. A draft on one site does not automatically appear on another.

## 2. Creating a GitHub issue

Consider an editor who corrects a single sentence. The PWA captures the original HTML, replacement HTML, study path, line and date. It adds the source revision when available. Both publication paths use the same [issue format](../src/review.ts). A proposal contains one paragraph or list item.

```mermaid
sequenceDiagram
    autonumber
    actor U as Reader or editor
    participant A as Angular PWA
    participant W as Cloudflare Worker
    participant D as Editor Durable Object
    participant G as GitHub
    U->>A: Select a paragraph, edit and save
    A->>A: Save the draft on this device
    alt Reader or test site
        U->>A: Open GitHub-issue
        A->>G: Open a prefilled issue form
        U->>G: Review the form and submit
        G-->>U: Public issue
    else Editor site with a queued proposal
        A->>W: GET /api/session with session cookie
        W->>D: Verify the approved account's session
        D-->>W: Account ID or expired session
        W-->>A: Confirm editor ID or request sign-in
        A->>W: POST /api/issues with proposal and request ID
        W->>D: Forward the authenticated request
        D->>D: Validate against deployed files and reserve request ID
        D->>G: Create issue with the editor's GitHub user token
        G-->>D: Confirm the issue number
        D-->>W: Remember and return the number
        W-->>A: Return the issue number
        A-->>U: Show the public issue link in Mijn voorstellen
    end
```

The automatic path requires an approved editor on the Cloudflare site. Three checks determine whether a correction reaches GitHub.

1. **Did the editor choose to publish?** On the editor site, sign in through **Mijn voorstellen → Aanmelden met GitHub**. **Bewaar** saves a local draft. **Bewaar en publiceer** queues a public submission. A previously saved private draft needs its own **Openbaar publiceren** action. On GitHub Pages, opening the prefilled form sends the proposal text in the URL to GitHub. The reader confirms it there.
2. **Is this editor allowed?** GitHub authenticates the user. The Worker checks the numeric account ID against `EDITOR_IDS`. The browser receives a protected session cookie. The GitHub user token stays in the per-editor Durable Object on Cloudflare. The Worker checks the session and origin for publication. The editor allowlist applies to the automatic route. GitHub manages access to its own issue form.
3. **Is the proposed correction still applicable?** Cloudflare checks the deployed catalog, file path, original text, line and markup. It uses the study title from the catalog and the repository configured in the app. A successful response gives the browser a confirmed issue number. The issue is public and contains both text versions, so leave private notes out of the correction.

**How a proposal travels.** Angular sends the proposal as JSON with the editor ID and a random request ID. The browser attaches the session cookie automatically. The Durable Object uses the editor’s GitHub token to send the validated issue title and body to the repository’s Issues API. GitHub returns the new issue number. The Durable Object records it and Angular displays a link under **Mijn voorstellen**.

**Offline and retries.** A proposal queued for a known editor waits locally. The app checks again when opened online or reconnected while open. It sends pending proposals for the same signed-in account one at a time. If the session has expired, sign in again. Cloudflare tracks a request ID per editor so that a retry can recover a confirmed issue number. If the outcome is uncertain, check GitHub before editing and resubmitting. A new edit gets a new ID.

For the exact login redirects, cookies and token flows, see [editor sequence diagrams](editor-sequence.md) and [editor security](editor-security.md). The implementation lives in the [browser API client](../src/publication.ts), [Worker and Durable Object](../worker/index.js) and [Cloudflare configuration](../wrangler.jsonc).

## 3. From issues to a test version

The issue is a proposal. A label selects it for a batch. A maintainer with repository write access starts the build. The draft pull request (PR) contains the actual changes for review.

```mermaid
flowchart TD
    I["Open ReviewIssue on GitHub"]
    L["Editor reads the proposal and adds ready-for-preview"]
    Start["Maintainer runs Build review preview on master"]
    Batch["Actions selects 1 to 20 open labeled issues"]
    Check{"Can all changes be applied safely?"}
    Fix["Check the reported issue, source or selection"]
    Commit["Create review branch, run checks and commit"]
    Draft["Push branch and open one draft PR"]
    Build["Call Pages build with the new commit SHA"]
    Preview["Check the PR diff and shared /test/ site"]
    Decision{"Accept the batch?"}
    Revise["Revise the branch or close the draft and regroup"]
    Merge["Ready for review, then merge into master"]
    I --> L --> Start --> Batch --> Check
    Check -->|No| Fix
    Fix --> L
    Check -->|Yes| Commit --> Draft --> Build --> Preview --> Decision
    Decision -->|Needs changes| Revise
    Decision -->|Approved| Merge
```

**Example:** For issues #23 and #24, GitHub Actions creates `feature/review-23-24` from `master`, opens one draft PR and puts `Closes #23` and `Closes #24` in its description. The issues remain open during review. Merging the PR into the default branch closes them.

| Who or what | Responsibility |
| --- | --- |
| Editor or maintainer | Read the current issue text, apply `ready-for-preview` and choose **Actions → Build review preview → Run workflow → master**. Opening or labeling an issue alone starts no build. |
| [Review workflow](../.github/workflows/review.yml) | Run on a GitHub-hosted machine, serialize manual batches, supply a temporary repository token to the preparation step and pass the new commit identifier (SHA) to the build. |
| [Review tool](../tools/review.mjs) | Select and sort the issue numbers. Reject an empty batch, more than 20 issues or an overlap with an open automated review PR. Recheck the label and issue format, apply the edits to the current source, check references and run tests before pushing. |
| Reviewer and maintainer | Check wording, meaning, changed files and the public test version. Mark the draft ready for review, obtain the required review and merge when satisfied. |

**Why validate twice?** The Worker checks a proposal when it arrives. Someone can edit the issue later, and another correction can change the study in the meantime. The review tool checks the original against `master` again, requires one unique match and checks each changed Bible link against its label before importing missing HSV verses. Two proposals for the same original paragraph stop the batch before publication. Correct the issue or adjust the selection, then start a fresh run.

The review workflow calls the build directly with the new commit SHA because its automated push uses GitHub's built-in token. This ensures the preview tests the commit shown in the PR. If a PR already exists and the build failed, use **Re-run failed jobs** on that run. See [running a batch from a phone](automated-publication.md) for recovery steps.

**Desktop option.** The same tool can be run locally with `npm run review -- 23 24 --pr`. The operator supplies the issue numbers directly. The same content checks, draft PR and human merge decision apply.

## 4. Building and deploying the sites

GitHub Actions runs the [build workflow](../.github/workflows/build.yml) in the cloud. A developer can also push a feature branch directly for a preview. Both paths use the same public test address.

```mermaid
flowchart TD
    Push["Push a feature branch"]
    Batch["Review workflow supplies a commit SHA"]
    Main["Push to master after merge"]
    Check["Install dependencies and run tests"]
    Target{"Which build?"}
    Stable["Build master separately for the reader"]
    Trial["Build the proposed commit for /test/"]
    Both["Assemble stable root and preview"]
    Prod["Build master once for reader and test"]
    Pages["Publish the whole GitHub Pages site"]
    Guard{"Production push and successful Pages deployment?"}
    Stop["Preview complete"]
    Verify["Check current master and production artifact revision"]
    CF["Deploy Worker and production files to Cloudflare"]

    Push --> Check
    Batch --> Check
    Main --> Check
    Check --> Target
    Target -->|Preview| Stable
    Target -->|Preview| Trial
    Stable --> Both
    Trial --> Both
    Both --> Pages
    Target -->|Production| Prod --> Pages
    Pages --> Guard
    Guard -->|Preview| Stop
    Guard -->|Yes| Verify --> CF
```

| Trigger | GitHub Pages root | GitHub Pages `/test/` | Cloudflare editor |
| --- | --- | --- | --- |
| Feature branch push or manual review batch | Separate build of stable `master` | Proposed commit | Keeps its last production release |
| Push to `master`, including a merge | New production build | Same production content with test identity | After Pages succeeds, deploy the Worker and that production build |

The preview is **public and shared**. Each successful Pages publication replaces the complete site. The next preview can overwrite the one you were reviewing. Check the PR and the run summary together. Preview and reader share a web origin, so only trusted branches should be published there.

### What gets built and who deploys it?

1. **GitHub Actions** checks out the selected commit, runs `npm ci` and `npm test`, then chooses `npm run build:preview` or `npm run build`. Angular compiles the browser application and copies the public content.
2. **[Catalog builder](../tools/catalogus.mjs)** checks the content structure, study markup, assets and Bible references. It writes the study catalog with the commit revision and generates `sw.js` with the release version and a hash for each offline file.
3. **[Pages assembly](../tools/pages.mjs)** puts the stable reader at the root and a test app under `/test/`. It changes the test app's installation name and recalculates its offline file hashes. The Pages deployment job uploads the assembled site.
4. **Cloudflare deployment job** runs only for a production push to `master` after Pages succeeds. It downloads the same production artifact, checks the latest master commit, the catalog revision and the offline worker file, then runs Wrangler to deploy the editor files and Worker together. Only this deployment step receives the Cloudflare API token from `cloudflare-production`. The GitHub App credentials and editor list stay in the Worker.

If the tests or build fail, the proposed version never reaches the deployment steps. If Pages succeeds and Cloudflare fails, the reader may be newer than the editor. Check the latest `master` run and retry the failed job. The two hosts publish in sequence.

## 5. How an installed app gets the update

Two different programs have “worker” in their names. The **Cloudflare Worker** runs on the server and handles editor requests. The **service worker** runs in the reader's browser and manages the offline copy. A successful server deployment makes a new version available. Each device still needs to download it.

```mermaid
sequenceDiagram
    autonumber
    actor R as Reader
    participant A as Angular app
    participant S as Browser service worker
    participant H as Current site

    A->>H: Check for a newer sw.js while online
    H-->>S: Version and expected file hashes
    S->>H: Fetch the files for the new version
    H-->>S: App, studies, Bible text and images
    S->>S: Check each file against its SHA-256 hash
    alt All files verified on an existing installation
        S-->>A: New version installed and waiting
        A-->>R: Show Nu bijwerken
        R->>A: Tap Nu bijwerken
        A->>A: Save reading position
        A->>S: Activate the waiting version
        S-->>A: Take control and reload the app
        A-->>R: Resume reading with the updated files
    else Download incomplete or hash mismatch
        S->>S: Discard incomplete cache, keep existing version
    end
```

On first installation, open the app online and wait for **Offline beschikbaar**. For later versions, the app checks when it becomes visible, comes back online and each hour while visible. **Nu bijwerken** activates an already downloaded update. The browser can also activate it after the old tabs close. Local reading data and drafts are separate from the versioned file cache. Sign-in and publication require a live connection.

## Where to look next

- **Run the process:** [Daily correction workflow](../change_workflow.md) · [Phone review and automatic deployment](automated-publication.md)
- **Configure the editor:** [Worker setup](worker-setup.md) · [Security and availability](editor-security.md) · [Credentials on each connection](editor-sequence.md)
- **Trace the build:** [npm commands](../package.json) · [Pages and Cloudflare](../.github/workflows/build.yml) · [Review button](../.github/workflows/review.yml)
