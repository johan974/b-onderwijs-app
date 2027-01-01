# Set up the Cloudflare editor

The same Angular app runs on GitHub Pages and Cloudflare. GitHub Pages serves the reader, including the test site. The Cloudflare address shows **★** next to the name. Anyone can open it and begin sign-in. The Worker checks who signed in before granting access.

## Upgrade an existing installation for phone review

For **Publiceer**, grant the existing GitHub App **Pull requests → Read and write**, **Contents → Read and write**, **Checks → Read-only** and **Commit statuses → Read-only**. Keep the existing Actions and Issues permissions. Approve the change on the repository installation, then sign out and back in. These permissions apply to the installed app. Limit the installation to this repository, protect `master`, require the intended reviews and checks, and keep the app and reviewers off bypass lists. Every account in both `EDITOR_IDS` and `REVIEWER_IDS` with GitHub write access can confirm a merge.

1. Deploy the reviewed changes to `master`. Check that **Build review preview** is available in GitHub Actions and the production **cloudflare** job succeeded. Follow the [preview setup](automated-publication.md) if needed.
2. In GitHub, open **Settings → Developer settings → GitHub Apps → Edit** for your existing app. Under **Permissions & events → Repository permissions**, retain **Issues → Read and write** and required metadata. Set **Actions → Read and write** and save. This allows workflow dispatch. The permission covers more than one workflow, so restrict the installation to the education repository. The Worker accepts only the review workflow on `master`.
3. As the installation owner, approve the new permissions under **Settings → Applications → Installed GitHub Apps**. Choose the app and review the permission request. The person starting builds also needs repository write access. Keep the existing callback, client ID and secret.
4. In **Cloudflare → Workers & Pages → your Worker → Settings → Variables and Secrets**, add a **Secret** named `REVIEWER_IDS`. Enter the numeric GitHub ID of each trusted reviewer, separated by commas. Each reviewer must already be in `EDITOR_IDS`. Save and deploy. Leave `REVIEWER_IDS` unset to disable the management screen’s protected functions. Remove an ID from it to withdraw review access.
5. Sign out via **Mijn voorstellen** and sign in again using **★ → Aanmelden met GitHub**. Check that the open issues load. **Testversie bouwen** shows the selection. Tap **Annuleren** to check it without starting a build.

[GitHub permission changes](https://docs.github.com/en/apps/maintaining-github-apps/modifying-a-github-app-registration) · [Workflow dispatch](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event) · [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## First installation

### 1. Deploy the editor site

Create a [free Cloudflare Workers account](https://www.cloudflare.com/products/workers/) and choose a `workers.dev` subdomain. With Node.js 24 installed, open PowerShell in the project folder and run each command in order. Stop if any command fails.

Steps: 
- Click under Build on Compute and select Workers & Pages
- Find your subdomain ending in workers.dev

```powershell
npm ci
npm test
npm run build
npx wrangler@4 login
npx wrangler@4 deploy
```

Copy the HTTPS address Wrangler prints. You’ll use it in the next two steps.

### 2. Register the GitHub App

[Register a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) under the account that owns the repository.

- Set **Homepage URL** to the Worker’s HTTPS address.
- Set **Callback URL** to that address followed by `/api/callback`.
- Keep user token expiration enabled. Disable webhooks, device flow, and authorization during installation.
- Give **Issues** read and write access. Keep the required metadata permission. For phone review, also enable **Actions → Read and write** and the **Publiceer** permissions listed above.
- Allow installation only on your account, then install the app only on the education repository.

Copy the **Client ID** and generate a **Client secret**. Keep the secret out of chat and source files.

### 3. Approve editors and configure Cloudflare

Find each approved editor’s numeric GitHub ID. Replace `USERNAME` with their GitHub username.

```powershell
gh api users/USERNAME --jq .id
```

Run these commands one at a time. Enter each value at the private prompt.

```powershell
npx wrangler@4 secret put ORIGIN
npx wrangler@4 secret put CLIENT_ID
npx wrangler@4 secret put CLIENT_SECRET
npx wrangler@4 secret put EDITOR_IDS
```

Use the Worker’s HTTPS address without a trailing slash for `ORIGIN`. For `EDITOR_IDS`, enter the approved numeric IDs separated by commas. For phone review, follow the reviewer setup above.

### 4. Verify publication

For subsequent releases, configure [automatic publication after merging to master](automated-publication.md). Wrangler login on a maintainer’s computer is needed only for initial setup or manual recovery.

Open the Worker address and go to **Menu → Mijn voorstellen → Aanmelden met GitHub**. Sign in with an approved account, make a correction, and tap **Bewaar en publiceer**. This creates a **public GitHub issue**. Check **Mijn voorstellen** for the issue number and link.
