import { Component, inject, signal } from '@angular/core';
import { errorMessage } from '../../core/mappers';
import { NotificationService } from '../../core/notification.service';
import { LookService, LookSlide, MAX_LOOK_SLIDES } from '../../core/look.service';

@Component({
    selector: 'app-admin-look-slides',
    standalone: true,
    template: `
    <div class="admin-panel-card mt-8">
      <div class="admin-panel-heading">
        <div><h3>Photo slider <span>{{ slides().length }}/{{ max }}</span></h3><p>Shown full-width below “New Arrivals”. Add a name (like PARTY WEAR) and an optional link for each photo.</p></div>
      </div>
      @if (slides().length < max) {
        <div class="admin-editor-grid">
          <label class="admin-field full-span">Add photos (you can select many at once)
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple (change)="onFiles($event)" [disabled]="busy()" />
            <small>{{ status() || ('Vertical photos (4:5) look best. You can add ' + (max - slides().length) + ' more. Photos are shrunk automatically.') }}</small>
          </label>
        </div>
      } @else {
        <p class="admin-video-note">Maximum {{ max }} photos. Delete one to add a new photo.</p>
      }
      <div class="admin-look-grid">
        @for (slide of slides(); track slide.id; let i = $index) {
          <article class="admin-look-card" [class.is-hidden]="!slide.active">
            <img [src]="slide.url" [alt]="slide.title || 'Slide ' + (i + 1)" loading="lazy" />
            <span class="admin-look-number">{{ i + 1 }}</span>
            <input class="admin-look-input" placeholder="Name e.g. PARTY WEAR" [value]="slide.title" (change)="saveText(slide, 'title', $any($event.target).value)" />
            <input class="admin-look-input" placeholder="Link e.g. /collections/earrings" [value]="slide.link" (change)="saveText(slide, 'link', $any($event.target).value)" />
            <div class="admin-look-actions">
              <button type="button" (click)="move(i, -1)" [disabled]="i === 0" aria-label="Move earlier">←</button>
              <button type="button" (click)="move(i, 1)" [disabled]="i === slides().length - 1" aria-label="Move later">→</button>
              <button type="button" (click)="toggle(slide)">{{ slide.active ? 'Hide' : 'Show' }}</button>
              <button type="button" class="delete-action" (click)="remove(slide)">Delete</button>
            </div>
          </article>
        } @empty {
          <div class="admin-empty"><span>▧</span><h3>No photos added</h3><p>Choose photos above to build the slider.</p></div>
        }
      </div>
    </div>
  `
})
export class AdminLookSlidesComponent {
    private readonly service = inject(LookService);
    private readonly notice = inject(NotificationService);
    readonly max = MAX_LOOK_SLIDES;
    readonly slides = signal<LookSlide[]>([]);
    readonly busy = signal(false);
    readonly status = signal('');

    constructor() { void this.reload(); }

    private async reload(): Promise<void> {
        try { this.slides.set(await this.service.list(true)); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not load the photos. Did you run the SQL?')); }
    }

    async onFiles(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        let files = Array.from(input.files ?? []);
        input.value = '';
        if (!files.length) return;
        const room = this.max - this.slides().length;
        if (files.length > room) { this.notice.show(`Only ${room} more photos fit. Adding the first ${room}.`); files = files.slice(0, room); }
        this.busy.set(true);
        let done = 0;
        try {
            let next = this.slides().reduce((m, s) => Math.max(m, s.sortOrder), -1) + 1;
            for (const file of files) {
                this.status.set(`Uploading ${done + 1} of ${files.length}… please wait, do not close this page.`);
                await this.service.addPhoto(file, next++);
                done++;
            }
            this.notice.show(`${done} photo${done === 1 ? '' : 's'} added`);
        } catch (e) {
            this.notice.show(errorMessage(e, 'Photo upload failed.'));
        } finally {
            this.status.set(''); this.busy.set(false);
            await this.reload();
        }
    }

    async saveText(slide: LookSlide, field: 'title' | 'link', value: string): Promise<void> {
        const text = value.trim();
        if (field === 'link' && text && !text.startsWith('/') && !/^https?:\/\//i.test(text)) {
            this.notice.show('The link should start with “/” (inside your store) or “https://”.');
            await this.reload(); return;
        }
        try { await this.service.update(slide.id, { [field]: text || null }); this.notice.show('Saved'); await this.reload(); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not save.')); }
    }

    async toggle(slide: LookSlide): Promise<void> {
        try { await this.service.update(slide.id, { is_active: !slide.active }); await this.reload(); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not update the photo.')); }
    }

    async move(i: number, direction: -1 | 1): Promise<void> {
        const list = [...this.slides()];
        const j = i + direction;
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        try {
            await Promise.all(list.map((s, k) => s.sortOrder === k ? null : this.service.update(s.id, { sort_order: k })));
            await this.reload();
        } catch (e) { this.notice.show(errorMessage(e, 'Could not change the order.')); }
    }

    async remove(slide: LookSlide): Promise<void> {
        if (!confirm('Delete this photo?')) return;
        try { await this.service.remove(slide); this.notice.show('Photo removed'); await this.reload(); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not delete the photo.')); }
    }
}