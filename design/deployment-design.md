# From a study page to a published change

**Bewaar en publiceer** makes a proposal public as a GitHub issue. **Testversie starten** starts a workflow that checks the proposals, creates a draft pull request (PR) and publishes a shared test version. **Ja, publiceer** asks GitHub to merge that PR. Readers get the change after a successful production deployment and an app update.

Imagine you correct one word in a study. Follow issue **#69** through **feature/review-69** and a draft PR. The PR gets its own number. The same steps work for a group such as `feature/review-69-70-71`.

## Choose a starting point

| Task | Steps |
| --- | --- |
| **Getting started** | [1. Install and open the app](#step-1) · [2. Edit a paragraph](#step-2) · [3. Sign in to the editor](#step-3) · [4. Save a proposal](#step-4) |
| **Creating an issue** | [5. Create the public GitHub issue](#step-5) · [6. Check Mijn voorstellen and send a local draft](#step-6) · [7. Review the text and set the issue label](#step-7) · [8. Select issues and start the test build](#step-8) |
| **Review and test** | [9. Create the branch and draft PR](#step-9) · [10. Build and deploy the shared test site](#step-10) · [11. Rebuild after a branch push and handle missing verses](#step-11) · [12. Test the changes and check whether Publiceer can be used](#step-12) |
| **Publication** | [13. Confirm publication and merge the PR](#step-13) · [14. Build and publish the production reader](#step-14) · [15. Deploy the editor and Worker on Cloudflare](#step-15) · [16. Receive the published change on an installed device](#step-16) |

## Which app am I using?

| Open this site | What happens here |
| --- | --- |
| [Reader](https://johan974.github.io/b-onderwijs-app/) | GitHub Pages serves the production reader from `master`. Users can save proposals locally and open the GitHub issue form. |
| [Editor](https://berea-redactie.jj974.workers.dev/) | Cloudflare serves production studies, sign-in, automatic issue submission and the **Redactie** desk. Open this site to follow the full process. |
| [Shared test site](https://johan974.github.io/b-onderwijs-app/test/) | GitHub Pages shows the latest deployed preview. Each Pages deployment replaces it. Check the version before reviewing. |

**Two programs have “worker” in their name.** The **service worker** runs in your browser and saves files for offline reading. The **Cloudflare Worker** runs on Cloudflare’s servers and handles sign-in and the requests from Redactie. Cloudflare also serves the editor's studies, pictures and scripts. [Wrangler](../wrangler.jsonc) connects the editor files to `ASSETS` and its persistent storage to `EDITORS`.

**Who stores what?** Your browser keeps your drafts. A GitHub **issue** is a public page where people discuss a proposal. The **repository** is the shared collection of app and study files with their history. **GitHub Actions** runs instructions to test and publish changes. Cloudflare gives the Worker storage called a **Durable Object**. Each account has its own record. Reviewers share a separate record of approvals and recent requests to start a build.

**How to read a diagram.** Start at the top. Each column represents a person or part of the system. Follow each arrow from sender to receiver. A dotted arrow carries a reply. An arrow back to the same column shows work that component does itself. In a box marked `alt`, follow the path that fits your situation. A box marked `opt` runs only when its condition applies.

**How to find the code.** Each link in the code table opens the file at the relevant line on this branch. Method names help you find the same code after lines move. In the tables, `GET` means asking for information and `POST` means sending data or requesting an action. An address starting with `/api/` tells the editor's server which action to handle.

**Where to set things.** In [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), choose **berea-redactie → Settings → Variables and Secrets** for Worker values. In [GitHub Apps](https://github.com/settings/apps), select the app and open **Permissions & events**. Approve permission changes on the [installation](https://github.com/settings/installations) for [johan974/b-onderwijs-app](https://github.com/johan974/b-onderwijs-app). For example values and fault diagnosis, use [Operations](ops.md). For the complete file inventory, see [App design](app-design.md).

**What do I need to configure?** A **variable** is a named setting such as a website address. A **secret** is a private value such as an app password. A **token** lets a person or program perform permitted actions, usually for a limited time. The tables tell you who creates each value. When a table says GitHub or the browser generates it, you can leave that part to the software.

| Who is acting? | How to recognise the credential |
| --- | --- |
| The browser | Sends a session cookie to the editor. Each protected request goes through `route()` and `Editor.fetch()`. |
| The Worker acting for a person | Uses that person's GitHub App user access token stored in Cloudflare. GitHub applies both App permissions and the person's repository rights. |
| A GitHub Actions job | GitHub creates `GITHUB_TOKEN` for the job. A step may pass `github.token` to the GitHub command line as `GH_TOKEN`. Each job declares its own permissions. |
| The deployment to Cloudflare | Wrangler receives `CLOUDFLARE_API_TOKEN` from the GitHub environment. It is separate from the GitHub App sign-in secret. |

Keep tokens and secrets private. A **hash** helps the app check whether the proposal you approved has changed ([step 7](#step-7)). A **SHA** lets it check whether the test site shows the exact version you want to publish ([step 12](#step-12)).

<a id="step-1"></a>

## 1. Install and open the app

Start on the address you intend to use. The browser can prepare offline reading before you add the icon.

```mermaid
sequenceDiagram
    participant U as Reader
    participant B as Browser
    participant P as GitHub Pages
    participant S as Offline reader (sw.js)
    participant W as Cloudflare Worker
    U->>B: Open the chosen address
    alt Reader or test site
        B->>P: Request the app
        P-->>B: Page, icon settings and app code
    else Editor
        B->>W: Request the editor
        W-->>B: Editor files served by Cloudflare
    end
    B->>S: Start Berea’s offline program sw.js
    S->>S: Check saved files and download what is missing
    S-->>B: Offline copy ready to read
    opt You want an app icon
        U->>B: Choose App installeren
        B-->>U: Show how to add the app on this device
    end
```

**Is `sw.js` part of Berea?** Yes. The browser provides a standard feature called a **service worker**. Berea supplies the program it runs, `sw.js`. A **progressive web app (PWA)** is a website you can use like an installed app. When you open Berea online, it automatically asks the browser to use `sw.js` for offline reading. This is called **registration**. It starts even before you choose **App installeren**.

**Which address does `sw.js` look after?** The browser remembers which pages belong to each copy of Berea. Developers call that its **scope**. The reader and `/test/` each register their own `sw.js` and keep separate offline copies. This lets you try a correction on the test site while the reader still shows the published paragraph. The editor has its own copy on its Cloudflare address.

**Where does the file come from?** When you build Berea, the build script takes the app's [offline instructions](../tools/offline.js), adds a version and a list of files to check in [`publish()`](../tools/catalogus.mjs#L141), and writes `sw.js`. To change how Berea works offline, edit `tools/offline.js`. The next build creates a fresh `sw.js`. The browser keeps the checked files in a **cache**, a local copy it can read without a connection.

When you see **Offline beschikbaar**, try opening a study in airplane mode. Signing in and sending a proposal still require an internet connection. [How browsers register a service worker](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register)

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Public access | No sign-in for the files. [Pages settings](https://github.com/johan974/b-onderwijs-app/settings/pages) select GitHub Actions. [Worker settings](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and [`wrangler.jsonc`](../wrangler.jsonc) supply `ASSETS` and `workers_dev`. |
| Install and cache | [`public/app.webmanifest`](../public/app.webmanifest) sets `start_url` and `scope` to `./`. The build generates `version` and `files` in `sw.js` for that scope. No manual token. |

| Where the code runs | File and entry point |
| --- | --- |
| Install button | [`src/app.html`](../src/app.html#L59) → [`src/installatie.ts`](../src/installatie.ts#L90) `Installation.install()`. The constructor captures `beforeinstallprompt` and the dialog shows platform instructions. |
| Offline files | [`src/installatie.ts`](../src/installatie.ts#L34) `Installation.register()` → [`tools/offline.js`](../tools/offline.js#L13) `prepare()` and `copyOrDownload()`. [`tools/catalogus.mjs`](../tools/catalogus.mjs#L141) `publish()` generates the file list and hashes. |
| Open a study | [`src/main.ts`](../src/main.ts#L337) starts the app. [`src/inhoud.ts`](../src/inhoud.ts#L53) `Content.load()` loads the catalogue and verses. `Content.open()` opens the study. |
| Choose the site | [`src/review-component.ts`](../src/review-component.ts#L92) `Review.editorSite` enables GitHub sign-in at the root of a `.workers.dev` host. [`src/main.ts`](../src/main.ts#L29) `App.preview` identifies the `/test/` path. |


<a id="step-2"></a>

## 2. Edit a paragraph

Choose the pencil, tap a paragraph or list item and type a correction. For a deletion the button reads **Verwijdering voorstellen**. The ordinary pencil edits text. **HTML-wijziging voorstellen** lets you edit complete HTML blocks.

```mermaid
sequenceDiagram
    participant U as Reader
    participant A as App on device
    participant L as Device storage
    U->>A: Open a study and choose the pencil
    A->>A: Find the selected paragraph and its line number
    A->>L: Look for a saved edit to this paragraph
    L-->>A: Saved draft if present
    A-->>U: Show Oud and Nieuw
    U->>A: Edit text or HTML
    A->>A: Check formatting when saving
```

**Which paragraph did I change?** A **block** is one paragraph or list item. **HTML** is the text plus instructions for displaying it. For example, `<strong>word</strong>` displays **word** in bold. The app remembers the study file, line number and original block so it can find your correction again. A **draft** is your saved copy on this device.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Local data | The app takes `path`, `line`, `old` and `revision` from the study and catalogue. These values identify the change. Editing needs no token or server call. |
| Allowed edits | [`src/review.ts`](../src/review.ts#L67) defines `paragraphPattern`. [`src/review.ts`](../src/review.ts#L112) `validMarkup()` controls the supported markup and links. |

| Where the code runs | File and entry point |
| --- | --- |
| Pick a block | [`src/app.html`](../src/app.html#L42) → [`src/main.ts`](../src/main.ts#L278) `App.toggleReview()` and `App.read()` → [`src/review-component.ts`](../src/review-component.ts#L233) `Review.select()` and `open()`. |
| Edit and validate | [`src/review.html`](../src/review.html#L12) binds the text box. [`src/review-component.ts`](../src/review-component.ts#L44) `edit()` rebuilds text and links. [`src/review-component.ts`](../src/review-component.ts#L260) `Review.save()` checks the replacement before queuing it. |

The original page still shows the published text. The change becomes visible to reviewers when they open the issue and later the test site.

<a id="step-3"></a>

## 3. Sign in to the editor

On the [editor site](https://berea-redactie.jj974.workers.dev/), choose **Mijn voorstellen → Aanmelden met GitHub**. A reviewer can also start from **★ Redactie**.

```mermaid
sequenceDiagram
    participant E as Contributor
    participant A as App on device
    participant W as Cloudflare Worker
    participant N as GitHub sign-in
    participant G as GitHub
    participant D as Cloudflare storage
    E->>A: Choose Aanmelden met GitHub
    A->>W: Start sign-in at /api/login
    W-->>A: Remember this attempt and open GitHub
    A->>N: Ask GitHub for permission
    N-->>A: Send the browser back with a one-time code
    A->>W: Bring the reply to /api/callback
    W->>N: Prove which app started sign-in and exchange the code
    N-->>W: Permission to act for this user
    W->>G: Read GitHub user ID
    G-->>W: GitHub account number
    W->>W: Check editor access
    W->>D: Save the token and when it expires
    W-->>A: Remember this sign-in and reopen the editor
    A->>W: Ask /api/session who is signed in
    W->>D: Check the sign-in and reviewer list
    D-->>W: Account number and whether this person can review
    W-->>A: Account number and whether this person can review
```

**What happens when GitHub sends me back?** The browser follows a **redirect**, an instruction to open another address. GitHub returns to the editor's **callback** address with a short-lived code. The Worker checks `state`, a random value it saved at the start, to match the reply to your sign-in. It sends its private one-time **verifier** and the GitHub App's secret to exchange the code for an **access token**, which lets it act for you on GitHub.

**How does the app remember me?** A **session** lasts while the editor recognises this sign-in. A **cookie** is a small value the browser sends back automatically. Berea's session cookie identifies your record on Cloudflare. The Worker looks up your token there and tells the app whether to show reviewer controls.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| GitHub App | [App registration](https://github.com/settings/apps) → General. Set the callback to `https://berea-redactie.jj974.workers.dev/api/callback`. Copy `CLIENT_ID` and generate `CLIENT_SECRET` there. Check [repository installation](https://github.com/settings/installations). |
| Worker settings | [Worker](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → Variables and Secrets. Set `ORIGIN` to `https://berea-redactie.jj974.workers.dev`, `CLIENT_ID`, secret `CLIENT_SECRET`, and comma-separated numeric `EDITOR_IDS`. Reviewers also need their ID in `REVIEWER_IDS`. |
| Generated at login | The Worker creates `state`, a one-time verifier and challenge, and `__Host-login` for 10 minutes. GitHub returns a code and then a user token. The `EDITORS` binding in [`wrangler.jsonc`](../wrangler.jsonc) keeps the token server-side. The secure `__Host-berea` cookie holds the session key for up to eight hours. |

| Where the code runs | File and entry point |
| --- | --- |
| Buttons and session | [`src/review.html`](../src/review.html#L55) and [`src/redactie.html`](../src/redactie.html#L11) start login. [`src/review-component.ts`](../src/review-component.ts#L172) `Review.sync()` calls [`src/publication.ts`](../src/publication.ts#L13) `api()`. `Review.setEditor()` updates the screen. |
| Worker routes | [`worker/index.js`](../worker/index.js#L33) `login()`, `approved()` and `callback()` handle sign-in. [`worker/index.js`](../worker/index.js#L83) `route()` checks the origin and account. [`worker/index.js`](../worker/index.js#L165) `Editor.fetch()` reads the session and calls [`worker/redactie.js`](../worker/redactie.js#L8) `deskAccess()`. |

**Afmelden** calls [`src/review-component.ts`](../src/review-component.ts#L154) `Review.logout()` → `POST /api/logout`. The Worker deletes that session and clears its cookie. A local editor ID in `sessionStorage` only helps the interface recognise who queued an offline proposal.

<a id="step-4"></a>

## 4. Save a proposal

**Bewaar** saves locally. **Bewaar en publiceer** saves locally first and queues the proposal for a public GitHub issue. A deletion follows the same route.

```mermaid
sequenceDiagram
    participant E as Contributor
    participant A as App on device
    participant L as Device storage
    participant W as Cloudflare Worker
    E->>A: Save the change
    A->>A: Check the edit and prepare a draft
    alt Signed in on the editor site
        A->>L: Save who made the edit and give it a unique ID
        A-->>E: Show waiting proposal
        opt Online
            A->>W: Check who is signed in
            W-->>A: Confirm account or request sign-in
        end
    else Signed out or on Pages
        A->>L: Save a local draft
    end
```

**What does “waiting” mean?** The **queue** is a to-do list saved in this browser. The **editor ID** tells Berea which account can send the item. The **request ID** identifies that particular submission, even if the device has to try again. GitHub assigns a public issue number only after it accepts the proposal.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Draft location | [`src/review-component.ts`](../src/review-component.ts#L6) `prefix` includes `location.pathname`. `draftKey()` adds the study path, line and original block. The browser separates sites by origin. Drafts live in `localStorage` and stay out of reading backups. |
| Identity | The app creates a fresh `requestId` with `crypto.randomUUID()` for a signed-in submission and saves the numeric `editor` ID. The Worker checks `__Host-berea` using the sign-in settings in [step 3](#step-3). |

| Where the code runs | File and entry point |
| --- | --- |
| Button and queue | [`src/review.html`](../src/review.html#L40) → [`src/review-component.ts`](../src/review-component.ts#L260) `Review.save()` → `Review.queue()`. Storage failure leaves the editor open with an error. |
| Send when online | [`src/review-component.ts`](../src/review-component.ts#L172) `Review.sync()` calls [`src/publication.ts`](../src/publication.ts#L9) `pendingFor()`. The pending item must match the signed-in ID, have a request ID and lack an issue number. |

An offline proposal waits for the editor app to run online again. A draft saved while signed out needs an explicit **Openbaar publiceren** after login.

<a id="step-5"></a>

## 5. Create the public GitHub issue

For a signed-in editor, saving and sending feel like one action. Follow this diagram to see when the proposal actually leaves the device. The Worker handles the editor request inside a Durable Object, Cloudflare's persistent storage for one account.

```mermaid
sequenceDiagram
    participant A as App on device
    participant W as Cloudflare Worker
    participant D as Cloudflare storage
    participant F as Editor files
    participant I as GitHub Issues
    participant L as Device storage
    A->>W: Send the saved proposal to /api/issues
    W->>D: Check the sign-in and look for this request
    alt This submission already has a number
        D-->>W: Return the previous number
    else First submission
        W->>F: Open the study list and page currently online
        F-->>W: Original page and study title
        W->>W: Check the file, paragraph, line and formatting
        W->>D: Reserve this submission to prevent duplicate issues
        W->>I: Create public issue with old and new text
        I-->>W: Issue number 69
        W->>D: Remember number 69 for this request
    end
    W-->>A: Return the issue number
    A->>L: Record the number beside the local draft
```

**What does the Worker check?** The **deployed catalogue** is the list of studies currently available on the editor site. The Worker opens the listed file and checks that the original paragraph occurs exactly once, on the expected line. It also checks the proposed formatting. If two tabs try to send the same request, only one can reserve its request ID and contact GitHub. Once the number is saved, a retry can return **#69** again.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Editor access | `__Host-berea` resolves to the user token in `EDITORS`. [GitHub App](https://github.com/settings/apps) → **Issues → Read and write**. Enable [Issues](https://github.com/johan974/b-onderwijs-app/settings) and check the editor can create one. `repository` in https://github.com/johan974/b-onderwijs-app selects `johan974/b-onderwijs-app`. |
| Request and study | The app supplies `editor` and `requestId`. The Worker records `issue:<requestId>` per account. `ORIGIN` and the `ASSETS` binding from [`wrangler.jsonc`](../wrangler.jsonc) locate the deployed files. The request ID keeps a retry tied to one submission. |

| Where the code runs | File and entry point |
| --- | --- |
| Send from device | [`src/review-component.ts`](../src/review-component.ts#L172) `Review.sync()` → [`src/publication.ts`](../src/publication.ts#L23) `publish()` → `api('issues',draft)`. |
| Check and submit | [`worker/index.js`](../worker/index.js#L130) `proposal()` reads the original. [`src/review.ts`](../src/review.ts#L43) `issueFields()` builds the title and body. [`worker/index.js`](../worker/index.js#L225) `Editor.fetch()` claims the request, calls `github()` and records the result. |

**If the reply is lost**, check [open issues](https://github.com/johan974/b-onderwijs-app/issues) before editing and resending. A pending claim can return `409`. A saved number can be returned on a retry. If the original paragraph moved, reopen the current study and compare the text. Creating an issue leaves the repository files untouched.

<a id="step-6"></a>

## 6. Check Mijn voorstellen and send a local draft

Use the same browser and site where you saved the draft. The list comes from this device. Open the issue link for the current GitHub conversation and labels.

```mermaid
sequenceDiagram
    participant E as Contributor
    participant A as App on device
    participant L as Device storage
    participant W as Cloudflare Worker
    participant G as GitHub
    participant I as GitHub Issues
    E->>A: Open Mijn voorstellen
    A->>L: Find saved proposals for this site
    L-->>A: Saved items to display in the list
    alt Published through the editor
        E->>A: Open the link to issue 69
        A->>I: Open the issue in a new tab
    else Queued for a signed-in editor
        E->>A: Opnieuw controleren
        A->>W: Retry waiting items for this account
    else Local draft on the editor site
        E->>A: Sign in and choose Openbaar publiceren
        A->>W: Send the proposal as in step 5
    else Local draft on GitHub Pages
        E->>A: Choose Open GitHub-issue
        A->>G: Open a form with the proposal already filled in
        E->>I: Submit using GitHub directly
    end
```

**Why might a proposal be missing here?** **Mijn voorstellen** shows what this browser saved for the site you opened. A **local draft** lives on that device. A **queued proposal** is waiting to be sent or confirmed. **Gepubliceerd als #69** links to a public issue. On another device, you can find the public proposal by its number in [GitHub Issues](https://github.com/johan974/b-onderwijs-app/issues).

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Editor path | `__Host-berea` and the stored GitHub user token from [sign-in](#step-3) apply to the automatic route. `sessionStorage` holds the `editor` hint. `localStorage` holds any `number` returned by the Worker. |
| Pages path | `github` and `repository` are set in https://github.com/johan974/b-onderwijs-app. GitHub handles its own browser sign-in at [New issue](https://github.com/johan974/b-onderwijs-app/issues/new). This manual route has no Worker callback to record the issue number. |

| Where the code runs | File and entry point |
| --- | --- |
| Open and inspect | [`src/app.html`](../src/app.html#L67) → [`src/review-component.ts`](../src/review-component.ts#L258) `Review.openList()` and `open(null)`. [`src/review-component.ts`](../src/review-component.ts#L8) `loadDrafts()` restores the list at startup. [`src/review.html`](../src/review.html#L74) displays each available action. |
| Publish or remove | [`src/review-component.ts`](../src/review-component.ts#L277) `Review.queue()`, `sync()` and `remove()` handle submission and local deletion. [`src/review.ts`](../src/review.ts#L59) `issueLink()` fills in the GitHub form. |

**Verwijderen** removes the local record. The GitHub issue stays public. Editing a previously sent proposal and submitting again creates a fresh request. To close the old issue, use [step 7](#step-7).

<a id="step-7"></a>

## 7. Review the text and set the issue label

A reviewer opens **★ Redactie → Wijziging bekijken** and compares **Oud** with **Nieuw**. The label selects work for a future build. Adding it starts no deployment. A reviewer can inspect any open issue. Only a structured proposal can receive approval through the desk.

```mermaid
sequenceDiagram
    participant R as Reviewer
    participant A as App on device
    participant W as Cloudflare Worker
    participant I as GitHub Issues
    participant O as Shared approvals
    R->>A: Open Redactie
    A->>W: Ask for the first page of proposals
    W->>I: Read open issues
    W->>W: Calculate a fingerprint of each proposal
    W->>O: Find which versions reviewers approved
    W-->>A: Text, labels and approval state
    R->>A: Choose Label toevoegen
    A->>W: Send the issue number and fingerprint
    W->>I: Read the current issue again
    alt Same open proposal and same text
        W->>O: Clear any previous approval
        W->>I: Add ready-for-preview
        I-->>W: Confirm the label
        W->>O: Remember exactly which text was approved
        W-->>A: Show the approved label
    else Text changed
        W-->>A: Refresh and review again
    end
```

**What did I approve?** A **label** is a tag on a GitHub issue. A **hash** is a way to compare the issue number, title and full description with the version you saw. For example, if the author changes one word after your approval, the new hash differs. GitHub can still show the label, but Redactie asks you to review the changed text before starting the build.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Reviewer | `__Host-berea` → account in both `EDITOR_IDS` and `REVIEWER_IDS` at [Worker settings](https://dash.cloudflare.com/?to=/:account/workers-and-pages). The stored user token needs [Issues read and write](https://github.com/settings/apps) and permission to manage these issues in [repository access](https://github.com/johan974/b-onderwijs-app/settings/access). |
| Selection | [Labels](https://github.com/johan974/b-onderwijs-app/labels) → `ready-for-preview`, defined as `previewLabel` in [`src/review.ts`](../src/review.ts#L6). The shared `EDITORS` object named `approvals` holds `approval:<number>`. The Worker calculates a SHA-256 hash of the issue number, title and body. The hash is generated for each version of the text. |

| Where the code runs | File and entry point |
| --- | --- |
| Load the desk | [`src/redactie.html`](../src/redactie.html#L104) → [`src/redactie-component.ts`](../src/redactie-component.ts#L86) `Redactie.refreshIssues()` → [`src/redactie.ts`](../src/redactie.ts#L68) `listIssues()` → [`worker/redactie.js`](../worker/redactie.js#L44) `list()`. [`src/review.ts`](../src/review.ts#L18) `parseIssue()` recognises a proposal and `issueHash()` identifies its text. |
| Change the issue | [`src/redactie-component.ts`](../src/redactie-component.ts#L95) `Redactie.change()` → [`src/redactie.ts`](../src/redactie.ts#L74) `changeIssue()` → [`worker/redactie.js`](../worker/redactie.js#L104) `desk()`. [`worker/index.js`](../worker/index.js#L177) `Editor.fetch()` stores or deletes approval. |

**Label verwijderen** clears approval and removes the label. **Issue sluiten → Ja, issue sluiten** clears approval and closes the issue. Both actions leave an existing PR intact. If someone edits a labelled issue, remove the label, review the new text and add it again in Redactie. The workflow checks the exact text submitted for the build. A later issue edit cannot rewrite a commit already created.

<a id="step-8"></a>

## 8. Select issues and start the test build

**Testversie bouwen** shows all selected issues. **Testversie starten** starts GitHub Actions. A batch can include proposals from several pages of Redactie. The app reads status from `GET /api/redactie/preview`. If the check fails, the build button stays disabled.

```mermaid
sequenceDiagram
    participant R as Reviewer
    participant A as App on device
    participant W as Cloudflare Worker
    participant I as GitHub Issues
    participant O as Shared approvals
    participant H as GitHub Actions
    R->>A: Testversie bouwen
    A->>W: Request the selected issues
    W->>I: Read all open labelled proposals
    W->>O: Check that the approved text still matches
    W-->>A: Return the issues and their fingerprints
    A-->>R: Show the complete selection
    R->>A: Testversie starten
    A->>W: Request a test build for this selection
    W->>I: Read the selection again
    W->>O: Verify approvals and compare with confirmation
    W->>H: Check whether a build is already under way
    alt Free and unchanged
        W->>O: Reserve the start for 30 seconds
        W->>H: Start the review instructions in review.yml on master
        H-->>W: Request accepted, with a tracking number if available
        W-->>A: Show where to follow the build
    else Busy or changed
        W-->>A: Wait or refresh the selection
    end
```

**What starts when I confirm?** A **build** turns the selected corrections into a testable copy of the app. A **workflow** is GitHub's list of instructions for doing that. A **run** is one attempt, with its own number and progress log. The 30-second reservation stops a second start while GitHub is still adding the first run to the list. If the run takes five minutes, the app continues to check its status throughout those five minutes.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Access | The [reviewer session](#step-7) supplies the GitHub App user token. Set **Actions → Read and write** and **Issues → Read and write** in [GitHub App permissions](https://github.com/settings/apps). The reviewer needs repository write access for dispatch. |
| Batch | [`src/review.ts`](../src/review.ts#L10) sets `batchLimit` to 20. [`worker/redactie.js`](../worker/redactie.js#L66) sets `review.yml` and `master`. `expected_issues` is a generated list of `number:hash` pairs. [Workflow input](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml) is filled by the Worker. |
| Busy state | The shared `EDITORS` object stores `previewAfter` for 30 seconds. Redactie checks again every 15 seconds while active. [`.github/workflows/review.yml`](../.github/workflows/review.yml#L15) serialises runs in the `ready-for-preview` concurrency group. |

| Where the code runs | File and entry point |
| --- | --- |
| Buttons and API | [`src/redactie.html`](../src/redactie.html#L84) → [`src/redactie-component.ts`](../src/redactie-component.ts#L106) `Redactie.checkSelection()` and `build()`. [`src/redactie.ts`](../src/redactie.ts#L78) `selectedIssues()`, `startPreview()` and `activePreview()` call the API. |
| Server checks | [`worker/redactie.js`](../worker/redactie.js#L78) `startPreview()` calls `list()` and `activePreview()`. [`worker/index.js`](../worker/index.js#L168) `Editor.fetch()` reserves the start across reviewers. [`src/redactie-component.ts`](../src/redactie-component.ts#L55) schedules the next status request to `GET /api/redactie/preview`. |

**Bouw op GitHub volgen** opens [the review workflow](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml). Acceptance means GitHub received the request. The branch and PR are created in the next step. The Worker uses the reviewer's token to request the run. From step 9 onward the jobs use GitHub's own temporary job credentials.

<a id="step-9"></a>

## 9. Create the branch and draft PR

The review script edits the files on a GitHub Actions runner. The draft PR shows the proposed file changes for review.

```mermaid
sequenceDiagram
    participant H as GitHub Actions
    participant I as GitHub Issues
    participant C as GitHub repository
    participant T as Review script
    participant Q as Pull request
    H->>C: Copy master and install the tools it needs
    H->>T: Pass in the approved issues and fingerprints
    T->>I: List labelled open issues and read their current text
    T->>Q: Look for an open review PR containing these numbers
    T->>C: Check that master has stayed the same
    T->>T: Check approved text, formatting and Bible references
    alt Every proposal passes
        T->>T: Apply corrections on a new branch and check verses
        T->>T: Run the tests
        T->>C: Commit and push feature/review-69
        T->>Q: Open a draft PR to master with Closes 69
        T-->>H: Return the exact version ID for testing
    else Selection, source or tests fail
        T-->>H: Stop and identify the problem
    end
```

**What does GitHub create for issue #69?** A **branch** is a separate line of work. Here, `feature/review-69` starts from the published source on `master`. A **commit** records a set of changes. Its **SHA** is the ID of that exact version. A **draft pull request (PR)** lets you compare the branch with `master` while you test it. The line `Closes #69` asks GitHub to close the issue when the PR merges into the default branch.

**Who does the work?** A **runner** is the temporary computer GitHub provides for a job. It **checks out** a copy of the files, installs the libraries they need and runs the script. **Push** means sending the saved commits back to the GitHub repository.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Runner token | [`.github/workflows/review.yml`](../.github/workflows/review.yml#L19) job `prepare` requests `contents: write`, `issues: read` and `pull-requests: write`. GitHub supplies `GITHUB_TOKEN`. The script step maps `github.token` to `GH_TOKEN` for `gh` and Git. Enable PR creation in [Actions settings](https://github.com/johan974/b-onderwijs-app/settings/actions). |
| Inputs and outputs | [`.github/workflows/review.yml`](../.github/workflows/review.yml#L44) maps `expected_issues` to `EXPECTED_REVIEW_ISSUES`. GitHub supplies `GITHUB_OUTPUT` and `GITHUB_STEP_SUMMARY`. The script writes `sha` and the PR link. Job `preview` passes `preview_sha` to Pages. |

| Where the code runs | File and entry point |
| --- | --- |
| Workflow entry | [`.github/workflows/review.yml`](../.github/workflows/review.yml#L49) → `prepare` → `node tools/review.mjs --ready-for-preview --pr` → [`tools/review.mjs`](../tools/review.mjs#L112) `review()`. The bot name and email are set in this step. |
| Verify and apply | [`tools/review.mjs`](../tools/review.mjs#L85) `selectedIssues()` and `previewIds()` reject overlap. `approvedHashes()` and `approvedChange()` check the input against the issue snapshot. [`tools/review.mjs`](../tools/review.mjs#L33) `applyIssues()` and `checkParagraph()` check and replace each unique original block. |
| Validate and create PR | [`tools/review.mjs`](../tools/review.mjs#L165) `review()` drops `GH_TOKEN` from the verse, catalogue and test subprocesses. [`tools/hsv.mjs`](../tools/hsv.mjs#L101) `changedPages()` and `complete()` supply missing HSV verses. [`tools/catalogus.mjs`](../tools/catalogus.mjs#L77) `readCatalog()` validates studies. [`tools/review.mjs`](../tools/review.mjs#L175) pushes and runs `gh pr create --draft`. |

**Where the approval is checked.** Redactie compares the saved hash in Cloudflare. Actions compares the issue with the supplied workflow input and applies that same snapshot. A person dispatching the workflow directly supplies that input themselves. Use Redactie for the approval path.

The bot pushes before asking GitHub to create the PR. If PR creation fails, check [branches](https://github.com/johan974/b-onderwijs-app/branches) and [PRs](https://github.com/johan974/b-onderwijs-app/pulls) before retrying. The push uses the job token, so the review workflow calls Pages itself for the exact commit.

<a id="step-10"></a>

## 10. Build and deploy the shared test site

There is one shared test address. The Pages workflow assembles the production reader and the test reader into one deployment. The shared preview can change again if somebody pushes another branch.

```mermaid
sequenceDiagram
    participant H as GitHub Actions
    participant C as GitHub repository
    participant K as Build tools
    participant P as GitHub Pages
    participant V as Preview browser
    H->>C: Get the exact version saved for review
    H->>K: Install the tools, run tests and build the preview
    K-->>H: Save the test files in dist2
    H->>C: Copy master into a folder named stable
    H->>K: Build the published reader separately
    K-->>H: Reader files for the main address
    H->>K: Combine the sites and update the test app settings
    H->>P: Upload both versions together and put them online
    P-->>H: Deployment succeeded
    H->>H: Record which test version went online
    V->>P: Open the shared test address
    P-->>V: Proposed version
```

**Why build twice?** Readers still need the published studies while you try the correction. GitHub prepares one copy from `master` for the main address and one from the review commit for `/test/`. A **build** produces the files. A **deployment** makes them available at the website address.

**What gets uploaded?** An **artifact** is a bundle of files that one job passes to another. This Pages bundle holds both copies. Each has a **manifest**, a small file that tells the browser which name, icon and starting address to use. The test app has a different name so you can recognise it on your phone.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Workflow inputs | [`.github/workflows/review.yml`](../.github/workflows/review.yml#L52) `preview` calls [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L22) with `preview_sha`. `OUTPUT_DIR=dist2` for a preview. `GITHUB_ACTIONS` lets the catalogue script record the checked-out Git revision. `onderwijs-pages` queues deployments to the shared site. |
| Pages access | GitHub issues `GITHUB_TOKEN` to each job. The build reads contents. The deploy job has `pages: write` and `id-token: write` to request a short-lived identity token (OIDC). [Pages](https://github.com/johan974/b-onderwijs-app/settings/pages) → GitHub Actions and [Environments](https://github.com/johan974/b-onderwijs-app/settings/environments) → `github-pages` allow the caller's branch. |

| Where the code runs | File and entry point |
| --- | --- |
| Build and package | [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L79) → [`package.json`](../package.json#L11) → [`tools/catalogus.mjs`](../tools/catalogus.mjs#L77) `readCatalog()` and `publish()`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L100) checks out `master` separately. [`tools/pages.mjs`](../tools/pages.mjs#L7) `assemble()` copies both builds to `site/` and `site/test/`. |
| Deploy and record proof | [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L119) job `deploy` calls `actions/deploy-pages`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L136) names the proof step `Testversie <SHA>` for a review with no pending HSV additions. `SITE` comes from `steps.pages.outputs.page_url`. GitHub writes the links to `GITHUB_STEP_SUMMARY`. |

Open [the test site](https://johan974.github.io/b-onderwijs-app/test/) and [its catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json). Compare `revision` with the draft PR's latest commit. The automated preview already handled HSV during preparation. This path leaves the production Worker on its current deployment.

<a id="step-11"></a>

## 11. Rebuild after a branch push and handle missing verses

Use this path when a maintainer updates the review branch, for example after bringing it up to date with `master`. A push to another feature branch can also replace the shared test site.

```mermaid
sequenceDiagram
    participant M as Maintainer
    participant C as GitHub repository
    participant H as GitHub Actions
    participant X as Verse source
    participant Q as Pull request
    participant P as GitHub Pages
    M->>C: Send saved changes to GitHub
    C->>H: Start build.yml and use the steps in pages.yml
    H->>C: Read changed studies and verse data
    opt Missing HSV references
        H->>X: Request the required chapters
        X-->>H: Verse text
        H->>H: Test and save the updated verse file for the next job
    end
    H->>P: Build the site and put it online
    opt Verse file changed
        H->>H: Start hsv.yml and collect the saved verse file
        H->>C: Save the verses on their own branch
        H->>Q: Ask to add the verses to the original branch
        M->>Q: Check the text and merge if correct
        Q->>C: GitHub rebuilds the updated branch
    end
```

**Why a second PR?** **HSV** stands for *Herziene Statenvertaling*, a Dutch Bible translation. If a changed study refers to a verse missing from Berea's local verse file, the build can fetch it for the test site. A second PR lets someone check the downloaded wording and save it in the repository. For a correction on `feature/review-69`, merge that verse PR into `feature/review-69` first. The next build can then verify the saved verses.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Push and comparison | [`.github/workflows/build.yml`](../.github/workflows/build.yml#L4) handles branch pushes. GitHub supplies `GITHUB_REF` and `github.event.before`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L51) sets `BEFORE` to the preceding commit on `master` or the common ancestor with `master` on a feature branch. If unavailable, it scans all studies. |
| Verse source and output | [`tools/hsv.mjs`](../tools/hsv.mjs#L12) selects the public chapter source. No verse API secret is configured. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L62) writes `changed` to `GITHUB_OUTPUT`. `hsv` passes the result to `build.yml`. The `hsv` file artifact lasts one day. |
| Bot access | [`.github/workflows/build.yml`](../.github/workflows/build.yml#L18) and [`.github/workflows/hsv.yml`](../.github/workflows/hsv.yml#L12) give the verse job `contents: write` and `pull-requests: write`. GitHub maps `github.token` to `GH_TOKEN`. `GITHUB_RUN_ID` and `GITHUB_RUN_ATTEMPT` name `feature/hsv-<run>-<attempt>`. `GITHUB_REF_NAME` selects the target branch. Enable [PR creation](https://github.com/johan974/b-onderwijs-app/settings/actions). |

| Where the code runs | File and entry point |
| --- | --- |
| Detect missing verses | [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L48) runs `npm run hsv -- --changed` or `npm run hsv`. [`tools/hsv.mjs`](../tools/hsv.mjs#L101) `changedPages()`, `complete()`, `download()` and `parseChapter()` update `public/inhoud/hsv.json`. |
| Offer the fix | [`.github/workflows/hsv.yml`](../.github/workflows/hsv.yml#L63) job `aanvullen` copies the checked artifact and opens a PR only for an actual change. A manual [Run workflow](https://github.com/johan974/b-onderwijs-app/actions/workflows/hsv.yml) on a branch runs the verse fetch, catalogue check and tests itself. |

**Why can the preview show the verses while Publiceer stays disabled?** A push build can include a corrected verse file in its output before the file has been committed. That run lacks the `Testversie <SHA>` proof step. Check the verse PR, merge the verified additions into the review branch and wait for its next successful push build. The proof records the automated check. The reviewer still checks the wording.

<a id="step-12"></a>

## 12. Test the changes and check whether Publiceer can be used

Open **Testversie bekijken** and read the changed study. Then use **Vernieuwen** in Redactie. The Worker compares the deployed version, PR and build evidence. You decide whether the wording is right.

```mermaid
sequenceDiagram
    participant R as Reviewer
    participant A as App on device
    participant V as Preview browser
    participant P as GitHub Pages
    participant W as Cloudflare Worker
    participant G as GitHub
    participant O as Shared approvals
    participant H as GitHub Actions
    R->>V: Open the shared test version
    V->>P: Request the changed study
    P-->>V: Show the study for human review
    R->>A: Return to Redactie and refresh
    A->>W: GET /api/redactie/preview
    W->>H: Check whether a test build is running
    W->>O: Check whether someone just requested a build
    W-->>A: Active or available
    opt No build is starting or running
        A->>W: GET /api/redactie/publication
        W->>G: Read proposed changes, permissions and test results
        W->>P: Read the public list of studies on the test site
        P-->>W: Version ID currently online
        W->>H: Find proof that GitHub published this exact version
        W->>G: Check both branches and GitHub rules
        W-->>A: Ready with PR details or reason to stop
    end
    A-->>R: Enable Publiceer only when all checks pass
```

**What exactly is being compared?** The PR's **base** is the version of `master` it would change. Its **head** is the latest saved version of the proposed correction. The test site's **revision** tells you which version is actually online. The Worker compares these IDs with GitHub's record of the deployment. For example, if you tested issue #69 and somebody later deployed #70, the Worker can see that the shared address now shows a different version.

**What is a job?** One run contains several jobs, each with a task such as building or deploying. A job contains individual **steps**. The Worker looks for the successful step named `Testversie` followed by the exact commit ID. You still need to read the corrected study yourself.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Reviewer and repository | [Worker reviewer lists](#step-7) and the GitHub App user token. In [GitHub App permissions](https://github.com/settings/apps) check **Metadata**, **Contents**, **Pull requests**, **Actions**, **Checks** and **Commit statuses** for read access. The publish path also needs the write permissions in [step 13](#step-13). |
| Test address | `testSite` in [`src/review.ts`](../src/review.ts#L4) derives [the test catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json) from `repository`. The Worker reads `revision` directly with a cache-busting query. The Worker uses a public request for this file. |

| Where the code runs | File and entry point |
| --- | --- |
| Screen and request | [`src/redactie.html`](../src/redactie.html#L69) and [`src/redactie-component.ts`](../src/redactie-component.ts#L35) use `canBuild`, `publication` and `target`. [`src/redactie.ts`](../src/redactie.ts#L101) `publicationStatus()` calls [`worker/redactie.js`](../worker/redactie.js#L108) `desk()`. |
| Decision | [`worker/publiceren.js`](../worker/publiceren.js#L69) `candidate()` uses `graph()`, `read()`, [`worker/publiceren.js`](../worker/publiceren.js#L42) `liveRevision()` and `gitBlock()`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L136) creates the deployment evidence used in this decision. |

**What has to match?**

1. GitHub must report the reviewer as `WRITE`, `MAINTAIN` or `ADMIN`. The Worker looks for a same-repository GitHub Actions bot PR from `feature/review-<numbers>` to `master`. It stops if there are more than 100 open PRs to inspect.
2. The latest commit on that PR must equal the live test revision. For the original `review.yml` run, its starting commit must still equal the PR base. For a subsequent matching `build.yml` push, the branch must be ahead of the base with zero commits behind.
3. The run, `preview / deploy` or `pages / deploy` job, and `Testversie <SHA>` step must all have succeeded. A green run for another commit is insufficient.
4. GitHub must report the PR mergeable, with any reported checks successful and no requested changes. A draft can proceed to the ready step. A ready PR must clear GitHub's review requirements and have a clean merge status.

If another branch replaced the shared preview, check [Actions](https://github.com/johan974/b-onderwijs-app/actions) and the [open PRs](https://github.com/johan974/b-onderwijs-app/pulls). Test the current review commit again before confirming. Publication checks the PR and deployment. The label selection belongs to the earlier preparation step.

<a id="step-13"></a>

## 13. Confirm publication and merge the PR

Choose **Publiceer**. Read the branch name, short commit ID and **Wijzigingen controleren** link. Choose **Ja, publiceer** only for the version you reviewed.

```mermaid
sequenceDiagram
    participant R as Reviewer
    participant A as App on device
    participant W as Cloudflare Worker
    participant Q as Pull request
    participant G as GitHub
    participant I as GitHub Issues
    participant C as GitHub repository
    participant H as GitHub Actions
    R->>A: Publiceer
    A-->>R: Show what will be added to master
    R->>A: Ja, publiceer
    A->>W: Send the confirmed PR number and versions
    W->>W: Repeat step 12 and compare the confirmation
    opt PR is a draft and still matches
        W->>Q: Mark ready for review
        Q-->>W: Confirm which PR and version are ready
        W->>W: Repeat all checks after leaving draft
    end
    alt GitHub allows the same target
        W->>G: Ask GitHub to merge only the reviewed version
        G->>Q: Merge the PR into master
        G->>I: Close the issues listed in the PR
        G->>C: Update master
        C->>H: Start the production build
        G-->>W: Merge confirmed
        W-->>A: Show the merged PR number
    else Approval, checks or matching version required
        W-->>A: Stop and explain what needs attention
    end
```

**What does the confirmation do?** Taking a PR out of **draft** tells GitHub it is ready for formal review. A **merge** brings its changes into `master`. GitHub can require another person's approval or successful automated tests first. If someone pushes a new correction while the confirmation is open, the app asks you to check the new version before trying again.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Who can merge | The [reviewer session](#step-7) provides the user token. Set **Pull requests → Read and write** and **Contents → Read and write** in [GitHub App permissions](https://github.com/settings/apps). The user must have merge access. [Rulesets](https://github.com/johan974/b-onderwijs-app/settings/rules) and [merge commits](https://github.com/johan974/b-onderwijs-app/settings#merge-button-settings) still apply. |
| Confirmation | The app sends `number`, `sha`, `base` and `draft` from the last successful status check. GitHub supplies the internal PR `id`. The Worker sets `merge_method` to `merge` and includes the expected head `sha`. The merge uses the signed-in person's token, so the resulting push starts the production workflow. |

| Where the code runs | File and entry point |
| --- | --- |
| Confirm button | [`src/redactie.html`](../src/redactie.html#L85) opens confirmation. [`src/redactie.html`](../src/redactie.html#L29) → [`src/redactie-component.ts`](../src/redactie-component.ts#L130) `Redactie.publish()` → [`src/redactie.ts`](../src/redactie.ts#L116) `publishReview()` → [`worker/redactie.js`](../worker/redactie.js#L123) `desk()`. |
| Recheck and merge | [`worker/publiceren.js`](../worker/publiceren.js#L122) `publication()` calls `candidate()` before any change, uses [`worker/publiceren.js`](../worker/publiceren.js#L22) `markPullRequestReadyForReview` for a draft, then checks again. [`worker/publiceren.js`](../worker/publiceren.js#L144) calls `PUT /repos/{owner}/{repo}/pulls/{number}/merge`. [`tools/review.mjs`](../tools/review.mjs#L154) supplies the issue-closing lines. |

**If GitHub requires another approval**, the PR can be ready and still open. Complete the required review in [GitHub](https://github.com/johan974/b-onderwijs-app/pulls), choose **Vernieuwen** and verify the target again. After an uncertain response, check the PR and [production runs](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml?query=branch%3Amaster) before retrying. A merge confirmation tells you that the code reached `master`. Deployment follows.

<a id="step-14"></a>

## 14. Build and publish the production reader

Any successful merge that pushes to `master` follows this route. GitHub builds the production app once and retains a copy for Cloudflare. GitHub Actions also builds feature pushes, including an ordinary push to `feature/ops`. Those pushes follow the test route in [step 11](#step-11).

```mermaid
sequenceDiagram
    participant C as GitHub repository
    participant H as GitHub Actions
    participant K as Build tools
    participant P as GitHub Pages
    C->>H: Notify Actions that master changed
    H->>C: Copy the newly merged version
    H->>K: Install, check verses, test and build
    K-->>H: Put the finished app in the dist folder
    H->>H: Save a copy for the editor site
    H->>K: Use this version at both the main and test addresses
    K-->>H: Two copies, each with its own app settings
    H->>P: Upload both copies and put them online
    P-->>H: Pages deployment result
    opt GitHub Pages is live
        H->>H: Allow the Cloudflare job to start
    end
```

**When is the change live?** **Production** is the version people use for everyday reading. After the merge, GitHub prepares the new files in a folder called `dist`. GitHub Pages serves the production reader at the site's **root**, the main address. This deployment also puts production at `/test/`. The editor and installed copies catch up in the next two steps.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Production choice | [`.github/workflows/build.yml`](../.github/workflows/build.yml#L10) calls [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L29) with no `preview_sha`. `github.event_name=push` and `github.ref=refs/heads/master` select `OUTPUT_DIR=dist`. GitHub supplies `GITHUB_SHA` for this run. `GITHUB_ACTIONS` enables the catalogue revision stamp. |
| Pages credentials | Job `build` gets `contents: read`. Job `deploy` gets `pages: write` and `id-token: write` through [build.yml](../.github/workflows/build.yml) and [pages.yml](../.github/workflows/pages.yml). GitHub creates the job and identity tokens. [Pages settings](https://github.com/johan974/b-onderwijs-app/settings/pages) and [github-pages](https://github.com/johan974/b-onderwijs-app/settings/environments) control deployment. |

| Where the code runs | File and entry point |
| --- | --- |
| Build the reader | [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L22) runs `npm ci`, the [verse check](#step-11), `npm test` and `npm run build`. [`package.json`](../package.json#L10) invokes the catalogue and Angular builds. [`tools/catalogus.mjs`](../tools/catalogus.mjs#L141) `publish()` generates `sw.js`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L91) retains the `dist` artifact for seven days. |
| Deploy the reader | [`tools/pages.mjs`](../tools/pages.mjs#L31) calls `assemble()` with `dist/browser` for both addresses. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L115) packages `site/`. [`.github/workflows/pages.yml`](../.github/workflows/pages.yml#L132) deploys it to the `github-pages` environment. |

Check [the production catalogue](https://johan974.github.io/b-onderwijs-app/catalogus.json) for the new `master` SHA. A merge commit can have a different SHA from the tested PR head. The [test catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json) will also show production until the next preview. If HSV data changed, [step 11](#step-11) can also open a separate PR targeting `master`.

<a id="step-15"></a>

## 15. Deploy the editor and Worker on Cloudflare

The editor deployment downloads the same production files that the preceding Pages build produced. The Worker code comes from the same Git commit. This workflow deploys a Cloudflare Worker with Static Assets.

```mermaid
sequenceDiagram
    participant H as GitHub Actions
    participant C as GitHub repository
    participant Y as Cloudflare
    participant F as Editor files
    participant D as Cloudflare storage
    H->>C: Get the server code for this release
    H->>H: Download the reader files from this same build
    H->>C: Check which version is now on master
    C-->>H: Current commit
    H->>H: Check the account, version and required files
    alt Still current and complete
        H->>Y: Use Wrangler to send the editor and server code
        Y->>F: Make the editor files available through ASSETS
        Y->>D: Connect the Worker to saved sessions and approvals
        Y-->>H: Deployment result
    else A newer version exists or a file is missing
        H->>H: Stop and inspect the latest production run
    end
```

**What does Cloudflare receive?** **Wrangler** is the tool GitHub Actions uses to send the editor to Cloudflare. It sends the server program and the **static assets**, the ready-made files such as study pages, pictures and scripts. A **binding** gives the program a name for something it can use. `ASSETS` opens those files. `EDITORS` opens Cloudflare storage for sessions, submissions and approvals.

**Why check the commit again?** If a newer correction reached `master` while this job was waiting, the older job stops. This prevents it from replacing the newer editor with older files.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Cloudflare credentials | [GitHub environments](https://github.com/johan974/b-onderwijs-app/settings/environments) → `cloudflare-production`. Set variable `CLOUDFLARE_ACCOUNT_ID` from the [Cloudflare account](https://dash.cloudflare.com/) and secret `CLOUDFLARE_API_TOKEN` from [API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) with **Workers Scripts → Edit** on that account. Restrict the environment to `master`. |
| GitHub preflight | [`.github/workflows/build.yml`](../.github/workflows/build.yml#L26) grants `contents: read`. `GH_TOKEN` comes from `github.token`. `ACCOUNT_ID` comes from `vars.CLOUDFLARE_ACCOUNT_ID`. The shell reads `GITHUB_REPOSITORY` and `GITHUB_SHA` from GitHub and compares the current branch tip, `sw.js` and `catalogus.json`. |
| Worker runtime | [Worker settings](https://dash.cloudflare.com/?to=/:account/workers-and-pages) supply `ORIGIN`, `CLIENT_ID`, `CLIENT_SECRET`, `EDITOR_IDS` and optionally `REVIEWER_IDS` from [step 3](#step-3). `deploy --keep-vars` preserves configured variables. [`wrangler.jsonc`](../wrangler.jsonc) supplies `ASSETS`, `EDITORS`, the `Editor` class and migration `v1`. |

| Where the code runs | File and entry point |
| --- | --- |
| Deploy job | [`.github/workflows/build.yml`](../.github/workflows/build.yml#L41) downloads `dist`. [`.github/workflows/build.yml`](../.github/workflows/build.yml#L52) performs the preflight. [`.github/workflows/build.yml`](../.github/workflows/build.yml#L61) runs Wrangler with `apiToken` and `accountId` from the environment. |
| Serve requests | [`wrangler.jsonc`](../wrangler.jsonc#L11) routes `/` and `/api/*` to [`worker/index.js`](../worker/index.js#L83) `route()`. The Worker serves the home page through `ASSETS` and handles API requests. Static files use the asset binding. [`worker/index.js`](../worker/index.js#L151) `Editor.fetch()` uses the persistent storage. |

Compare [reader revision](https://johan974.github.io/b-onderwijs-app/catalogus.json) with [editor revision](https://berea-redactie.jj974.workers.dev/catalogus.json). If the reader changed and the editor still shows the previous commit, open the **cloudflare** job for the same [production run](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml?query=branch%3Amaster). A Pages deployment can succeed before a separate Worker deployment fails.

<a id="step-16"></a>

## 16. Receive the published change on an installed device

An installed app can keep showing the previous complete version while the browser downloads the next one.

```mermaid
sequenceDiagram
    participant U as Reader
    participant A as App on device
    participant S as Offline reader (sw.js)
    participant P as GitHub Pages
    participant L as Device storage
    U->>A: Reopen the reader online
    A->>S: Check for updated sw.js
    S->>P: Fetch the new sw.js and any changed files
    S->>S: Check every saved file against the new list
    alt Complete update
        S-->>A: New offline copy ready to use
        A-->>U: Er staat een update klaar
        U->>A: Nu bijwerken
        A->>L: Save reading position
        A->>S: Ask the new service worker to take over
        S->>S: Take over open windows and remove old copies
        S-->>A: The new service worker now handles this app
        A->>A: Reload with updated studies
    else Incomplete download
        S->>S: Remove the partial download and keep the old copy
    end
```

**What happens when I choose Nu bijwerken?** When you see **Er staat een update klaar**, the browser has finished preparing a second offline copy. Berea saves your reading position and asks the browser to start using the new `sw.js`. **Activation** means the new service worker takes over existing app windows. The old offline files are removed and the app reloads at your saved position.

**What if the connection drops?** Each offline file has a **checksum**, a value calculated from its contents. Berea checks each saved or downloaded file against the value supplied with the release. If a file is missing or different, the browser discards the incomplete update. You can keep reading the previous complete version and try again when online.

| Tokens, secrets and settings | Where they come from |
| --- | --- |
| Public downloads | The diagram follows a reader on [GitHub Pages](https://johan974.github.io/b-onderwijs-app/). The editor and test app follow the same steps against their own addresses. The cache downloads use `credentials: omit`. Editor API requests continue to use the [editor session](#step-3) separately. |
| Generated settings | [`tools/catalogus.mjs`](../tools/catalogus.mjs#L141) `publish()` embeds `version` and `files` in each `sw.js`. [`tools/offline.js`](../tools/offline.js#L2) uses the registration scope to separate caches. The browser manages the storage. [`src/installatie.ts`](../src/installatie.ts#L61) sets the hourly check while visible. |

| Where the code runs | File and entry point |
| --- | --- |
| Find the update | [`src/installatie.ts`](../src/installatie.ts#L34) `Installation.register()` listens for online, visibility and Worker changes. `check()` asks the browser for updates. [`tools/offline.js`](../tools/offline.js#L13) `prepare()` and `copyOrDownload()` reuse verified files or download them. |
| Activate the update | [`src/app.html`](../src/app.html#L76) → [`src/main.ts`](../src/main.ts#L329) `App.update()` → `save()` and the `bijwerken` message. [`tools/offline.js`](../tools/offline.js#L47) handles activation. [`src/installatie.ts`](../src/installatie.ts#L37) reloads an already controlled app. [`src/leesgegevens.ts`](../src/leesgegevens.ts#L65) `ReadingData.load()` restores the reading state. |

**Final check.** Open **Menu → Info** and compare the eight characters under **Versie** with the first eight characters of `revision` in the published catalogue. Open the corrected paragraph and check it again offline. If the device is behind, start with [device troubleshooting](ops.md#devices).
