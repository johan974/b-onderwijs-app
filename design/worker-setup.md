I used a relative link that didn’t open for you. Here’s the [setup guide on your computer](<X:/***/change_workflow.md:18>). You can also open `change_workflow.md` in the project folder and scroll to **Redactiesite instellen**.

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
- Give **Issues** read and write access. Keep the required metadata permission.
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

Use the Worker’s HTTPS address without a trailing slash for `ORIGIN`. For `EDITOR_IDS`, enter the approved numeric IDs separated by commas.

### 4. Verify publication

For subsequent releases, configure [automatic publication after merging to master](automated-publication.md). Wrangler login on a maintainer’s computer is needed only for initial setup or manual recovery.

Open the Worker address and go to **Menu → Mijn voorstellen → Aanmelden met GitHub**. Sign in with an approved account, make a correction, and tap **Bewaar en publiceer**. This creates a **public GitHub issue**. Check **Mijn voorstellen** for the issue number and link.
