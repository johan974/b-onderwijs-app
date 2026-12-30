# From a proposed correction to a GitHub issue

**The reader and the editor run on separate sites.** GitHub Pages serves the reader. Cloudflare serves the editor and handles automatic publication. Both paths end at GitHub Issues. The two sites never exchange editor credentials or drafts.

In these diagrams, **Browser** includes the Angular app and the browser's cookie handling. **Editor store** is a Cloudflare Durable Object, one per GitHub account. It runs server-side code as well as storing data. **GitHub sign-in** and the **GitHub API** are separate from GitHub Pages.

All external connections use HTTPS. The diagrams show credential names and purposes only. An arrow marked “no app credential” means the application supplies no authentication credential on that connection.

## 1. Opening the reader or editor

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant P as GitHub Pages
    participant W as Cloudflare Worker
    participant A as Cloudflare static assets
    participant D as Editor store

    alt Reader or preview on GitHub Pages
        B->>P: GET reader and study files, no editor credential
        P-->>B: Angular app and study content
        B->>B: Save edits as local drafts
    else Editor on workers.dev
        B->>W: GET / with site cookies if present
        W->>A: Read index.html via ASSETS, no user token
        A-->>W: Editor homepage
        W-->>B: HTML with framing protection
        B->>A: GET scripts, styles and studies, matching cookies may accompany requests
        A-->>B: Static files
        B->>W: GET /api/session with session cookie if present
        alt Approved ID and valid cookie format
            W->>D: Forward request including session cookie
            D->>D: Check stored session and expiry
            D-->>W: 200 with editor ID or 401
            W-->>B: Editor ID or sign-in required
        else Missing or unapproved session
            W-->>B: 401 when signed out
        end
    end
```

The browser loads one site at a time. GitHub Pages does not forward API requests to Cloudflare. The two sites have different origins, so their browser storage is separate. The editor's cookies use path `/` and are scoped to the editor hostname. They may accompany same-host asset requests even though the files are public.

### Manual publication from GitHub Pages

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser on GitHub Pages
    participant G as GitHub website

    B->>B: Build a prefilled issue URL from the local draft
    B->>G: Open /issues/new with title and body in the URL
    Note over B,G: The browser uses GitHub's own login cookies if available
    G-->>B: Show the prefilled form, sign in if needed
    B->>G: User confirms Create using the GitHub web session
    G-->>B: Public issue and issue number
```

The proposal text goes to GitHub as soon as the prefilled link opens. It can appear in browser history. The user publishes the issue by submitting the form. The Worker and its editor allowlist play no role in this manual path.

## 2. Signing in to the editor

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Cloudflare Worker
    participant G as GitHub sign-in
    participant API as GitHub API
    participant D as Editor store

    B->>W: GET /api/login
    W->>W: Generate state and PKCE verifier, derive S256 challenge
    W-->>B: 303 to GitHub, set __Host-login with state and verifier
    B->>G: GET authorize with client_id, redirect_uri, state and challenge
    Note over B,G: GitHub handles its own login, MFA and consent
    G-->>B: Redirect to editor callback with temporary code and state
    B->>W: GET /api/callback with code, state and __Host-login cookie
    W->>W: Compare returned state with login cookie
    W->>G: POST access_token with CLIENT_ID, CLIENT_SECRET, code, verifier and redirect_uri
    G-->>W: User access token, expiry and optional refresh token
    W->>API: GET /user with Bearer user access token
    API-->>W: GitHub account profile including numeric ID
    W->>W: Check numeric ID against EDITOR_IDS
    alt Approved account
        W->>D: Internal POST /session with session key, user access token and expiry
        D-->>W: Session stored
        W-->>B: 303 to home, clear __Host-login and set __Host-berea
    else Account outside the list
        W-->>B: Redirect with login denied and clear __Host-login
    end
```

The browser carries the short-lived authorization code back to the Worker. **The GitHub client secret travels only from the Worker to GitHub's token endpoint.** The server receives the GitHub user token. The app ignores any refresh token. The internal `/session` operation uses the private `EDITORS` binding. The public browser route `GET /api/session` can only check an existing session.

- `state` links the callback to the sign-in attempt. PKCE makes the code exchange depend on the original verifier. The browser sends the challenge to GitHub during authorization and returns the verifier to the Worker inside a protected cookie.
- `__Host-login` expires after 10 minutes. `__Host-berea` contains the numeric editor ID and a random session value. Its maximum lifetime is eight hours, shortened if GitHub reports a shorter token lifetime.
- Both cookies use `Secure`, `HttpOnly`, `SameSite=Lax` and `Path=/`, with no Domain attribute. The browser manages them automatically. Angular cannot read their values. Someone holding a valid session cookie can act as that editor, so the cookie is a credential.

## 3. Publishing automatically

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Cloudflare Worker
    participant D as Editor store
    participant A as Cloudflare static assets
    participant API as GitHub API

    B->>B: Save proposal, editor ID and random request ID locally
    opt Offline
        B->>B: Keep queued until the app is online and open
    end
    B->>W: GET /api/session with __Host-berea
    W->>D: Forward session cookie after checking the allowlist
    D-->>W: Valid editor ID or 401
    W-->>B: Editor ID or sign-in required
    Note over B,W: Continue only for a queued draft belonging to this editor
    B->>W: POST /api/issues with __Host-berea, Origin and proposal JSON
    W->>W: Check HTTPS host, origin, JSON type, size and allowed ID
    W->>D: Forward request including session cookie and proposal
    D->>D: Verify session expiry, editor ID and request ID
    alt Already published for this request ID
        D-->>W: 200 with saved issue number
        W-->>B: Reuse that number
    else Submission already pending
        D-->>W: 409, outcome uncertain
        W-->>B: Check GitHub before resubmitting
    else New request
        D->>A: Read catalog and study via ASSETS, no editor credentials
        A-->>D: Deployed catalog and source HTML
        D->>D: Validate paragraph and markup, atomically reserve request ID
        D->>API: POST /repos/owner/repo/issues with Bearer user token, title and body
        API-->>D: 201 with GitHub issue data
        D->>D: Store issue number for this request ID
        D-->>W: 201 with issue number
        W-->>B: Issue number only
        B->>B: Save number locally and show the public issue link
    end
```

The last branch shows a valid proposal whose reservation succeeds. A stale paragraph or incompatible markup returns `422`. An invalid or expired session stops automatic publication. The app keeps the proposal locally. A simultaneous request that loses the reservation receives `409`.

The Worker builds the issue from a fixed repository, the deployed study title, file location, date, optional revision, and old and new HTML. The request ID stays within the browser and Cloudflare. GitHub sees the issue title and body and the authorizing user's identity. The issue is **public**. A reviewer still decides whether the proposed edit becomes part of a study.

**If the response is lost:** the same editor and request ID can recover a stored issue number. If Cloudflare has only a pending record, the app cannot determine whether GitHub accepted the proposal. Check the existing issues before making a new submission. Editing and saving again generates a fresh ID.

## 4. Signing out

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Cloudflare Worker
    participant D as Editor store

    B->>B: Clear remembered editor ID in sessionStorage
    B->>W: POST /api/logout with __Host-berea and Origin
    W->>W: Check origin, JSON content type and approved ID
    W->>D: Forward session cookie
    D->>D: Delete this session and its stored token
    D-->>W: Set-Cookie expires __Host-berea
    W-->>B: 200 with cookie deletion
```

This ends the current editor session. GitHub's own login, the GitHub App authorization, other devices, local drafts and previously published issues have separate lifetimes. If the network fails during logout, the server session may remain valid until it expires. The app reports an unconfirmed logout.

## 5. Which credentials cross each connection?

The arrows below show the actual direction of travel. Public identifiers help select an account or app. Only the server can decide whether a session is authorized.

| Sender → receiver | What crosses the connection | How it is used |
| --- | --- | --- |
| Browser ↔ GitHub Pages | Public site files and study requests. No editor credential. | Load the reader or preview. |
| Browser ↔ GitHub website | GitHub's own web session cookies, managed by the browser. The manual path includes proposal text in the URL. | Sign in to GitHub, authorize the editor, or submit the manual issue form. |
| Worker → browser → GitHub | Public client ID, callback URL, random state, PKCE challenge and method. | Start authorization. The Worker sets the temporary login cookie for its own host. |
| GitHub → browser → Worker | Temporary authorization code and state in the callback URL. The browser adds the login cookie containing state and verifier when it returns to the editor. | Prove this is the same sign-in attempt. Treat the full callback URL as sensitive. |
| Worker → GitHub token endpoint | Client ID, **client secret**, temporary code, PKCE verifier and callback URL over HTTPS. | Exchange the code for a user access token. |
| GitHub token endpoint → Worker | **User access token**, expiration information and, if issued, a refresh token. | The Worker uses the access token and discards the refresh token. |
| Worker → GitHub API | `Authorization: Bearer <user access token>` on `GET /user`. | Retrieve the authenticated account ID before approving the session. |
| Worker → editor store | On sign-in, session key, GitHub user access token and expiry. On subsequent protected requests, the original request including the session cookie. | Store and verify sessions through the private Durable Object binding. |
| Worker ↔ browser | `__Host-login` during sign-in, then `__Host-berea` for the session. The session endpoint returns the numeric ID to Angular. | The browser handles cookies. The ID is a display and queue-selection hint. |
| Browser → editor store through Worker | Session cookie, numeric editor ID, request ID and proposal JSON. | Authorize and validate the submission. A request ID prevents repeats and grants no access. |
| Worker or editor store ↔ Cloudflare assets | Internal `ASSETS` binding and file paths. No GitHub token or editor cookie is added to these internal reads. | Serve the homepage and verify the source paragraph against deployed files. |
| Editor store → GitHub API | `Authorization: Bearer <user access token>` plus issue title and body. | Create the issue on behalf of the editor. |
| GitHub API → editor store → Worker → browser | GitHub returns the created issue to the store. Only the confirmed issue number is returned to the browser on success. | Display the public link and remember the result. |

**Storage boundaries.** Cloudflare supplies `CLIENT_SECRET`, `CLIENT_ID`, `ORIGIN` and `EDITOR_IDS` to server code as Worker secrets. Only `CLIENT_SECRET` is a confidential GitHub App credential. The ID list stays server-side, although a signed-in editor receives their own ID. Cloudflare stores the user token with the session. It also retains pending request markers and confirmed issue numbers. The browser stores drafts in `localStorage` and an optional editor ID in `sessionStorage`. Anyone using the same browser profile can read drafts after logout.

## 6. Deployment credentials travel separately

```mermaid
sequenceDiagram
    autonumber
    participant R as GitHub Actions runner
    participant G as GitHub Actions and Pages
    participant D as Protected deployment job
    participant C as Cloudflare

    G-->>R: Job-scoped GITHUB_TOKEN and short-lived OIDC identity
    R->>G: Deploy Pages artifact with job authorization and OIDC proof
    G-->>R: Pages deployment result
    opt Successful Pages deployment on push to master
        G->>D: Supply production artifact and master source
        D->>G: Verify latest master SHA with read-only job token
        G-->>D: Current SHA and environment credentials
        D->>D: Verify the catalog revision
        D->>C: Wrangler deploy with API token, account ID, Worker and built editor files
        C-->>D: Deployment confirmation
    end
```

The deployment job uses the `cloudflare-production` environment. GitHub provides its API token to the Wrangler step. GitHub App runtime secrets live in the existing Worker. Manual preview runs publish to Pages only. See [automated publication](automated-publication.md) for permissions and recovery.

## Code and references

- [Angular editor](../src/review-component.ts), [API client](../src/publication.ts), [issue format and manual link](../src/review.ts)
- [Worker and editor store](../worker/index.js), [Cloudflare bindings](../wrangler.jsonc), [GitHub Pages workflow](../.github/workflows/build.yml)
- [Security and availability review](editor-security.md) and [setup instructions](worker-setup.md)
- [GitHub App sign-in and PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app), [GitHub Pages deployment credentials](https://github.com/actions/deploy-pages#oidc), [Cloudflare Durable Object security](https://developers.cloudflare.com/durable-objects/reference/data-security/)
