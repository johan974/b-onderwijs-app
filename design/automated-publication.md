# Review and publication from a phone

You can select corrections, inspect a preview and merge a pull request in a mobile browser. GitHub hosts the runners. An issue that is simply open stays in the inbox. A reviewer approves a specific version in Redactie and starts the batch there. Merging into `master` publishes both sites.

## One-time setup before merging the automation

A repository administrator sets this up once. Use the existing Cloudflare account and Worker from [the editor setup](worker-setup.md).

### 1. GitHub label and permissions

1. Open **Issues → Labels → New label**. Create `ready-for-preview` with that exact spelling. Use a description such as “Checked by an editor for the next public preview”.
2. Go to **Settings → Actions → General → Workflow permissions**. Keep the default token permissions restricted. Enable **Allow GitHub Actions to create and approve pull requests** and save. This setting allows the built-in token to create the draft. The workflow never approves or merges a PR. If an organization locks the checkbox, its administrator must allow the setting.
3. In **Settings → Pages**, keep **GitHub Actions** as the source. Keep the existing **github-pages** environment rules. The run starts on `master` and supplies the prepared commit to the preview builder. The existing `feature/*` rule covers ordinary feature pushes. Keep `master` protected by review rules. Only trusted maintainers should have write access. The preview shares a browser origin with the public reader.

### 2. A dedicated Cloudflare deployment token

1. In Cloudflare, select the account that owns the existing Worker. Copy its **Account ID** from the account overview or Workers & Pages account details.
2. Open **Manage account → Account API tokens → Create Token**. Use **Edit Cloudflare Workers** as the starting template. Give the token a recognizable name, such as `berea-redactie-master`.
3. Limit **Account Resources** to this one account. For this existing `workers.dev` site, keep the account permission **Workers Scripts → Edit** (also shown as **Write**). Remove unrelated zone, route, DNS, storage product and other account permissions. This permission can deploy Worker code across the selected account. Anyone who can replace Worker code could use its runtime credentials. Protect the token accordingly.
4. Review the scope, create the token and copy it straight into the GitHub environment secret below. If you choose an expiration date, schedule renewal before it expires. Never paste the value into chat, a file in Git or a workflow log.

### 3. Restrict production credentials to master

Go to **GitHub → Settings → Environments → New environment**. Use the exact name `cloudflare-production`. Under **Deployment branches and tags**, choose **Selected branches and tags**. Add one **Branch** rule for `master`. Save the rule before adding the token. Leave required environment reviewers off for automatic publication after PR approval.

| Section inside cloudflare-production | Name | Value |
| --- | --- | --- |
| Environment variables → Add environment variable | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| Environment secrets → Add environment secret | `CLOUDFLARE_API_TOKEN` | Deployment token created above |

Keep the editor’s runtime settings `CLIENT_ID`, `CLIENT_SECRET`, `ORIGIN` and `EDITOR_IDS` in the existing Cloudflare Worker. The deployment uses Wrangler with `--keep-vars` and the existing Durable Object binding. Configure [GitHub App permissions](worker-setup.md) for reviewers who publish from Redactie. GitHub provides a short-lived repository token for creating the branch and draft PR.

### 4. Activate and check

Merge the automation PR into `master` after review. Redactie dispatches [review.yml](../.github/workflows/review.yml) on the default branch. For the merge commit, open **Actions → Berea gemeente bouwen**. Check **build**, **deploy** (Pages) and **cloudflare**. Open the reader and the editor on your phone and check a study and sign-in. Preview runs skip **cloudflare**.

## Each batch

1. [Enable reviewer access](worker-setup.md) and open **★** on the Cloudflare site. Review the file, old text and replacement of each of the 1–20 proposals. **Label toevoegen** checks the version you saw and records a SHA-256 digest of the issue number, title and body. For existing labels without an approval and for changed issues, use **Label verwijderen**, refresh and review before adding the label again. **Issue sluiten** rejects an issue after confirmation.
2. Choose **Testversie bouwen**, check the complete list, then choose **Testversie starten**. The Worker verifies the confirmed versions and sends the sorted issue numbers and hashes to the workflow on `master`. The workflow compares the labels and hashes with the GitHub responses it uses for edits. An unapproved change stops the batch before any branch is created. Follow the run link.
3. Example: #24 and #23 produce `feature/review-23-24` and one draft PR targeting `master`. The branch contains the study edits and any missing HSV verses needed by those studies. The PR links the selected issues with `Closes`. The run summary contains the PR link. After the build, use the **Testversie** link in the Pages summary to open `/test/`.
4. Check the **Files changed** tab and the public preview. The latest Pages publication replaces the shared preview. The root stays on the stable studies. Keep the labels until merge or remove them to prepare another batch. Changing a label or editing an issue after the draft is created leaves its commit intact.
5. In **Redactie**, tap **Vernieuwen**. The green **Publiceer** button identifies the open Actions-created `feature/review-…` PR for the version currently served under `/test/`. Check the diff and the preview, then confirm **Ja, publiceer**. This marks a draft ready for review. If GitHub requires checks or approval, complete them in GitHub and refresh before confirming again. The Worker requests a merge of the confirmed commit. The resulting push to `master` starts the production workflow. Check the Pages and Cloudflare jobs before announcing publication.

The Pages job records **Testversie** followed by the full deployed SHA only if the preview includes all required HSV changes in Git. For a manually updated review branch the push workflow must also succeed. If the run proposes extra verses, merge the HSV additions into the review branch and wait for its new build. Older previews without this deployment record require a new build with the updated workflow. The shared test address can show only one PR at a time. GitHub remains available for manual review and merge.

## If a run stops

| What happened | What to do |
| --- | --- |
| Empty selection, over 20 issues, invalid proposal, changed paragraph or two edits to one paragraph | Adjust the labels or correct the proposal. Run a new batch on the latest `master`. A failed validation stops the entire batch before pushing. |
| An issue is already on an open `feature/review-…` PR | Finish that PR or remove the overlapping labels from the next selection. Merged issues are closed and drop out automatically. |
| Branch pushed but PR creation failed | Check the Actions permission in step 1. Inspect the pushed branch. If it is the unchanged bot-created branch and there is no PR, delete only that unused branch in GitHub before starting a fresh run. The workflow does not force-push. |
| Draft PR exists but its build or Pages deployment failed | Open the existing run and choose **Re-run failed jobs** to reuse the prepared commit. A fresh run with the same labels detects the open PR. For a content correction, update the branch through review or close the draft and prepare a corrected batch. |
| Cloudflare failed after Pages succeeded | The reader may already be current. Check the environment name, branch rule, account ID, API token and expiry. Re-run the failed job on the latest `master` run while the seven-day build artifact is available. The job checks both the current master SHA and the catalog revision before deploying. |

## How the workflows connect

The [review workflow](../.github/workflows/review.yml) runs the existing [review tool](../tools/review.mjs) with the repository’s temporary `GITHUB_TOKEN`. Its automated branch push does not start the usual push workflow. Instead it calls the [Pages build](../.github/workflows/pages.yml) explicitly with the new commit SHA and read access to code. Only the [push workflow](../.github/workflows/build.yml) can request an automatic HSV pull request. The preview uses a separate checkout of `master` for the root and the proposed commit for `/test/`. A shared deployment queue serializes Pages updates.

For a real push to `master`, a separate runner downloads the production artifact from the same run and checks the commit against GitHub and the built catalog. Only the Cloudflare deployment step receives the deployment token. The production environment restriction prevents access from feature branches. No proposal text is put in a shell command or workflow expression.

## Official instructions

- [GitHub Actions repository permissions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository), [deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [manual workflow runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- [Cloudflare deployment credentials](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/), [API permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/), [Wrangler deployment flags](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
