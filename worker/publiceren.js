import { repository, testSite } from '../src/review.ts';

const repo = 'repos/'+repository+'/';
const [owner,name] = repository.split('/');
const sha = /^[0-9a-f]{40}$/;
const openReviews = `query($owner:String!,$name:String!) {
  repository(owner:$owner,name:$name) {
    viewerPermission
    pullRequests(first:100,states:OPEN,baseRefName:"master") {
      pageInfo { hasNextPage }
      nodes {
        id number isDraft headRefName headRefOid baseRefOid isCrossRepository
        headRepository { nameWithOwner }
        author { __typename login }
        mergeable mergeStateStatus reviewDecision
        commits(last:1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`;

const readyForReview = `mutation($id:ID!) {
  markPullRequestReadyForReview(input:{pullRequestId:$id}) {
    pullRequest { id isDraft headRefOid }
  }
}`;

async function graph(github,query,variables) {
  const response = await github('graphql',{query,variables});
  if (!response.ok) throw Error();
  const result = await response.json();
  if (result.errors?.length || !result.data) throw Error();
  return result.data;
}

async function read(github,path) {
  const response = await github(repo+path);
  if (!response.ok) throw Error();
  return response.json();
}

async function liveRevision() {
  // Pages is public. Never forward the reviewer's credentials to the reader.
  const response = await fetch(testSite+'catalogus.json?controle='+Date.now(),{
    redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) throw Error();
  const {revision} = await response.json();
  if (typeof revision !== 'string' || !sha.test(revision)) throw Error();
  return revision;
}

function blocked(message,number,run) {
  return {ready:false,message,number,run};
}

function gitBlock(pr) {
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') return 'Los eerst de samenvoegconflicten op in GitHub.';
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'Een beoordelaar heeft wijzigingen gevraagd.';
  const checks = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup;
  if (checks !== null && checks?.state !== 'SUCCESS') return 'GitHub-controles zijn nog bezig of mislukt.';
  if (pr.mergeable !== 'MERGEABLE') return 'GitHub controleert of samenvoegen mogelijk is. Kies Vernieuwen.';
  if (pr.isDraft && pr.mergeStateStatus === 'DRAFT') return '';
  if (pr.reviewDecision === 'REVIEW_REQUIRED') return 'GitHub vereist eerst goedkeuring van de PR.';
  if (pr.mergeStateStatus !== 'CLEAN') return 'GitHub blokkeert samenvoegen. Controleer de PR en de branchregels.';
  return '';
}

async function candidate(github,shared) {
  const {repository:project} = await graph(github,openReviews,{owner,name});
  const pulls = project.pullRequests;
  if (pulls.pageInfo.hasNextPage) return blocked('Te veel open pull requests. Controleer GitHub.');
  const reviews = pulls.nodes.filter(pr=>pr.isCrossRepository === false && pr.headRepository?.nameWithOwner === repository
    && pr.author?.__typename === 'Bot' && ['github-actions','github-actions[bot]'].includes(pr.author.login)
    && /^feature\/review-[1-9]\d*(?:-[1-9]\d*)*$/.test(pr.headRefName));
  const {workflow_runs:runs} = await read(github,'actions/workflows/review.yml/runs?branch=master&event=workflow_dispatch&exclude_pull_requests=true');
  if (runs.some(run=>run.status !== 'completed') || await shared('/preview')) {
    return blocked('Er wordt een nieuwe testversie gebouwd. Wacht tot de publicatie klaar is.');
  }
  const latest = runs[0];
  if (!reviews.length) {
    if (latest?.conclusion === 'failure') return blocked('De bouw is mislukt. Bekijk de fout in GitHub Actions.',undefined,latest.id);
    return blocked('Er staat geen review-PR open voor publicatie.');
  }
  if (!['ADMIN','MAINTAIN','WRITE'].includes(project.viewerPermission)) return blocked('Je hebt schrijfrechten nodig om te publiceren.');
  const revision = await liveRevision();
  const matching = reviews.filter(pr=>pr.headRefOid === revision);
  const pr = matching.length === 1 ? matching[0] : reviews.length === 1 ? reviews[0] : null;
  if (!pr) return blocked('De testsite komt niet overeen met één open review-PR.');
  const number = pr.number;
  if (!Number.isSafeInteger(number) || number < 1 || typeof pr.isDraft !== 'boolean'
      || typeof pr.id !== 'string' || !pr.id || !sha.test(pr.headRefOid) || !sha.test(pr.baseRefOid)) throw Error();

  // A later push to the review branch runs build.yml. The automated creation
  // runs review.yml on master and passes the PR SHA to the reusable Pages job.
  const branch = encodeURIComponent(pr.headRefName);
  const {workflow_runs:pushes} = await read(github,'actions/workflows/build.yml/runs?event=push&branch='+branch+'&per_page=1');
  const pushed = pushes[0]?.head_sha === pr.headRefOid;
  const run = pushed ? pushes[0] : latest;
  if (!Number.isSafeInteger(run?.id) || run.id < 1) return blocked('Geen bouw gevonden voor deze testversie.',number);
  if (run.status !== 'completed') return blocked('De testversie wordt nog gebouwd.',number,run.id);
  if (run.conclusion !== 'success') return blocked('De bouw of publicatie is mislukt. Bekijk GitHub Actions.',number,run.id);
  if (revision !== pr.headRefOid) return blocked('Op de testsite staat een andere versie dan de laatste PR-commit.',number,run.id);
  if (!pushed && run.head_sha !== pr.baseRefOid) return blocked('Master is gewijzigd. Werk de reviewbranch bij en test opnieuw.',number,run.id);
  if (pushed) {
    const diff = await read(github,'compare/'+pr.baseRefOid+'...'+revision+'?per_page=1');
    if (diff.behind_by !== 0 || diff.status !== 'ahead') {
      return blocked('Werk de reviewbranch eerst bij met master en test opnieuw.',number,run.id);
    }
  }
  const {jobs} = await read(github,'actions/runs/'+run.id+'/jobs');
  const deployed = jobs.find(job=>job.name === (pushed ? 'pages' : 'preview')+' / deploy');
  if (deployed?.conclusion !== 'success' || !deployed.steps.some(step=>
      step.name === 'Testversie '+revision && step.conclusion === 'success')) {
    return blocked('De bouw bevestigt deze commit met alle HSV-aanvullingen nog niet. Controleer de PR en bouw opnieuw.',number,run.id);
  }
  const reason = gitBlock(pr);
  if (reason) return blocked(reason,number,run.id);
  return {ready:true,number,branch:pr.headRefName,sha:revision,base:pr.baseRefOid,draft:pr.isDraft,run:run.id,id:pr.id};
}

export async function publication(github,shared,confirmation) {
  if (confirmation && (!Number.isSafeInteger(confirmation.number) || confirmation.number < 1 ||
      typeof confirmation.draft !== 'boolean' || typeof confirmation.sha !== 'string' || !sha.test(confirmation.sha)
      || typeof confirmation.base !== 'string' || !sha.test(confirmation.base))) {
    return Response.json({message:'Ongeldige bevestiging.'},{status:400});
  }
  const status = await candidate(github,shared);
  const {id,...publicStatus} = status;
  if (!confirmation) return Response.json(publicStatus);
  if (!status.ready || confirmation.number !== status.number || confirmation.sha !== status.sha ||
      confirmation.base !== status.base || confirmation.draft !== status.draft) {
    return Response.json({message:status.message || 'De PR is gewijzigd. Vernieuw en controleer de testversie opnieuw.'},{status:409});
  }
  if (status.draft) {
    const data = await graph(github,readyForReview,{id});
    const updated = data.markPullRequestReadyForReview?.pullRequest;
    if (updated?.id !== id || updated.isDraft !== false || updated.headRefOid !== status.sha) throw Error();
    const checked = await candidate(github,shared);
    if (!checked.ready || checked.id !== id || checked.sha !== status.sha || checked.base !== status.base || checked.draft) {
      return Response.json({message:checked.message || 'De PR is uit concept. Vernieuw en controleer GitHub voor je verdergaat.'},{status:409});
    }
  }
  const response = await github(repo+'pulls/'+status.number+'/merge',{sha:status.sha,merge_method:'merge'},'PUT');
  if (!response.ok || (await response.json()).merged !== true) {
    return Response.json({message:'Samenvoegen niet bevestigd. Controleer de PR, rechten en vereiste controles op GitHub.'},{status:409});
  }
  return Response.json({merged:true});
}
