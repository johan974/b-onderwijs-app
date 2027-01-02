import { afterNextRender, computed, effect, untracked, Component, DestroyRef, ElementRef, inject, input, output, resource, signal, viewChild } from '@angular/core';
import { activePreview, changeIssue, type Approval, type Decision, type DeskIssue, listIssues, selectedIssues,
  startPreview, builds, publicationStatus, publishReview, type PublishTarget } from './redactie';
import { github, previewLabel, testSite } from './review';

@Component({
  selector:'app-redactie',
  standalone:true,
  templateUrl:'./redactie.html'
})
export class Redactie {
  readonly online = input.required<boolean>();
  readonly editor = input.required<string>();
  readonly reviewer = input.required<boolean>();
  readonly closed = output<void>();
  readonly signIn = output<void>();
  readonly github = github;
  readonly testSite = testSite;
  readonly confirming = signal<PublishTarget | null>(null);
  readonly label = previewLabel;
  readonly builds = builds;
  readonly issues = signal<DeskIssue[]>([]);
  readonly page = signal(1);
  readonly more = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  readonly closing = signal<DeskIssue | null>(null);
  readonly selection = signal<Approval[]>([]);
  readonly run = signal('');
  readonly preview = resource({
    params:()=>this.online() && this.reviewer() ? true : undefined,
    loader:({abortSignal})=>activePreview(abortSignal)
  });
  readonly canBuild = computed(()=>this.preview.hasValue() && !this.preview.isLoading() && !this.preview.value());
  readonly publication = resource({
    params:()=>this.canBuild() ? true : undefined,
    loader:({abortSignal})=>publicationStatus(abortSignal)
  });
  readonly target = computed(()=>{
    const data = this.publication.hasValue() ? this.publication.value() : null;
    return data?.ready === true && !this.publication.isLoading() ? data : null;
  });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private readonly controller = new AbortController();
  private readonly signal = this.controller.signal;

  constructor() {
    inject(DestroyRef).onDestroy(()=>this.controller.abort());
    afterNextRender(()=>this.dialog().nativeElement.showModal());
    effect(()=>{
      if (this.online() && this.reviewer()) untracked(()=>void this.load(1));
    });
    effect(onCleanup=>{
      if (!this.preview.hasValue() || !this.preview.value() || this.preview.isLoading()) return;
      const timer = window.setTimeout(()=>this.preview.reload(),15000);
      onCleanup(()=>clearTimeout(timer));
    });
  }

  private async perform(task:()=>Promise<void>) {
    if (this.busy() || !this.online() || this.signal.aborted) return;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.closing.set(null);
    this.confirming.set(null);
    this.selection.set([]);
    try {
      await task();
    } catch (error) {
      if (!this.signal.aborted) {
        this.dialog().nativeElement.scrollTop = 0;
        this.error.set(error instanceof Error && error.name === 'Error' && error.message
          ? error.message : 'Geen bevestiging ontvangen. Controleer GitHub voor je het opnieuw probeert.');
      }
    } finally {
      if (!this.signal.aborted) this.busy.set(false);
    }
  }

  load(page:number) {
    this.preview.reload();
    return this.perform(()=>this.refreshIssues(page));
  }

  private async refreshIssues(page:number) {
    const data = await listIssues(page,this.signal);
    if (this.signal.aborted) return;
    this.issues.set(data.issues);
    this.more.set(data.more);
    this.page.set(page);
    this.dialog().nativeElement.scrollTop = 0;
  }

  change(item:DeskIssue, action:Decision) {
    return this.perform(async ()=>{
      await changeIssue(action,item,this.signal);
      if (this.signal.aborted) return;
      this.issues.update(items=>action==='close' ? items.filter(i=>i!==item)
        : items.map(i=>i===item ? {...i,ready:action==='add',approved:action==='add'} : i));
      const feedback = {add:'geselecteerd voor de testversie',remove:'uit de selectie gehaald',close:'gesloten'};
      this.message.set('Issue #'+item.number+' '+feedback[action]+'.');
    });
  }

  checkSelection() {
    if (!this.canBuild()) return;
    return this.perform(async ()=>{
      const selection = await selectedIssues(this.signal);
      if (this.signal.aborted) return;
      this.selection.set(selection);
      if (!selection.length) this.message.set('Voeg eerst het label '+previewLabel+' toe aan een open voorstel.');
      this.dialog().nativeElement.scrollTop = 0;
    });
  }

  build() {
    const selection = this.selection();
    if (!selection.length || !this.canBuild()) return;
    return this.perform(async ()=>{
      try {
        const url = await startPreview(selection,this.signal);
        if (!this.signal.aborted) this.run.set(url);
      } finally {
        if (!this.signal.aborted) this.preview.reload();
      }
    });
  }

  publish() {
    const target = this.confirming();
    if (!target || target !== this.target()) return;
    return this.perform(async ()=>{
      try {
        await publishReview(target,this.signal);
        if (this.signal.aborted) return;
        this.message.set('PR #'+target.number+' is samengevoegd. GitHub bouwt nu de productieversie.');
        this.dialog().nativeElement.scrollTop = 0;
        await this.refreshIssues(1);
      } finally {
        if (!this.signal.aborted) this.preview.reload();
      }
    });
  }
}
