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

// Only send our own descriptions to the app. GitHub errors can contain private details.
class CheckError extends Error {}

async function checkJson(request,step) {
  try {
    const response = await request();
    if (!response.ok) {
      if (response.status === 401) throw new CheckError('Meld je opnieuw aan met GitHub.');
      if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0') {
        throw new CheckError('De aanvraaglimiet is bereikt. Probeer het later opnieuw.');
      }
      const advice = response.status === 403 ? ' Controleer de toegang van de GitHub App.' : ' Kies Vernieuwen.';
      throw new CheckError(step+' (HTTP '+response.status+').'+advice);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof CheckError) throw error;
    throw new CheckError(step+'. Controleer je verbinding en kies Vernieuwen.');
  }
}

async function graph(github,query,variables) {
  const step = query === openReviews ? 'GitHub kon de PR-status niet ophalen' : 'GitHub kon de PR niet uit concept halen';
  const result = await checkJson(()=>github('graphql',{query,variables}),step);
  if (result.errors?.length || !result.data) {
    if (result.errors?.some(error=>error.path?.includes('statusCheckRollup'))) {
      throw new CheckError('GitHub kan de PR-controles niet lezen. Controleer Checks en Commit statuses bij de GitHub App en keur de rechten goed bij de installatie.');
    }
    if (result.errors?.some(error=>error.type === 'FORBIDDEN')) {
      throw new CheckError(step+'. Controleer de toegang van de GitHub App tot Pull requests en de installatie.');
    }
    throw new CheckError(step+'. Kies Vernieuwen of controleer de PR op GitHub.');
  }
  return result.data;
}

async function read(github,path,step) {
  return checkJson(()=>github(repo+path),step);
}

async function liveRevision() {
  // Pages is public. Never forward the reviewer's credentials to the reader.
  const data = await checkJson(()=>fetch(testSite+'catalogus.json?controle='+Date.now(),{
    redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(8000)
  }),'De testsite kon niet worden gelezen');
  if (typeof data?.revision !== 'string' || !sha.test(data.revision)) {
    throw new CheckError('Het versienummer ontbreekt op de testsite. Controleer de publicatie op GitHub Pages.');
  }
  return data.revision;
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
  const {workflow_runs:runs} = await read(github,'actions/workflows/review.yml/runs?branch=master&event=workflow_dispatch&exclude_pull_requests=true','De testbouw kon niet worden opgehaald');
  if (runs.some(run=>run.status !== 'completed') || await shared('/preview')) {
    return blocked('Er wordt een nieuwe testversie gebouwd. Wacht tot de publicatie klaar is.');
  }
  const latest = runs[0];
  let project;
  try {
    const data = await graph(github,openReviews,{owner,name});
    project = data.repository;
  } catch (error) {
    // A successful workflow alone cannot authorise a merge.
    if (!(error instanceof CheckError)) throw error;
    const message = latest?.conclusion === 'success' ? 'Laatste testbouw geslaagd. ' : '';
    return blocked(message+error.message,undefined,latest?.id);
  }
  const pulls = project.pullRequests;
  if (pulls.pageInfo.hasNextPage) return blocked('Te veel open pull requests. Controleer GitHub.');
  const reviews = pulls.nodes.filter(pr=>pr.isCrossRepository === false && pr.headRepository?.nameWithOwner === repository
    && pr.author?.__typename === 'Bot' && ['github-actions','github-actions[bot]'].includes(pr.author.login)
    && /^feature\/review-[1-9]\d*(?:-[1-9]\d*)*$/.test(pr.headRefName));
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
  const {workflow_runs:pushes} = await read(github,'actions/workflows/build.yml/runs?event=push&branch='+branch+'&per_page=1','De laatste bouw van de reviewbranch kon niet worden opgehaald');
  const pushed = pushes[0]?.head_sha === pr.headRefOid;
  const run = pushed ? pushes[0] : latest;
  if (!Number.isSafeInteger(run?.id) || run.id < 1) return blocked('Geen bouw gevonden voor deze testversie.',number);
  if (run.status !== 'completed') return blocked('De testversie wordt nog gebouwd.',number,run.id);
  if (run.conclusion !== 'success') return blocked('De bouw of publicatie is mislukt. Bekijk GitHub Actions.',number,run.id);
  if (revision !== pr.headRefOid) return blocked('Op de testsite staat een andere versie dan de laatste PR-commit.',number,run.id);
  if (!pushed && run.head_sha !== pr.baseRefOid) return blocked('Master is gewijzigd. Werk de reviewbranch bij en test opnieuw.',number,run.id);
  if (pushed) {
    const diff = await read(github,'compare/'+pr.baseRefOid+'...'+revision+'?per_page=1','GitHub kon de reviewbranch niet vergelijken met master');
    if (diff.behind_by !== 0 || diff.status !== 'ahead') {
      return blocked('Werk de reviewbranch eerst bij met master en test opnieuw.',number,run.id);
    }
  }
  const {jobs} = await read(github,'actions/runs/'+run.id+'/jobs','De stappen van de publicatie op GitHub Pages konden niet worden opgehaald');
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
  try {
    return await verifyPublication(github,shared,confirmation);
  } catch (error) {
    if (!(error instanceof CheckError)) throw error;
    if (confirmation) return Response.json({message:error.message},{status:409});
    return Response.json(blocked(error.message));
  }
}

async function verifyPublication(github,shared,confirmation) {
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
