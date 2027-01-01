# How the editor publishes a correction

An approved editor can turn a proposed correction into a **public GitHub issue** with one tap. The issue is a request for review. The published study changes only after someone reviews the proposal, updates the source and publishes the new version.

The [setup guide](worker-setup.md) covers deployment. The GitHub App installation, account list, Cloudflare plan and dashboard protections are separate settings managed by the owner.

## What changed for readers and editors

| Where you are | What happens when you save |
| --- | --- |
| GitHub Pages, including the test site | The browser saves a local draft. **Open GitHub-issue** opens a prefilled form for manual submission. |
| Editor site, signed out | **Bewaar** saves a local draft. Signing in alone leaves this draft private. Choose **Openbaar publiceren** to publish it. |
| Editor site, signed in | **Bewaar en publiceer** saves locally, then sends the proposal automatically when online. The issue number and link appear in **Mijn voorstellen**. |
| Editor site, offline with a remembered editor ID | The browser queues the proposal for that account. It checks the session again when the connection returns or the app reopens. An expired session requires another sign-in. |

The editor site runs on its own `workers.dev` address. The browser keeps separate storage for each site. A proposal saved on GitHub Pages or another device will not appear automatically on the editor site.

The app sends saved proposals. Typing, reading, changing the font size and changing your reading position do not create issues. The browser keeps a local copy after publication. Removing that copy leaves the public issue on GitHub. Editing and publishing again creates a **new** proposal with a new request ID.

### Example

You correct one sentence in a paragraph and tap **Bewaar en publiceer**. The app saves the original and revised paragraph, the study title, file path, line, date and available source revision. It adds your numeric GitHub ID and a new random request ID. The Worker checks the proposal and asks GitHub to create an issue on your behalf. If GitHub returns issue 123, the app shows a link to #123. The original study is still available while the correction is reviewed.

The public issue contains the study title, date, location, a link to the current file, an optional link to the version read, and **Oud** and **Nieuw** HTML blocks. GitHub associates the issue with the authorizing user. Keep private notes and personal information out of proposals. The existing desktop review tool can read this format.

## Which app am I using?

The Angular app checks the host and path. A root address on `*.workers.dev` displays **★** even before sign-in. GitHub Pages displays the reader. A base path ending in `/test/` identifies the test build. **Menu → Info** shows the interface, environment, revision and start of publication for the installed build, including offline. This clock records packaging in CI, before the providers finish deployment.

Anyone can inspect the browser code or change its controls. The Worker validates the session and both access lists before handling a review request. It calls a fixed repository and can dispatch only `review.yml` on `master`. GitHub checks the signed-in user's permissions and the installation permissions. The app registration's Actions write permission is broader than dispatching a single workflow. Limit installation to this repository and protect access to Worker deployments.

## What the Worker does

A Cloudflare Worker is a small program running on Cloudflare. It serves the editor homepage and handles API requests on the same address as the editor. Cloudflare also serves the static app and study files. The browser never has to store a GitHub access token to publish.

| Route | What it does |
| --- | --- |
| `GET /api/login` | Starts GitHub sign-in. Creates a random login reference and a one-time proof for this browser. |
| `GET /api/callback` | Checks the returned login reference, exchanges GitHub’s temporary code for a user token, asks GitHub who signed in, and checks the numeric account ID against the approved list. Only approved accounts receive an editor session. |
| `GET /api/session` | Returns the signed-in editor’s own numeric ID and, for approved reviewers, `reviewer: true`. The app uses the ID to match pending proposals. |
| `GET /api/redactie` and `GET /api/redactie/batch` | List open issues or check the complete preview selection for a reviewer. |
| `GET /api/redactie/preview` | Check whether a preview has been requested or is still running. Redactie checks again every 15 seconds while the workflow is active. |
| `GET /api/redactie/publication` | Match the current test site to one open automation PR in this repository. Check the build, deployment, commit and GitHub merge state. |
| `POST /api/redactie` | Change a label, close an issue, start a preview or confirm a merge. The Worker checks GitHub Actions before dispatch. A shared 30-second reservation covers simultaneous requests. Publishing rechecks the PR and the live revision, marks a confirmed draft ready, checks GitHub again and requests a merge pinned to that head SHA. |
| `POST /api/issues` | Checks the session, account, request and study. Builds a fixed issue title and body, submits them to the configured GitHub repository and returns the issue number. |
| `POST /api/logout` | Deletes the current server session and clears its browser cookie. |

Each approved account has its own **Durable Object**, a small persistent store inside Cloudflare. Its job is to remember active sessions and which submissions have already been handled. A separate shared object in the same binding stores the approved hash per issue. Only reviewer operations can record an approval. Removing a label or closing through Redactie clears it. The session and approval routes are internal to the binding. The public router exposes only the API operations above.

Redactie stores the SHA-256 hash of the issue number, title and body when a reviewer adds the label. The preview workflow requires the exact issue numbers and hashes and checks the fetched text before applying it. Repository writers are trusted. They can supply workflow inputs directly or push a preview branch. Restrict write access accordingly.

### What the Worker checks before publishing

- The configured HTTPS address must match. A valid session must belong to a currently approved numeric GitHub ID. The editor ID on the proposal must match that session.
- The Worker accepts JSON writes from the configured origin. It checks the declared body size against 60,000 bytes and checks the decoded text against 60,000 characters after reading it. The second check happens after buffering, so it is not a streaming limit.
- The path must match an allowed study path in the deployed catalog. The original paragraph must occur exactly once in the deployed file at the specified line. A stale or ambiguous proposal can therefore be rejected.
- Each proposal targets one unique paragraph or list item. An empty replacement deletes it. Text edits preserve emphasis. HTML edits may replace the selection with one or more blocks of the same type using balanced `strong`, `em`, line breaks and internal Bible links. New verse links must use the exact internal target derived from the displayed reference. The Worker checks the format of the supplied date and revision. It gets the study title from its own catalog and uses the repository configured in the source.
- The Worker creates an issue with a title and body. It has no endpoint for arbitrary GitHub commands, source file updates, merging or deployment. The desktop review tool checks the proposal again because an issue can be edited after publication.

These checks protect the submission process. A person still reviews the meaning, accuracy and suitability of the proposed text. The editor allowlist controls this Worker. GitHub’s own repository settings determine who can open an issue directly on GitHub.

## How communication is protected

1. **Encrypted connections.** The browser connects to the editor over HTTPS. The Worker connects to GitHub over HTTPS. Cloudflare processes the proposal and GitHub receives the text for publication. These services can read the data they process.
2. **GitHub sign-in.** The app uses the GitHub App authorization code flow. A random value called `state` ties the callback to the browser that started login. PKCE adds a second check so a copied authorization code alone is insufficient. The Worker exchanges the code on the server and obtains the actual user ID from GitHub.
3. **Server-side access checks.** The Worker checks the numeric allowlist again on every protected request. A browser changing its displayed ID cannot grant itself access. A GitHub user token can exercise only permissions shared by the user and the GitHub App. Phone review adds Actions read/write to Issues read/write and mandatory metadata on the education repository.
4. **Browser session.** The browser receives a session reference consisting of the account ID and a random value. The cookie uses the `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax` and `Path=/`. Browser JavaScript cannot read it. The browser sends it to the editor host over HTTPS. Someone who obtains a valid session cookie can use that session, so treat it like a password.
5. **Cross-site protection.** The frontend sends same-origin requests. The server requires the exact origin and JSON content type on publication and logout. The app restricts scripts and network connections to its own origin. Worker responses ask browsers to avoid caching API data. The offline service worker caches the published files and leaves API calls to the network.

A compromised editor device or malicious code deployed to the editor site could act through a signed-in session. Protect GitHub and Cloudflare administrator accounts with two-factor authentication and limit who can deploy the Worker.

## Where the credentials and data live

| Item | Location and lifetime |
| --- | --- |
| `CLIENT_SECRET` | Generated in GitHub App settings and stored as a Cloudflare Worker secret. The Worker uses it to exchange an authorization code. Keep it out of the Angular bundle, source control, screenshots and chat. |
| `CLIENT_ID`, `ORIGIN`, `EDITOR_IDS` | Stored as Worker secrets for configuration. The client ID identifies the GitHub App and appears in the login URL. The origin is the public site address. The approved numeric ID list controls publication. None of these three values alone authenticates an editor. |
| `REVIEWER_IDS` | Optional Worker secret. Each issue management and preview request requires a valid session and membership in **both** lists. Neither list is sent to Angular. |
| Login cookie | The browser holds the temporary login state and PKCE verifier in a protected cookie for up to 10 minutes. The callback clears it on a normal return. A short-lived code travels in the callback URL. Treat callback URLs as sensitive. |
| GitHub user access token | The Worker receives it from GitHub. For an approved editor it stores the token with the session in a Cloudflare Durable Object. Cloudflare encrypts that storage at rest. The Worker can read the token while processing a request. It discards refresh tokens. |
| Editor session | The browser holds the protected session cookie. The server enforces a maximum of eight hours, shortened if GitHub reports a shorter lifetime. Expired sessions are rejected immediately and an alarm removes expired records later. |
| Editor ID and drafts | The browser stores an optional numeric ID in `sessionStorage` and proposals in `localStorage`. Drafts include the old and new text and can include an editor ID, request ID and confirmed issue number. They remain readable in that browser profile after logout. Signing out does not erase them. |
| Submission history | Cloudflare stores the account-specific request ID and a pending flag or confirmed issue number. The current code has no expiry for these records. It does not keep a separate server archive of proposal bodies. GitHub holds the published issues. |
| Deployment access | The `cloudflare-production` GitHub environment holds the Cloudflare deployment API token and the account ID. The production job uses them only for a push to `master` after Pages succeeds. Local Wrangler login is separate. |

**Removing access.** Update `EDITOR_IDS` in the Worker to remove an editor. This blocks subsequent protected requests once the change is active. If immediate revocation is needed, also revoke the relevant authorization in GitHub. Logout deletes the current local server session. It does not revoke the GitHub App authorization or sign out other devices. If a client secret leaks, replace it in GitHub and Cloudflare and revoke the old secret.

**Shared computers.** Use separate browser profiles for editors. The account check separates automatic publishing, but everyone using the same profile can read local proposals. Before clearing site data, check whether any offline work still needs to be sent.

## Can the app or Worker cause a denial of service?

**Yes.** A denial of service means a legitimate editor cannot use the service because resources or request allowances have been exhausted. Publishing permission and service availability are different controls. A request can consume resources even if the Worker rejects it.

| Situation | Current behavior and remaining risk |
| --- | --- |
| Ordinary reading | The Angular app checks the session when the editor opens online or reconnects. It does not poll on a timer or create issues on each keystroke. Static files served directly by Cloudflare are free. The homepage and API routes run Worker code. |
| Many offline edits or several tabs | The app sends one proposal at a time per tab. There is no delay between successful proposals or global limit across devices. A large backlog, repeated reconnects or several tabs can trigger GitHub throttling. |
| Public traffic | The homepage and login routes are public. Cloudflare automatically mitigates many DDoS attacks. The application has no explicit per-IP login rate limit, no challenge for suspicious traffic and no daily publication cap. Excess traffic could consume the free allowance even without a valid login. |
| Approved account used excessively | A compromised or careless editor can submit many distinct proposals. Each new valid request ID can create an issue. This could generate notifications, consume GitHub limits and increase Cloudflare storage use. |
| Retry after a lost response | The Worker atomically reserves a request ID before posting to GitHub. Concurrent submissions with that same ID and editor cannot both create an issue. If GitHub confirms success, a repeat returns the saved number. If the result is uncertain, the ID may remain pending indefinitely. A new edit receives a new ID, so check GitHub before resubmitting. |
| Resource limits | Some requests require reading the catalog and a full study. A body with no trustworthy length is buffered before the final size check. Session cleanup scans stored sessions. The issue records accumulate over time. These costs matter more as traffic or the number of editors grows. |

### What the free plan means

Cloudflare documents **100,000 Worker requests per account per day** on Workers Free, resetting at midnight UTC. At the limit the Worker can return error 1027. Durable Objects have separate limits, including 100,000 requests per day on Free, as well as storage and database operation limits. These are service limits, not a guarantee of uptime. Check the actual account plan and usage in the Cloudflare dashboard.

GitHub publishes general content-creation limits of 80 requests per minute and 500 per hour. Some endpoints allow fewer. Other activity on the account can contribute. A blocked request pauses publishing. The current client does not calculate a retry time from GitHub’s response.

The GitHub Pages reader has separate hosting. A Cloudflare quota problem can interrupt the editor and login while the reader remains available. A device with cached studies can continue reading and saving locally, subject to browser storage. The app must be open or reopened to resume sending.

### What to do if publishing stops

1. Keep the local proposal. Check the GitHub issues list for the study title, date and line before changing or recreating it.
2. If the session expired, sign in with the same editor account. If GitHub limits requests, wait for the limit to clear. Use **Opnieuw controleren** to check again with the same request ID.
3. If delivery remains uncertain, compare the proposed text with the issues on GitHub. A pending record cannot determine whether GitHub accepted a request whose response was lost. A new submission is a separate public action.
4. Check Cloudflare’s Worker and Durable Object usage if several editors are affected. If one account is responsible for unexpected publications, remove its approval and revoke access while investigating.

The highest-priority improvements would be rate limits for login and publication, a per-editor publication cap, bounded request reads, and a way to reconcile uncertain submissions. A retention policy for issue markers must preserve protection against delayed retries. These are recommendations. They are outside the current implementation.

## Implementation and verification

- [Angular editor](../src/review-component.ts) and [dialog](../src/review.html) handle editing, storage, sign-in state, offline sending and feedback.
- [Browser API client](../src/publication.ts) sends requests and interprets results. [Issue formatting](../src/review.ts) defines the destination and the shared manual and automatic issue format.
- [Worker](../worker/index.js) handles login, authorization, proposal validation, session storage and GitHub calls. [Wrangler configuration](../wrangler.jsonc) defines the static files, API routing and Durable Object.
- [Publication tests](../tests/publication.test.mjs) cover account selection, session checks, origin checks, proposal validation, duplicate handling, interrupted requests and confirmed issue numbers. [Desktop review tool](../tools/review.mjs) processes selected issues separately.
- [Manual review](../.github/workflows/review.yml) batches labeled proposals into a draft PR. [Build and deployment](../.github/workflows/build.yml) publishes the reader and preview. After a successful production Pages deployment it deploys the same build and Worker to Cloudflare. See [production access settings](automated-publication.md).

The editor owner confirmed a real sign-in and issue creation. The code review and automated tests establish how the checked-in implementation behaves. They do not measure production attack resistance, dashboard-only protections, live token settings, or Cloudflare usage.

## References

- GitHub documents the sign-in flow, PKCE and access token permissions in [Generating a user access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app).
- Cloudflare describes [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) and [Durable Object data security](https://developers.cloudflare.com/durable-objects/reference/data-security/).
- Cloudflare publishes [Worker limits](https://developers.cloudflare.com/workers/platform/limits/), [static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [DDoS protection](https://developers.cloudflare.com/ddos-protection/).
- GitHub describes [REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Cloudflare describes [Worker rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) and its per-location behavior.
