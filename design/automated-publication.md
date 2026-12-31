# Review and publication from a phone

You can select corrections, inspect a preview and merge a pull request in a mobile browser. GitHub hosts the runners. An issue that is simply open stays in the inbox. The `ready-for-preview` label selects a proposal. **Run workflow** starts one batch. Merging into `master` publishes both sites.

## One-time setup before merging the automation

A repository administrator sets this up once. Use the existing Cloudflare account and Worker from [the editor setup](worker-setup.md).

### 1. GitHub label and permissions

1. Open **Issues → Labels → New label**. Create `ready-for-preview` with that exact spelling. Use a description such as “Checked by an editor for the next public preview”.
2. Go to **Settings → Actions → General → Workflow permissions**. Keep the default token permissions restricted. Enable **Allow GitHub Actions to create and approve pull requests** and save. This setting allows the built-in token to create the draft. The workflow never approves or merges a PR. If an organization locks the checkbox, its administrator must allow the setting.
3. In **Settings → Pages**, keep **GitHub Actions** as the source. Keep the existing **github-pages** environment rules. The manual run starts on `master` and supplies the prepared commit to the preview builder. The existing `feature/*` rule covers ordinary feature pushes. Keep `master` protected by review rules. Only trusted maintainers should have write access. The preview shares a browser origin with the public reader.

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

Keep the editor’s runtime settings `CLIENT_ID`, `CLIENT_SECRET`, `ORIGIN` and `EDITOR_IDS` in the existing Cloudflare Worker. The deployment uses Wrangler with `--keep-vars` and the existing Durable Object binding. The GitHub App that signs editors in needs only its existing issue permissions. GitHub provides a short-lived repository token for creating the branch and draft PR.

### 4. Activate and check

Merge the automation PR into `master` after review. GitHub displays the manual button once [review.yml](../.github/workflows/review.yml) is on the default branch. For the merge commit, open **Actions → Berea gemeente bouwen**. Check **build**, **deploy** (Pages) and **cloudflare**. Open the reader and the editor on your phone and check a study and sign-in. Preview runs skip **cloudflare**.

## Each batch

On a phone, [enable reviewer access](worker-setup.md) and open **★** on the Cloudflare site. Read each proposal before tapping **Label toevoegen** or **Label verwijderen**. **Issue sluiten** asks for confirmation and closes a proposal without implementing it. **Testversie bouwen** lists all selected issue numbers, including proposals submitted manually using the reader. **Testversie starten** dispatches the same workflow as step 2 below. Follow the run link, then continue with step 3.

The Worker and the workflow compare the selected numbers with the confirmation. If the set changes, refresh the list and check again. Issue text can still change, so review the final diff. For a manual run in GitHub, leave `expected_issues` blank to use the current labels.

1. Review the full current text of each proposed change. GitHub issues can be edited. Add `ready-for-preview` to **1–20 open** `[ReviewIssue]` issues. The workflow checks the format and the original text again. Reviewers decide which changes are suitable.
2. Open **Actions → Build review preview → Run workflow**, select **master**, then tap **Run workflow**. Use the GitHub website in your phone browser if the mobile app hides this button. Running a workflow requires repository write access. The run reads the label when it starts.
3. Example: #24 and #23 produce `feature/review-23-24` and one draft PR targeting `master`. The branch contains the study edits and any missing HSV verses needed by those studies. The PR links the selected issues with `Closes`. The run summary contains the PR link. After the build, use the **Testversie** link in the Pages summary to open `/test/`.
4. Check the **Files changed** tab and the public preview. The latest Pages publication replaces the shared preview. The root stays on the stable studies. Keep the labels until merge or remove them to prepare another batch. Changing a label or editing an issue after the draft is created leaves its commit intact.
5. Choose **Ready for review**, obtain the required approval and merge. GitHub closes the linked issues. The push to `master` runs tests, builds the production app, publishes Pages and then deploys the same production files with the Worker. A direct push to `master` has the same effect, which is why the branch rule matters.

## If a run stops

| What happened | What to do |
| --- | --- |
| Empty selection, over 20 issues, invalid proposal, changed paragraph or two edits to one paragraph | Adjust the labels or correct the proposal. Run a new batch on the latest `master`. A failed validation stops the entire batch before pushing. |
| An issue is already on an open `feature/review-…` PR | Finish that PR or remove the overlapping labels from the next selection. Merged issues are closed and drop out automatically. |
| Branch pushed but PR creation failed | Check the Actions permission in step 1. Inspect the pushed branch. If it is the unchanged bot-created branch and there is no PR, delete only that unused branch in GitHub before starting a fresh run. The workflow does not force-push. |
| Draft PR exists but its build or Pages deployment failed | Open the existing run and choose **Re-run failed jobs** to reuse the prepared commit. A fresh run with the same labels detects the open PR. For a content correction, update the branch through review or close the draft and prepare a corrected batch. |
| Cloudflare failed after Pages succeeded | The reader may already be current. Check the environment name, branch rule, account ID, API token and expiry. Re-run the failed job on the latest `master` run while the seven-day build artifact is available. The job checks both the current master SHA and the catalog revision before deploying. |

## How the workflows connect

The [manual workflow](../.github/workflows/review.yml) runs the existing [review tool](../tools/review.mjs) with the repository’s temporary `GITHUB_TOKEN`. Its automated branch push does not start the usual push workflow. Instead it calls the [Pages build](../.github/workflows/pages.yml) explicitly with the new commit SHA and read access to code. Only the [push workflow](../.github/workflows/build.yml) can request an automatic HSV pull request. The preview uses a separate checkout of `master` for the root and the proposed commit for `/test/`. A shared deployment queue serializes Pages updates.

For a real push to `master`, a separate runner downloads the production artifact from the same run and checks the commit against GitHub and the built catalog. Only the Cloudflare deployment step receives the deployment token. The production environment restriction prevents access from feature branches. No proposal text is put in a shell command or workflow expression.

## Official instructions

- [GitHub Actions repository permissions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository), [deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [manual workflow runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- [Cloudflare deployment credentials](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/), [API permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/), [Wrangler deployment flags](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
