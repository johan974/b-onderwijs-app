# Berea operations guide

Use this guide to set up the app, check a release, or find out why a change has stopped. The buttons have their Dutch names so you can match them to the screen.

[First checks](#1-first-checks) · [GitHub](#2-github-repository) · [GitHub App](#3-github-app) · [Cloudflare](#4-cloudflare) · [Project settings](#5-project-settings) · [Troubleshooting](#6-troubleshooting) · [Recovery](#7-recovery)

## 1. First checks

**Which site has the problem?** Open the affected address in a normal browser tab. Compare it with the installed app on the phone.

| Site | Open it | Expected behaviour |
| --- | --- | --- |
| Reader | [Production](https://johan974.github.io/b-onderwijs-app/) · [Catalogue](https://johan974.github.io/b-onderwijs-app/catalogus.json) | Published studies from `master`. No editor sign-in is needed. |
| Shared preview | [Test site](https://johan974.github.io/b-onderwijs-app/test/) · [Catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json) | The last version deployed to `/test/`. Every preview replaces this same site. A production release puts the production version here too. |
| Editor | [Cloudflare app](https://berea-redactie.jj974.workers.dev/) · [Catalogue](https://berea-redactie.jj974.workers.dev/catalogus.json) | Production studies, GitHub sign-in and the star for **Redactie**. Preview builds leave this site on production. |
| Editor API | [Session](https://berea-redactie.jj974.workers.dev/api/session) | In the same browser as the editor, expect `401` when signed out. A valid session returns your numeric ID. A reviewer also gets `reviewer: true`. |

**Which version is running?** Open **Menu → Info**. The revision is the Git commit ID, also called the SHA. Check the revision before clearing browser data or starting another build.

1. Open [the latest production runs](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml?query=branch%3Amaster). Note the latest successful `master` commit. Inspect the first failed step if a newer run is red.
2. Open the catalogue links above. Search for `"revision"`. After a successful production deployment, the reader and editor should have the same `master` revision. During review, the test revision should match the latest commit of the PR you are checking.
3. If both catalogues are correct but one phone shows old text, go to [the device checks](#devices). If the two production revisions differ, go to [the deployment checks](#deployments).

This read-only PowerShell check prints the current public revisions. It uses no sign-in token. You can also use the catalogue links on a phone.

```powershell
$sites = [ordered]@{
  Reader = 'https://johan974.github.io/b-onderwijs-app/'
  Test   = 'https://johan974.github.io/b-onderwijs-app/test/'
  Editor = 'https://berea-redactie.jj974.workers.dev/'
}
foreach ($site in $sites.GetEnumerator()) {
  try {
    $url = $site.Value + 'catalogus.json?check=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $catalog = Invoke-RestMethod -Uri $url -TimeoutSec 15 -ErrorAction Stop
    [pscustomobject]@{ Site=$site.Key; Commit=$catalog.revision; Translation=$catalog.translation }
  } catch {
    Write-Warning ($site.Key + ' - ' + $_.Exception.Message)
  }
}
```

### What was verified

The public GitHub API reported `master` as the default branch, Issues and Pages enabled, and the [preview label](https://github.com/johan974/b-onderwijs-app/issues?q=is%3Aissue%20is%3Aopen%20label%3Aready-for-preview) present. The three public catalogues returned `b06da37b89…` and `HSV` when this guide was written. These are historical observations. Use the latest run for today's expected revision.

The tables distinguish **source settings**, **observed rules** and **recommended dashboard settings**. Private GitHub App settings, deployment credentials and Cloudflare secrets need checking by an administrator. A successful public page alone cannot establish that editors can sign in or merge.

### Where to configure each connection

| Connection | Where the values belong | What to check |
| --- | --- | --- |
| Cloudflare signs an editor in through GitHub | [GitHub App registration](https://github.com/settings/apps) and [Worker settings](https://dash.cloudflare.com/) | The client ID and secret belong to the same app. The callback matches the Worker origin. |
| A person can open issues or use Redactie | [Installed GitHub Apps](https://github.com/settings/installations), [repository access](https://github.com/johan974/b-onderwijs-app/settings/access) and Worker access lists | The installation, signed-in user and Worker all allow the intended action. |
| GitHub Actions creates a review branch or deploys Pages | [Actions settings](https://github.com/johan974/b-onderwijs-app/settings/actions) and [environments](https://github.com/johan974/b-onderwijs-app/settings/environments) | The workflow uses a temporary GitHub token. The production environment controls where Cloudflare credentials are available. |
| GitHub Actions deploys the editor | [Cloudflare account](https://dash.cloudflare.com/) and [GitHub environment](https://github.com/johan974/b-onderwijs-app/settings/environments) | GitHub needs one account variable and one deployment secret in `cloudflare-production`. |
| The editor calls GitHub after sign-in | [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **berea-redactie → Settings → Variables and Secrets** | Four required runtime values and one optional reviewer list. These stay on Cloudflare. |

**Keep credentials out of Git.** Use the dashboard's private fields or Wrangler's interactive prompts. When sending an error report, include the job, step, commit, HTTP status and time. Omit cookies, access tokens, authorisation codes, callback query strings, secret values and unredacted network exports.

## 2. GitHub repository

Start at [johan974/b-onderwijs-app](https://github.com/johan974/b-onderwijs-app). The settings links require repository administration rights. If a link returns 404, sign in with the owner account and open **Settings** from the repository. An organisation policy can lock a setting.

### Repository, branches and labels

| Where | Good setting | Wrong value or symptom → fix |
| --- | --- | --- |
| [Repository → Settings → General](https://github.com/johan974/b-onderwijs-app/settings) | Default branch `master`. Enable **Issues**. This implementation uses a public project site and public issues. | The workflow is missing, new issues fail or the branch targets the wrong base. Check the default branch, Issues and [the repository constant](../src/review.ts) together. |
| [Settings → Collaborators](https://github.com/johan974/b-onderwijs-app/settings/access) | Limit write access to trusted maintainers. Publishing accepts GitHub `WRITE`, `MAINTAIN` or `ADMIN` plus both Worker lists. | A reviewer can sign in but cannot start Actions or publish. Check the user's access and the App installation separately. Grant only the role needed. |
| [Issues → Labels](https://github.com/johan974/b-onderwijs-app/labels) | Create `ready-for-preview` exactly. Colour and description are optional. Example description: “Reviewed for the next preview”. | A missing or renamed label breaks selection. Restore the exact spelling. Use **Label toevoegen** in Redactie to record approval. Creating the label in GitHub does not approve any issue. |
| [Settings → General → Pull Requests](https://github.com/johan974/b-onderwijs-app/settings#merge-button-settings) | Enable **Allow merge commits**. The Worker sends `merge_method: merge`. | Squash-only, rebase-only or linear-history-only rules can prevent **Publiceer**. Use an allowed GitHub merge method manually or review a coordinated code and policy change. |
| [Settings → Rules → Rulesets](https://github.com/johan974/b-onderwijs-app/settings/rules) | Active rule targeting `master`. Require a PR, block force pushes and deletion. Check exemptions and any required reviews, checks or merge queue. | A direct push fails when a PR is required. Push a trusted feature branch and open a PR. If a valid merge is blocked, satisfy the rule shown on the PR. |
| [Settings → Branches](https://github.com/johan974/b-onderwijs-app/settings/branches) | Check older branch protection rules as well as rulesets. Allow the automation to create `feature/review-*` and `feature/hsv-*` branches. | If creating a branch fails, inspect the rule target and token permissions. Keep protection on `master`. |

**Observed on `master`:** [active rules](https://api.github.com/repos/johan974/b-onderwijs-app/rules/branches/master) from [ruleset 30719372](https://github.com/johan974/b-onderwijs-app/rules/30719372) require a PR, block deletion and force pushes, require **0** approvals and have **Dismiss stale approvals** off. A PR is required even with zero approvals. A local commit alone starts no workflow.

**Recommended for two-person review:** require one approval and dismiss stale approvals after new commits, as described in the [README](../README.md). A second eligible person must then approve. If you are the only maintainer, decide who can provide that approval before activating this stricter rule. Review the bypass list separately.

### Actions, Pages and environments

| Where | Good setting | Wrong value or symptom → fix |
| --- | --- | --- |
| [Actions → General](https://github.com/johan974/b-onderwijs-app/settings/actions) | Enable Actions. The allowed actions policy must permit the checked-in actions, including GitHub Pages and Cloudflare Wrangler. Keep default token access restricted. | A run fails before its first command with “action is not allowed”. Check the exact action and pinned version against the repository and organisation policy. |
| [Actions → General → Workflow permissions](https://github.com/johan974/b-onderwijs-app/settings/actions) | Turn on **Allow GitHub Actions to create and approve pull requests**. The jobs request their own limited permissions in YAML. | The branch exists but draft creation fails. Save this setting or ask the organisation owner to allow it. Inspect the existing branch before starting another run. |
| [Pages → Build and deployment](https://github.com/johan974/b-onderwijs-app/settings/pages) | **Source → GitHub Actions**. Use the project URL shown above. Leave **Custom domain** empty for this layout. | Publishing from a branch can show source files or a 404. Restore the Actions source and check the Pages deployment log. A different domain also requires changing how the Worker finds the test site. |
| [Environments → github-pages](https://github.com/johan974/b-onderwijs-app/settings/environments) | Allow `master` for production and automated review runs. Allow only trusted preview branches for normal pushes. `feature/*` covers `feature/review-69-70-71`. Add a precise rule for an approved branch with more path segments. | “Branch is not allowed to deploy” means the triggering ref is excluded. Check which workflow ran. `review.yml` runs on `master` even though it deploys a review SHA. A later push runs on the feature branch. |
| [Environments → cloudflare-production](https://github.com/johan974/b-onderwijs-app/settings/environments) | Create that exact environment. Under **Deployment branches and tags**, use **Selected branches and tags** with a **Branch** rule for `master` only. Leave required environment reviewers off for automatic deployment, or nominate someone to release waiting jobs. | The job waits for approval, is refused or cannot access its values. Check the environment name, branch rule and deployment approval. Never grant preview branches this deployment token. |
| [Actions → Workflows](https://github.com/johan974/b-onderwijs-app/actions) | Keep [build.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml), [review.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml) and [hsv.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/hsv.yml) enabled. [pages.yml](../.github/workflows/pages.yml) is called by other workflows. | Missing **Run workflow**: check that the dispatchable file exists on the default branch, is enabled and you have write access. Start review batches from Redactie, which supplies the approvals. |
| [Settings → Actions → General](https://github.com/johan974/b-onderwijs-app/settings/actions) | Allow the artifact lifetimes in the workflows. `hsv` lasts one day and `dist` / `dist2` last seven days. | An expired artifact cannot be restored by retrying a download. Start a fresh build of the intended revision. |

**Trust boundary:** a permitted feature branch publishes to the same Pages origin as the reader. A new preview replaces the previous one. Limit branch write access and preview deployment rules accordingly. Each release supplies both the root and `/test/`.

### GitHub values for deploying Cloudflare

Open [Settings → Environments](https://github.com/johan974/b-onderwijs-app/settings/environments) → **cloudflare-production**. Set its branch rule before adding credentials. These are the only two operator-supplied values that [build.yml](../.github/workflows/build.yml) reads from GitHub.

| Exact name and storage | Where to obtain it and what to enter | Symptom and repair |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` — **Environment variable** | [Cloudflare dashboard](https://dash.cloudflare.com/) → select the account that owns **berea-redactie** → copy its **Account ID**. Use the account ID, normally 32 hexadecimal characters. | The preflight stops if empty. A different account can target the wrong Worker. Compare the ID with the account containing the production deployment. A zone ID or GitHub user ID is the wrong value. |
| `CLOUDFLARE_API_TOKEN` — **Environment secret** | [Cloudflare account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) → **Create Token**. Start from **Edit Cloudflare Workers**. Keep **Account → Workers Scripts → Edit** for the selected account. Save the actual token value immediately in GitHub. | A missing, revoked, expired or incorrectly scoped token stops Wrangler. Verify the account, permissions, expiry and any IP restriction. Rotate it if needed. The token name and token ID cannot authenticate a deployment. |

This setup uses an existing `workers.dev` address. It has no custom DNS or zone-route deployment step. A token that can update Worker scripts can affect other Workers in the selected account. Keep it confined to the production environment. An existing account ID or secret at repository level is worth checking for unwanted fallback access. [Repository Actions secrets](https://github.com/johan974/b-onderwijs-app/settings/secrets/actions) · [Repository Actions variables](https://github.com/johan974/b-onderwijs-app/settings/variables/actions).

## 3. GitHub App

The [GitHub App registration](https://github.com/settings/apps) defines what the app may request. The [installation](https://github.com/settings/installations) determines which repositories it can use. The signed-in person's own rights still apply. The Actions runner uses a separate built-in token.

### Registration and installation

1. Open [Settings → Developer settings → GitHub Apps](https://github.com/settings/apps) as the app owner. Select **Edit** on the app used by the editor. For an organisation-owned app, start in the organisation's **Settings → Developer settings**. Use [New GitHub App](https://github.com/settings/apps/new) only for the first installation.
2. On **General**, check the URLs and options below. Use the actual production Worker address. The name of the GitHub App and the Worker name may differ.
3. Open **Permissions & events → Repository permissions**, apply the next table and choose **Save changes**. The project needs no extra organisation permissions, account permissions or event subscriptions.
4. Sign in as the installation owner. Open [Installed GitHub Apps](https://github.com/settings/installations) or follow GitHub's permission email. Choose **Review request** and accept the new permissions. Under **Configure → Repository access**, select **Only select repositories** and choose `b-onderwijs-app`. For an organisation, use its **Settings → GitHub Apps**.
5. Sign out in **Mijn voorstellen** and sign back in via **★ → Aanmelden met GitHub**. Check [the session](https://berea-redactie.jj974.workers.dev/api/session), then open the issue list. Each user needs their own session.

| Setting in the registration | Expected value | What happens if it is wrong |
| --- | --- | --- |
| App type and owner | GitHub **App** under `johan974` for this installation. Use a unique recognisable name. | Editing another registration leaves the running editor on its old permissions. Match its Client ID with the app you configured on Cloudflare. |
| Homepage URL | [https://berea-redactie.jj974.workers.dev](https://berea-redactie.jj974.workers.dev/) | People opening the app from GitHub may reach the reader or an old site. Correct the homepage. |
| User authorisation → Callback URL | `https://berea-redactie.jj974.workers.dev/api/callback` | A missing `/api/callback`, wrong account subdomain or trailing slash can break sign-in. Copy the full address into the App registration. Begin a fresh login from the editor. |
| Expire user authorisation tokens | Enabled. The Worker limits a session to eight hours or the shorter GitHub lifetime. | Sign-in may be necessary earlier than expected. The app discards refresh tokens. Sign in again to renew access. |
| Webhook active, device flow, request authorisation during installation | Off. The app starts the browser login when a person asks to sign in. | Unexpected webhook deliveries or an extra authorisation prompt. Check the registration. No webhook URL, app private key or personal access token is required by this sign-in flow. |
| Where can this app be installed? | **Only on this account**. Install it on this repository. | A missing installation or an installation on another repository causes permission errors. Check **Configure** on the installation. |
| Client ID and client secret | On the same app's **General** page, copy the **Client ID**. Use **Generate a new client secret** when setting up or rotating it. | An App ID, installation ID or a secret from a different app cannot complete sign-in. Update the matching Cloudflare settings below. |

### All repository permissions for the full phone workflow

| Permission | Level | What breaks if missing |
| --- | --- | --- |
| Metadata | Read-only, required by GitHub | Repository lookup. Confirm that the installation includes this repository. |
| Issues | Read and write | Opening an issue, reading the selection, managing labels and closing proposals. |
| Actions | Read and write | Reading build status, checking deployment steps and starting `review.yml`. |
| Pull requests | Read and write | Inspecting PRs and taking a confirmed draft out of draft status. |
| Contents | Read and write | Comparing commits and requesting the merge into `master`. |
| Checks | Read-only | Reading check results for the latest PR commit. |
| Commit statuses | Read-only | Reading the combined commit status used in publication checks. |

Leave other permissions at **No access** unless a separate, documented integration needs them. In particular, starting a workflow does not require the editor to edit workflow files. Protect the installation and the accounts that can deploy Worker code.

### Who should have access?

| Person | Worker lists | Other requirements |
| --- | --- | --- |
| Reader | Neither | Can read both Pages sites. A prefilled GitHub issue still needs manual submission on GitHub. |
| Editor | `EDITOR_IDS` | Approved GitHub account, installed App and permission to submit issues. |
| Reviewer | Both `EDITOR_IDS` and `REVIEWER_IDS` | GitHub must allow the user's label and issue actions. Starting a build requires repository write access. |
| Publisher | Same two lists as a reviewer | GitHub must grant write, maintain or admin access and permit the merge. Every eligible reviewer can publish. There is no separate publisher list. |

To add a person, look up their numeric ID at [GitHub's public user API](https://api.github.com/users/johan974). Replace the final username in the address with the intended login. Copy the top-level `id`, not `node_id`. Alternatively use `gh api users/USERNAME --jq .id`. Verify the login with the person before granting access.

To withdraw review access, remove that ID from `REVIEWER_IDS` and deploy the change. To remove editor access, remove the ID from both lists. Preserve all other authorised IDs when replacing a list. Revoke the relevant [user authorisation](https://github.com/settings/apps/authorizations) on GitHub as well when immediate revocation is needed.

## 4. Cloudflare

### Find the production Worker

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/). Select the account that owns `berea-redactie`. Record the **Account ID** privately for the GitHub variable in section 2.
2. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **berea-redactie**. Check **Settings → Domains & Routes**. The public address must be `https://berea-redactie.jj974.workers.dev`.
3. Choose **Settings → Variables and Secrets**. Use **Add** for a missing entry or **Edit** to replace a value. Select **Secret** for each row below. Save and deploy the changes. Verify the deployment in **Deployments**.
4. Confirm the editor still opens at its root, then sign in again. If a secret is masked, verify behaviour or replace it from the correct source. You cannot recover its plaintext by viewing the dashboard.

The dashboard inserts your account into its URLs after sign-in. If it opens the account picker, choose the account that contains the production Worker. The private account ID and installation ID are deliberately absent from the links.

### Worker runtime values

The Worker reads these values when someone signs in or submits an action. **Do not put the Cloudflare deployment token in this table.**

| Worker secret | Good value or source | Wrong value → symptom and fix |
| --- | --- | --- |
| `ORIGIN` | `https://berea-redactie.jj974.workers.dev` exactly. HTTPS, no trailing slash, path or query. | The homepage can still open while API requests return `403`. Compare the browser address bar's origin with the deployed setting and the App callback. Remove any final slash. |
| `CLIENT_ID` | The Client ID from the [registered GitHub App](https://github.com/settings/apps) used for this installation. | GitHub rejects the sign-in or opens a different app. Check that the identifier comes from **Client ID**, then restart login. |
| `CLIENT_SECRET` | The matching GitHub App client secret. Store the generated value privately. | A callback returns `?login=failed` even with the correct account. Generate a replacement if the old value is lost, deploy it, test a new login and revoke the obsolete one. |
| `EDITOR_IDS` | Required. Example only: `12345678,87654321`. Use each editor's positive numeric GitHub ID, separated by commas. | Missing or empty can block all API calls. A missing person gets `?login=denied` or loses their session. Replace usernames, email addresses and display names with the correct numbers. |
| `REVIEWER_IDS` | Optional. Example: `87654321` if that reviewer is already in `EDITOR_IDS`. Leave unset to disable protected reviewer operations. | Sign-in works but Redactie is unavailable or responds `403`. Check both lists and log in again. Adding an ID here alone gives no access. |

The five names are case-sensitive. Check [worker/index.js](../worker/index.js) and [worker/redactie.js](../worker/redactie.js). For the initial installation, follow [Worker setup](worker-setup.md). The editor API also requires HTTPS, a valid session and same-origin JSON writes. Keep the GitHub App token exchange on the server.

**Command-line alternative** for a maintainer in the repository root. Check the account and Worker name first. Each `secret put` prompts privately and changes the deployed Worker. Run only the commands for the values you intend to change.

```powershell
npx wrangler@4 whoami
npx wrangler@4 secret list
npx wrangler@4 secret put ORIGIN
npx wrangler@4 secret put CLIENT_ID
npx wrangler@4 secret put CLIENT_SECRET
npx wrangler@4 secret put EDITOR_IDS
npx wrangler@4 secret put REVIEWER_IDS
```

### Worker code, routes and storage

Edit [wrangler.jsonc](../wrangler.jsonc) in a reviewed branch. A manual dashboard adjustment to a source-controlled binding can disappear on the next deployment.

| Key | Expected value | If wrong |
| --- | --- | --- |
| `name` and `main` | `berea-redactie` and `worker/index.js` | A renamed service can deploy to a new address without the existing settings. Restore the name and verify the active account and deployment. |
| `compatibility_date` | `2026-06-01` | A changed runtime date can change Worker behaviour. Restore the tested date or test the upgrade before publishing. |
| `workers_dev` and `preview_urls` | `true` and `false` | The editor needs its production `workers.dev` route. A different hostname or a subfolder hides the editor interface. Open the root with a final slash. |
| `assets.directory` and `assets.binding` | `./dist/browser` and `ASSETS` | A missing build or binding breaks the homepage or proposal validation. Run `npm run build` and check the files in the right folder. |
| `assets.html_handling` and `assets.run_worker_first` | `none` and `["/", "/api/*"]` | API requests return HTML, redirect or miss the Worker. Restore the route list and HTML handling, then deploy the assets and Worker together. |
| `durable_objects.bindings` | Binding `EDITORS` → class `Editor` | Sign-in may fail with `503` or Redactie loses its stored approvals. Check the binding and namespace in **Settings → Bindings**. Keep the existing namespace. |
| `migrations` | Existing initial tag `v1` creates the SQLite-backed `Editor` class. | A migration error can block deployment. Compare the deployed history with Git. Restore the known configuration and use a reviewed forward migration for a real class change. Deleting the object loses server state. |

**What is stored here?** Each approved account's Durable Object holds sessions and submission IDs. A shared object stores approval hashes and the short preview reservation. Removing an account from an access list does not erase its local drafts or its published GitHub issues. The code defines no dashboard setting for resetting pending submissions.

**Cloudflare deployment controls:** the [production job](../.github/workflows/build.yml) uses the downloaded `dist` artifact, Wrangler `4.177.0` and `deploy --keep-vars`. Confirm the account ID, Worker name and deployment version under [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages). Local Wrangler login is separate from the GitHub environment token. Keep automatic deployments in GitHub Actions to avoid two systems publishing different builds.

## 5. Project settings

These settings live in Git. Use the linked file, choose the correct working branch, then use **Edit → Commit changes** or a local editor. Open a PR and check the result on the test site. A dashboard edit cannot change a repository name compiled into the app.

### Application, public addresses and data

| Where to edit | Expected configuration | If wrong, check and repair |
| --- | --- | --- |
| [src/review.ts](../src/review.ts) | `repository = 'johan974/b-onderwijs-app'`. Links, API calls and the Pages preview address derive from this constant. | Proposals open in another repository, `npm run review` rejects `origin` or **Publiceer** reads the wrong preview. Compare `git remote get-url origin` with [the project](https://github.com/johan974/b-onderwijs-app). On a rename update the constant, installation, links and both deployments. |
| [src/review.ts](../src/review.ts) and [Worker selection](../worker/redactie.js) | `ready-for-preview`, a batch of 1–20 open proposals and numbered branches such as `feature/review-69-70-71`. The desk displays 25 GitHub entries per page before filtering. | A page can show fewer than 25 issues because GitHub also returns PRs. Check every page and the full batch. Keep the label, branch convention, workflow and tool in agreement. |
| [Issue format](../src/review.ts) and [review tool](../tools/review.mjs) | Open `[ReviewIssue] ` issue with a study path under `public/inhoud/` and the generated `Oud` and `Nieuw` HTML blocks. One original paragraph or list item. | A renamed heading, extra fences, duplicate old text or an unsupported path stops the batch. Compare the issue with a fresh proposal from the app. Reviewers must check and relabel the corrected version. |
| [Editor switch](../src/review-component.ts) and [test detection](../src/main.ts) | Editor host ends in `.workers.dev` at `/`. Test address ends in `/test/`. Relative base `./` in [index.html](../src/index.html). | A new custom domain or subfolder can hide the star or break all asset links. Restore the documented URL. A site move needs matching code, GitHub callback and Worker settings. |
| [Angular build](../angular.json), [TypeScript](../tsconfig.json), [package.json](../package.json) and [lockfile](../package-lock.json) | Node `>=24.15`, CI Node `24.x`, locked Angular dependencies and strict templates. Copy `public/`, hash bundles, keep critical CSS inlining off and respect the `650kB` initial bundle error limit. | Engine, dependency, template, CSP or size errors appear in the build. Use the repository toolchain and `npm ci`. Inspect the first failing file or bundle before changing a limit. |
| [index.html](../src/index.html), [styles.css](../src/styles.css) and [manifest](../public/app.webmanifest) | HTTPS, local assets, relative `start_url` and `scope` set to `./`, local icons and the project's same-origin content policy. The manifest controls the installed name. | The wrong icon, missing controls, blocked inline styles or a test app opening production point here. Check the browser console and manifest. Load styles through the external stylesheet and rebuild the offline release. |
| [Main content settings](../public/inhoud/catalogus.json) | `vertaling` is `HSV`. The other accepted value is `EBV`. `verhuisadres` is empty during normal use. Set it only to a full HTTPS destination without credentials when moving readers. | An unsupported translation or invalid move address fails validation. A valid but incorrect move address sends readers to the wrong site. Clear it in the old site's source and republish. |
| [Study menu](../public/inhoud/) and [validator](../tools/catalogus.mjs) | `themas` is the ordered list. Current entries: onderwerpen, studies, boeken, artikelen, bijbelboeken, themas. Each theme lists `onderwerpen`; each subject lists `delen`. `bijbelboeken` lists its parts directly. Use lowercase names with single hyphens, unique entries and HTML starting with one `<h1>`. | A study is absent, in the wrong order or rejected. Compare the exact file names and case against the local `catalogus.json` files. Check unlisted files too. Edit the source lists, then run `npm run inhoud`. |
| [Images and study files](../public/) | Study images live under `public/inhoud/beelden/` with supported names, formats and alt text. Keep each release asset under 8,000,000 bytes. Keep the four fixed information pages: `public/introductie.html`, `public/over.html`, `public/stijlen.html`, `public/externe-hulpmiddelen.html`. | A missing image, unknown asset, invalid HTML or large file stops packaging. Use the path in the first error. Check [the content rules](../tools/catalogus.mjs) before moving or adding a file. |
| [Bible files](../public/inhoud/) and [HSV importer](../tools/hsv.mjs) | `public/inhoud/hsv.json` or `public/inhoud/ebv.json` must match `vertaling`. The importer adds missing HSV verses from [the HSV reader](https://herzienestatenvertaling.nl/teksten/). Its timeout is 20 seconds per request. | A missing key, invalid range, unavailable source or changed source layout can stop the run. Check the passage, spelling and source text. Automatic import is for HSV only. Supply a complete file before switching translation. |
| [Catalogue generation](../tools/catalogus.mjs) and [offline worker](../tools/offline.js) | Generate `catalogus.json` and `zoekindex.json` from the source. Generate `sw.js` from the finished website. CI sets `revision` from the checked-out Git commit. | A manual upload of one HTML page can break offline installation. Rebuild and deploy the complete folder, including its matching file hashes. |
| [Installation](../src/installatie.ts), [reader storage](../src/leesgegevens.ts) and [backup format](../src/leesbestand.ts) | Browser storage per site and path. JSON format `berea-leesgegevens-v1`, maximum 2 MiB. Day/night and font size 16–30. Defaults: day and 19. | A different browser or path can have different progress. Export from the original site before migrating. Use the original JSON file. If entries are skipped, check the counts before confirming. The app rejects files with no usable reading data. |

Keep `public/catalogus.json` and `public/zoekindex.json` as generated files. The top-level source under `public/inhoud/` determines what the build includes. For local checks, use [the README](../README.md) and [the app design](app-design.md).

### Workflow settings and generated values

Check these in the linked YAML or in the run log. GitHub supplies the run ID, event, branch, revision, repository name, step outputs and built-in token. You do not create personal secrets named `GH_TOKEN`, `GITHUB_TOKEN`, `GITHUB_SHA`, `GITHUB_OUTPUT` or `GITHUB_STEP_SUMMARY` for these jobs.

| Configuration | Expected values and purpose | Symptom and fix |
| --- | --- | --- |
| [Push entry point](../.github/workflows/build.yml) | Pushes to all branches. Production requires `refs/heads/master`. The `pages` job can read content, write Pages and request an identity token. | No run after a bot push can be expected: pushes with the built-in token do not start the usual push workflow. Look for the explicit `preview` job in the originating review run. |
| [Review dispatch](../.github/workflows/review.yml) | Dispatch on `master` with required `expected_issues`. The Worker sends sorted `number:SHA-256` pairs. The job passes them as `EXPECTED_REVIEW_ISSUES`. Concurrency group `ready-for-preview` serialises preparation. | An empty input, changed selection or numbers without hashes stop the run. Build from Redactie. The preparation job needs contents and PR write plus issues read. |
| [Prepared commit](../.github/workflows/review.yml) | `prepare` exports `sha`. Its `preview` job calls Pages with `preview_sha`. `npm ci --ignore-scripts` is used in preparation. | An empty output or a wrong checkout can show production instead of the PR. Check the prepared commit and the checkout in the same run. |
| [Pages build](../.github/workflows/pages.yml) | Shared group `onderwijs-pages`. `OUTPUT_DIR=dist` for an ordinary `master` push, `dist2` for previews. Preview root uses a separate `master` checkout named `stable`. Build timeout 15 minutes; deployment timeout 10 minutes. | A waiting run may be queued behind a deployment. Check the active run before cancelling or re-running anything. A failing stable checkout can block an otherwise correct preview. |
| [Pages assembly](../tools/pages.mjs) | `dist/browser/` or `stable/dist/browser/` supplies `site/`. `dist2/browser/` supplies `site/test/` for a preview. The package includes a separate test manifest and offline version. | If production contains branch changes or test files are missing, inspect the two checkout SHAs and the Pages artifact paths. Rebuild from clean output folders. |
| [Deployment proof](../.github/workflows/pages.yml) and [publish check](../worker/publiceren.js) | Successful `preview / deploy` or `pages / deploy` job containing a successful `Testversie <40-character commit SHA>` step. That step requires an explicit preview commit or a `feature/review-` push without uncommitted HSV changes. | A renamed job, an older workflow or locally added verses can block a green button. Check the job list, commit the missing verses and rebuild using the current workflow. Keep job names consistent with the Worker. |
| [Verse workflow](../.github/workflows/hsv.yml) | Push builds use `hsv` from the same run. Manual runs use a selected branch and check all references. A change creates `feature/hsv-<run ID>-<attempt>` targeting that source branch. | If the automatic run misses its artifact, inspect its age and the upload step. Use a manual run on the intended branch after checking that no equivalent PR is open. |
| [Production deployment](../.github/workflows/build.yml) | `cloudflare-production`, production artifact `dist`, `dist/browser/sw.js` and a `catalogus.json` revision equal to both the triggering SHA and current `master`. | Missing files, missing account ID or a newer `master` stop deployment. Open the latest master run and compare the IDs. Credentials stay in the environment. |
| [Local review](../tools/review.mjs) | Git, Node, GitHub CLI and a clean tracked working tree. `origin` is `https://github.com/johan974/b-onderwijs-app.git` or `git@github.com:johan974/b-onderwijs-app.git`. Run `gh auth status` in a private terminal. | A different remote, unfinished changes or an expired CLI login stops local preparation. Check `git status -sb` and the remote. Preserve local edits and sign in to the correct account. |
| [Local backup](../backup.ps1) | `ProjectRoot` and `OutputDirectory` default to the script directory. Select a separate trusted destination for backups. | A missing module produces a warning. Inspect the ZIP before relying on it. The script's copy list omits `package-lock.json`. Keep a Git copy of the exact source and lockfile too. |

### What you do not need to configure

- The repository already has [workflow-specific permissions](../.github/workflows/build.yml). The temporary Actions token is separate from the GitHub App used for signing in. The interactive **Publiceer** request uses the signed-in user's access.
- The editor uses [one Durable Object binding](../wrangler.jsonc). There is no separate database password, KV namespace, R2 bucket, webhook receiver or scheduled server build to configure.
- The preview and reader run from a relative base. A feature push can change what is visible on the public test URL while the Cloudflare editor continues to serve the last production version.

## 6. Troubleshooting

Find the closest symptom. Follow each row from left to right. The first failed check is usually the most useful one. A red result on a later job can just mean its prerequisite failed.

| Problem | First place to look |
| --- | --- |
| The reader, test site or editor is old, offline or blank | [Deployment checks](#deployments) and [devices](#devices) |
| Sign-in fails or Redactie is missing | [Access checks](#access) |
| A correction is missing, duplicated or rejected | [Proposals](#proposals) |
| A selection or test build is stuck | [Preview runs](#previews) |
| A study or Bible lookup fails | [Content and local builds](#content-and-local-builds) |
| **Publiceer** is disabled or a merge is uncertain | [Publication checks](#publish) |

### Deployments

**Find the failing system first.** Open [all Actions runs](https://github.com/johan974/b-onderwijs-app/actions), select the run with the matching branch and commit, then expand the first failing step. Open [GitHub Status](https://www.githubstatus.com/) and [Cloudflare Status](https://www.cloudflarestatus.com/) when multiple unrelated actions fail at once.

| Symptom | Diagnose | Fix and verify |
| --- | --- | --- |
| A change is missing from every site | Compare `git status -sb`, `git log -1 --oneline` and [remote master](https://github.com/johan974/b-onderwijs-app/commits/master/). Is the PR merged or only closed? | Push the work to its feature branch, finish the PR and follow the resulting `master` run. A local commit, a draft PR or a closed unmerged PR leaves production unchanged. |
| No build starts | Check [Actions](https://github.com/johan974/b-onderwijs-app/actions), branch, workflow file, push event and disabled workflows. A PR from a fork has no preview here. | Enable the entry workflow. For an automated review use the run's `preview` job. A push made with the built-in Actions token does not start the normal push build. |
| Run says “waiting”, “queued” or “needs approval” | Check the run's **Review deployments** box, environment rules and other Pages runs. | Finish the required approval or let the active run complete. A second publication uses the shared Pages queue. Check which revision will be live before restarting a waiting run. |
| Tests, npm or Angular failed | Look at [the first failed build step](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml), including any separate checkout of `master`. | Run [the local checks](#content-and-local-builds) on that commit. Fix the source, lockfile, unavailable verse or dependency error. A preview also needs a working production checkout. |
| Pages build passed, deploy failed or the reader shows 404 | Check [Pages settings](https://github.com/johan974/b-onderwijs-app/settings/pages), `github-pages` rules, the uploaded `site` folder and the deployment URL. | Restore GitHub Actions as the source, authorise the intended branch and check `pages: write` and `id-token: write`. Fix the first deployment error and rerun the affected job. |
| Preview changes appear on the wrong address | Compare the summary links and catalogue revisions. Check which branch deployed most recently, including automated HSV follow-ups. | Use the link ending in `/test/`. Rebuild the intended review commit if another run replaced it. Ensure `stable/` still checks out `master` and the Pages root comes from that checkout. |
| Pages is current but the editor is old | Open the **cloudflare** job for the same SHA. A feature push intentionally skips it. Check [Worker deployments](https://dash.cloudflare.com/?to=/:account/workers-and-pages). | For a production release fix the environment, token or account, then retry the latest eligible master job. Recheck both production catalogues. |
| “Master is intussen gewijzigd” or a revision mismatch | Compare current `master` to the run and its `dist/browser/catalogus.json`. | Use the latest master run. The guard stops an old artifact replacing a new editor. Keep the revision check enabled. |
| Cloudflare permission or authentication error | Check the selected GitHub environment, expiry of the Cloudflare token, Workers Scripts access, account ID and account resources. | Replace only the incorrect production credential. A new GitHub App client secret cannot repair a Wrangler deployment. |
| Assets exist but sign-in or approvals disappeared after deploy | Check the account, `berea-redactie`, the active version, `EDITORS` binding and Worker secret **names**. | Restore the correct deployment and existing bindings. Check `--keep-vars`. Recreate missing secrets from their own sources, then verify the session and approvals. |
| Duplicate content, extra files or workflow budgets fail | Review the artifact and runner's first error. Check `public/` for drafts, backup files or unlisted studies. | Keep working copies outside `public/`. Correct the source list or asset and build again. Complete a successful test before publishing. |

### Access

Use [the editor root](https://berea-redactie.jj974.workers.dev/) in a normal tab. On a desktop, open **Developer Tools → Network**, select **Fetch/XHR**, then use **Vernieuwen**. Inspect the request path, status and safe message. [Cloudflare → Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **berea-redactie → Observability → Logs → Live** shows incoming requests when available. Start the stream before reproducing the problem. Alternatively use `npx wrangler@4 tail berea-redactie` in a private terminal. Avoid recording the OAuth callback or sharing raw logs.

| Symptom | Diagnose | Fix and verify |
| --- | --- | --- |
| No star or sign-in link | Look at the hostname and path. Pages and `/test/` offer the manual issue form. | Open [the editor](https://berea-redactie.jj974.workers.dev/) at `/`. If the editor shows an old version, compare revisions and activate the update. |
| GitHub says the redirect URL is invalid | Compare the actual editor address, `ORIGIN` and registered callback side by side. | Use the exact values in sections 3 and 4. Check HTTPS, hostname and slash. Start again from the editor, without reusing an old callback link. |
| `?login=failed` | The login state or temporary cookie is missing, the code expired, the App credentials do not match or token exchange failed. | Start once in the same browser and finish within ten minutes. Allow site cookies. For failures affecting everyone, check the deployed client ID, secret and callback. |
| `?login=denied` or one person is rejected | Compare the signed-in GitHub account's numeric ID with `EDITOR_IDS`. | Use the intended account. Correct the list if authorised and sign in again. |
| Login works, but Redactie does not | Check [session](https://berea-redactie.jj974.workers.dev/api/session) for `reviewer: true`. Check the two Worker lists and installation approval. | If the flag is missing, repair the numeric access lists. If it is present, check the GitHub App, installation repository and the person's role. |
| Browser receives HTML instead of JSON | Inspect the request host and the response type. An app shell at `/api/session` points to routing or the wrong host. | Use the Worker address. Restore `run_worker_first` and `assets.html_handling` and deploy again. |

### Proposals

| Symptom | Diagnose | Fix and verify |
| --- | --- | --- |
| Proposal is saved but no GitHub number appears | Open **Mijn voorstellen** in the original browser and site. Check whether it is a local draft, waiting for another account, or an uncertain submission. | On Pages complete the prefilled form on GitHub. On Cloudflare explicitly publish an unsent draft when signed in. Reconnect under the same ID for queued submissions. Check [recent issues](https://github.com/johan974/b-onderwijs-app/issues) before resubmitting. |
| `409` or connection lost after submission | A request ID can already be claimed, even when the browser never received the reply. Search the issue title, date, author and source line. | If the issue exists, use that issue. For a pending request, verify the outcome before creating another proposal. A logout or page reload cannot resolve a pending server record. |
| Issue already open but the text in the study has not changed | Check whether it has a label, a linked PR, a merge and a successful production deployment. | Continue at the first missing step. Closing an issue through Redactie rejects the proposal. It leaves an existing PR open. |
| Issue has a label but Redactie says approval is missing | Compare the current title and body with the version the reviewer read. Old labels, manual labels and edited issues can lack the current hash. | In Redactie choose **Label verwijderen → Vernieuwen**, read the change and choose **Label toevoegen** again. The Worker records a new approval only after GitHub confirms the label. |
| Issue was edited after PR creation | Compare **Files changed** with the issue. The preview comes from the PR commit. | For a new correction, update and retest that branch through review, or close the obsolete draft and prepare a fresh approved batch. Relabelling alone cannot rewrite an existing PR. |

#### API responses in plain language

Check the path as well as the code. A response code can have different meanings on different endpoints.

| Code | Likely explanation | Next step |
| --- | --- | --- |
| `400` | Bad JSON, issue number, page, selection or confirmation. | Refresh the editor and select again. Check for an outdated app calling a newer Worker. |
| `401` | Signed out, access removed, session expired or GitHub token rejected. | Expected for a signed-out session probe. Otherwise check the account and sign in again. |
| `403` | Origin, HTTPS, required Worker values, JSON request type, reviewer access or GitHub permissions failed. Redactie can also map a GitHub `404` to this status. | Test `/api/session` first. If it works, check the protected operation's permissions. If a browser works but an automated probe returns 403, inspect Cloudflare security events and the request client. |
| `409` | Text, selection, PR or base changed, or a previous operation has an uncertain result. | Check the actual issue, PR or Actions run before repeating any write. Refresh and confirm only the current version. |
| `413` | Proposal over 60,000 or Redactie request over 3,072. The Worker checks declared byte length and decoded text length. | Shorten the edit, split it by source block or reduce the batch. Keep the generated request format. |
| `422` | Stale or invalid proposal, unsupported formatting, missing original text or oversized selection. | Reopen the current study on the editor site. Start from the deployed paragraph, correct the markup or split the selection. |
| `429` | Preview already reserved or active, or GitHub is rate limiting the account. | Check [review runs](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml) and the message. Respect the active build, 30-second reservation and any GitHub retry time. |
| `502` / `503` | GitHub did not confirm an operation, an external request failed, or a Worker dependency is unavailable. | Check both status pages, the matching request time, Worker logs, bindings and GitHub activity. Verify any write before trying it again. |

### Previews

| What you see | How to diagnose | How to fix |
| --- | --- | --- |
| **Testversie bouwen** remains disabled | Check [review runs](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml) and [preview status](https://berea-redactie.jj974.workers.dev/api/redactie/preview) in the signed-in reviewer browser. Look for an active run or a recent reservation. | Wait for the run and the next 15-second refresh. A fresh request holds the shared reservation for 30 seconds. On unknown status check the session, Actions access and **Vernieuwen**. |
| The selection fails before a run starts | Open [the batch check](https://berea-redactie.jj974.workers.dev/api/redactie/batch). It includes all pages and omits PRs. Check every selected issue. | Select 1–20 valid open proposals. Remove unrelated labels. If the list changed, start selection again. |
| Starting the build returns an error or no run link | Check [Actions → review.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml). GitHub may have accepted the dispatch before the phone lost the response. | Use any existing run. A workflow-list link alone can be normal. Check **Actions → Read and write**, installation acceptance, repository access and the default branch if no run appears. |
| `prepare` fails on numbers, hashes or labels | Compare the failed run with the [open labelled issues](https://github.com/johan974/b-onderwijs-app/issues?q=is%3Aissue%20is%3Aopen%20label%3Aready-for-preview). | Review the changed items again and start a fresh confirmed batch. Do not copy old hashes into **Run workflow**. |
| “Already in an open PR” or branch already exists | Check [open PRs](https://github.com/johan974/b-onderwijs-app/pulls) and [branches](https://github.com/johan974/b-onderwijs-app/branches). One overlapping issue is enough to stop another automated batch. | Finish the existing PR or remove the overlapping labels from the new selection. If the branch exists without a PR, inspect its exact commit and the failed run before choosing recovery. Preserve manual work. |
| “Original changed”, “duplicate” or invalid Bible link | Compare the issue's source block against current `master`. Two issues can propose different changes to the same original paragraph. | Recreate the proposal against the current source, or select only one change per original block. Verify the replacement text and link, then approve it again. |
| Draft PR created but build failed | Inspect `prepare` and `preview / build` separately, then the first failing command. | For a transient failure use **Re-run failed jobs** on that run. It can reuse the prepared commit. For a content error fix the review branch, push and check the new `build.yml` run. |
| Test site shows a different branch | Compare [the live preview catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json) with **PR → Commits**. | Identify the last Pages deployment. Rebuild the intended, up-to-date review branch. Wait for deployment and compare the IDs again before confirming. |
| HSV changes are present in the preview but absent from the PR | Look for an `hsv` artifact and an open [HSV follow-up PR](https://github.com/johan974/b-onderwijs-app/pulls?q=is%3Apr%20is%3Aopen%20head%3Afeature%2Fhsv-). | Review its verse changes. Merge into the review branch it targets, then wait for the next preview. If the run failed to create the PR, run [HSV](https://github.com/johan974/b-onderwijs-app/actions/workflows/hsv.yml) manually on that branch. |

### Content and local builds

Start from a clean working copy of the exact failing commit. In PowerShell, run one command at a time in the repository root. Stop at the first failure. The content check regenerates local indexes. The production build writes into `dist/`. These commands do not publish anything.

```powershell
git status -sb
git remote get-url origin
node --version
npm --version
npm ci
npm run inhoud
npm test
npm run build
```

| Symptom | Diagnose | Fix and verify |
| --- | --- | --- |
| `npm ci` fails | Check Node and npm versions, the lockfile, registry availability and the exact missing package. | Use the Node 24 version in section 5. Restore the matching lockfile from Git. For an intended dependency change update both files in the same PR and repeat `npm ci`. |
| A study or image is rejected | Read the filename and first error in `npm run inhoud`. Look for an out-of-order heading, unlisted file, unsupported attribute or path with capitals. | Correct the source HTML, folder manifest, alt text or name. Verify exact case on GitHub because Linux is case-sensitive. Check `git status` for an untracked image that was never pushed. |
| Bible popup empty or importer failed | Compare the visible reference, `#vers/` link and translation. Look up the exact chapter on [HSV](https://herzienestatenvertaling.nl/teksten/). Check for timeout, redirect, missing verse or changed page structure. | Correct the reference first. For HSV run `npm run hsv -- --changed` on local edits or `npm run hsv` for a full pass. Inspect the JSON diff and run `npm run inhoud` and `npm test`. For EBV update the selected local translation directly. |
| App cannot find a generated file | Open [catalogue](https://johan974.github.io/b-onderwijs-app/catalogus.json), [search](https://johan974.github.io/b-onderwijs-app/zoekindex.json) and [offline script](https://johan974.github.io/b-onderwijs-app/sw.js). HTML where JSON is expected indicates wrong routing or a missing file. | Run a full build. If uploading manually, use the contents of `dist/browser/`, preserve file names and bytes, and keep the relative base and HTTPS address. |
| Search reports an incomplete index or a new page cannot open | Compare the generated catalogue with the search index and the deployed HTML for the exact release. | Regenerate both files with `npm run inhoud`, then rebuild and deploy them together. For text-only updates `npm run bijwerken` needs an existing production build and writes `dist/publicatie/`. |
| `npm start` works but the editor, install or offline controls differ | The Angular development server serves the front end. The editor requires the Worker host and the offline worker is for packaged releases. | Test sign-in on the editor. Test installation over HTTPS with the packaged build. Use `npm run build:preview` to reproduce the preview compilation. |

### Publish

Open [PRs targeting master](https://github.com/johan974/b-onderwijs-app/pulls?q=is%3Apr%20is%3Aopen%20base%3Amaster), [the shared preview](https://johan974.github.io/b-onderwijs-app/test/), [its catalogue](https://johan974.github.io/b-onderwijs-app/test/catalogus.json) and **Redactie → Vernieuwen**. The protected [publication status](https://berea-redactie.jj974.workers.dev/api/redactie/publication) reports `ready`, a reason when blocked, and available PR and run numbers. This GET request cannot merge a PR.

**Use the PR's latest commit as the reference.** In an automated run the workflow itself points to `master`. The successful **Testversie** step records the review commit that actually reached Pages.

| Button or message | Check | Fix and verification |
| --- | --- | --- |
| No matching open review PR | Look for a draft or open PR to `master` in the same repository created by the GitHub Actions bot. Its head must be `feature/review-` followed by positive issue numbers separated by hyphens. | Check `prepare`, the branch, PR author and base. A closed, merged, fork or manually created PR is ineligible. Review an exceptional case through GitHub. If there are over 100 open PRs targeting master, the Worker stops before choosing. |
| Multiple PRs or “another version” | Match the live `revision` with one PR's latest commit. Where several PRs exist, the shared preview determines which can be published. | Rebuild the correct PR, verify the SHA and review the displayed diff. Check the latest deployment after any intervening push. |
| Test version still running, failed, cancelled or missing | Open **Bouwdetails**. For an automated batch check [review.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/review.yml) on master. After a later branch push check [build.yml](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml) for that exact branch head. | Finish or fix the identified run. A successful Angular compilation alone does not confirm the workflow conclusion or the Pages deployment. Check that the run concluded `success`. |
| Deployment did not confirm the commit or HSV additions | Open `preview / deploy` or `pages / deploy`. Find a successful `Testversie <SHA>` step. Compare it with the live catalogue. | Check for the HSV follow-up, missing build evidence, an older Pages workflow, or a stale run. Update the branch and rebuild. Keep the recorded step name and Worker check aligned. |
| “Master is gewijzigd” or branch behind | Compare the review run's starting master commit with the PR base. For a pushed branch, GitHub's compare result must say `ahead` and `behind_by: 0`. | Bring the current `master` into the review branch through the normal PR process. Resolve conflicts there, push the updated branch and inspect its new preview. |
| “GitHub-controles” or a requested change | Open the PR's **Checks**, **Conversation** and review summary. Inspect the latest commit, not a previous one. | Resolve the failed check or requested changes. Wait for GitHub to finish calculating mergeability. A ready PR must be mergeable and clean. Refresh Redactie. |
| Status unknown or not enough rights | Check `GET /api/redactie/publication`, the GitHub App permissions, approval of the installation, viewer role and [open runs](https://github.com/johan974/b-onderwijs-app/actions). | Confirm the permissions for **Publiceer**, both ID lists, Actions access and the exact preview URL. A denied API call, unavailable catalogue or malformed response keeps the button disabled. |
| PR left draft mode but stayed open | Inspect [the PR](https://github.com/johan974/b-onderwijs-app/pulls) for required reviews or checks that started after **Ready for review**. | Complete those reviews and checks. Refresh the selection, recheck the diff and confirm again. There is no background merge scheduled by this button. |
| Confirmation changed, merge timed out or `409` | Check whether GitHub already merged the PR. Compare the PR number and both commit IDs. Check for an existing production run. | If merged, follow production. If still open, refresh and check the new version. Never repeat an uncertain merge from a stale confirmation. |
| Merge succeeded but readers still see the previous text | Open [production Actions](https://github.com/johan974/b-onderwijs-app/actions/workflows/build.yml?query=branch%3Amaster) and both production catalogues. | Wait for Pages and Cloudflare. Then activate the reader update. A merge creates a production run; the deployments can still fail separately. |

A green **Publiceer** confirms the automated checks for the version displayed. Open **Testversie bekijken** and the PR's **Files changed** tab to review the meaning, wording and verse text before confirming. The Worker repeats the eligibility checks on the server, including after marking a draft ready. It requests a merge against the confirmed head SHA. GitHub enforces the branch rules.

### Devices

| Symptom | Diagnose | Fix and verify |
| --- | --- | --- |
| Old studies remain after a successful release | Compare **Menu → Info** with the corresponding catalogue. Check [the service worker](https://johan974.github.io/b-onderwijs-app/sw.js) on the same address. | Connect to the internet, return to the foreground and choose **Nu bijwerken**. The app also checks when back online and each visible hour. Wait for **Offline beschikbaar**. |
| “Offlineversie controleren” or failure during installation | Look at **Application → Service Workers** and **Cache Storage** in browser developer tools. Check the first missing file, redirect, size or hash error. | Check device storage, HTTPS and the complete deployment. Open the root with a final slash, choose **Opnieuw proberen** and wait for offline readiness. A partial replacement is discarded. |
| Phone opens an old installation or the wrong site | Check whether the installed icon points to the reader, preview or editor. Each has its own path and reading database. | Open the intended URL directly. Verify the app information and current revision before installing it again. A test version can later be replaced by another preview. |
| Text size or read markers disappear | Check temporary storage warnings, browser privacy mode and the original site, path and profile. | Export the current data first where possible. Allow persistent browser storage. Reopen the original site and restore its backup on the new device. |
| Reading import fails | Check file size, version, storage availability and whether the file really came from **Mijn leesgegevens**. | Keep the original file untouched. Make a fresh export on the original device and import it in a browser with available storage. You cannot restore draft proposals from this file. |
| An installation opens a moved-site notice | Check `verhuisadres` in the old release and the destination it displays. | Verify the new site over HTTPS. Export reading data before moving, install at the new address and import. If the move was accidental, clear the source value and republish the old site. |

## 7. Recovery

### Retry the right step

1. Save the original run link, time, branch, issue numbers, PR number and commit. Check for created issues, branches, PRs and deployments before repeating a command.
2. **Temporary failure with the same commit:** choose [Actions](https://github.com/johan974/b-onderwijs-app/actions) → run → **Re-run jobs → Re-run failed jobs**. Use the existing PR when one has already been created. Check artifact expiry and whether master advanced.
3. **Content or code failure:** fix the source in a feature branch, run the focused check and push. A new review commit needs a new successful deployment and a fresh confirmation.
4. **Wrong content already on production:** open the merged PR, inspect **Files changed**, choose **Revert** if available and review the resulting PR to `master`. If the automatic revert conflicts, prepare a correction branch from current master. Review the revert on the shared preview before merging. Check the new production commit on both sites. An old deploy retry can fail the master freshness check.
5. **Editor outage after deployment:** check **Workers & Pages → berea-redactie → Deployments**. If urgent, inspect the previous known-good version and Cloudflare's [rollback limitations](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/) first. Verify its bindings and compatibility with stored data. A Worker rollback does not roll Git, Pages, stored approvals or GitHub issues back. Follow with the reviewed source fix and verify production alignment again.

### Lost access, leaked credentials or a change of address

| Incident | Recovery sequence |
| --- | --- |
| A reviewer leaves or a phone is lost | Withdraw their access as described in section 3. Check GitHub issues, labels, pending builds and PRs. Review outstanding approvals individually. Revoke the relevant GitHub authorisation and secure the device. |
| GitHub App client secret exposed | Create a replacement for the same App. Replace Worker `CLIENT_SECRET`, deploy, verify a new sign-in and revoke the compromised secret promptly. Review existing authorisations and activity. |
| Cloudflare deploy token exposed | Revoke it in the account token list. Create a new restricted token, replace `CLOUDFLARE_API_TOKEN` in `cloudflare-production` and inspect deployments and Worker code. Review runtime credentials too if the Worker could have been replaced. |
| Editor URL or account changes | Keep the old site available during transition. Verify that the new account has the intended Worker, storage and assets. Update GitHub App homepage and callback, Worker `ORIGIN`, deployment account and token together. Confirm sign-in, permissions and tests. A new account has separate stored sessions and approvals. |
| Repository moved or renamed | Update [repository and site constants](../src/review.ts), the Git remote, GitHub App installation, Pages address, environment rules and saved links. Compare the new catalogue URLs. Export personal reading data before changing addresses. |

### Release checklist

- [ ] The expected PR is merged and the newest production run is for the intended `master` revision.
- [ ] **build**, **deploy** and **cloudflare** succeeded. Check any separate HSV job or follow-up PR.
- [ ] The reader and editor catalogues show that revision. One changed study, one Bible link and one search result work.
- [ ] In a fresh editor session an approved reviewer can open Redactie and refresh the list. A signed-out request cannot perform a protected action.
- [ ] On a phone, activate the update and check a previously saved reading position. After **Offline beschikbaar**, try reading a study offline and reconnect afterwards.

### Further help

- **This project:** [App design](app-design.md), [Worker setup](worker-setup.md), [editor security](editor-security.md), [automated publication](automated-publication.md), [text correction steps](change_workflow.md).
- **GitHub setup:** [App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app), [change permissions](https://docs.github.com/en/apps/maintaining-github-apps/modifying-a-github-app-registration), [review installation](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps), [merge permissions and commit check](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request).
- **GitHub delivery:** [Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository), [environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [Pages source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [branch rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets), [rerunning jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).
- **Cloudflare:** [Locate the account ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/), [account tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/), [Workers permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/), [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [live logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/).
