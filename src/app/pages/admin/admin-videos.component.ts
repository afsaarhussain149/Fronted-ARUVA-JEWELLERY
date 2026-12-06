import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../core/mappers';
import { NotificationService } from '../../core/notification.service';
import { HomeVideo, MAX_HOME_VIDEOS, VideoService } from '../../core/video.service';

@Component({
    selector: 'app-admin-videos',
    standalone: true,
    imports: [FormsModule],
    template: `
    <div class="admin-panel-card mt-8">
      <div class="admin-panel-heading">
        <div><h3>Homepage videos <span>{{ videos().length }}/{{ max }}</span></h3><p>Shown in the “ARUVA Moments” section above New Arrivals.</p></div>
      </div>
      @if (videos().length < max) {
        <div class="admin-editor-grid">
          <label class="admin-field">Video title (optional)<input name="vtitle" [ngModel]="title()" (ngModelChange)="title.set($event)" placeholder="Festive Collection" /></label>
          <label class="admin-field">Video file (MP4 / WEBM / MOV, up to 50 MB)<input type="file" accept="video/mp4,video/webm,video/quicktime" (change)="onFile($event)" [disabled]="busy()" /><small>{{ busy() ? 'Uploading… please wait, do not close this page.' : 'The video uploads and goes live straight away.' }}</small></label>
        </div>
      } @else {
        <p class="admin-video-note">Maximum {{ max }} videos. Delete one to add a new video.</p>
      }
      <div class="admin-video-list">
        @for (video of videos(); track video.id) {
          <article class="admin-video-card">
            <video [src]="video.url" controls playsinline preload="metadata"></video>
            <div>
              <small>HOMEPAGE VIDEO{{ video.active ? '' : ' · HIDDEN' }}</small>
              <h3>{{ video.title || 'Untitled video' }}</h3>
              <div class="table-actions mt-4">
                <button type="button" (click)="toggle(video)">{{ video.active ? 'Hide' : 'Show' }}</button>
                <button type="button" class="delete-action" (click)="remove(video)">Delete</button>
              </div>
            </div>
          </article>
        } @empty {
          <div class="admin-empty"><span>▶</span><h3>No videos added</h3><p>Upload your first video above.</p></div>
        }
      </div>
    </div>
  `
})
export class AdminVideosComponent {
    private readonly service = inject(VideoService);
    private readonly notice = inject(NotificationService);
    readonly max = MAX_HOME_VIDEOS;
    readonly videos = signal<HomeVideo[]>([]);
    readonly title = signal('');
    readonly busy = signal(false);

    constructor() { void this.reload(); }

    private async reload(): Promise<void> {
        try { this.videos.set(await this.service.list(true)); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not load videos. Did you run the SQL?')); }
    }

    async onFile(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.busy.set(true);
        try {
            const next = this.videos().reduce((m, v) => Math.max(m, v.sortOrder), -1) + 1;
            await this.service.add(file, this.title(), next);
            this.title.set(''); input.value = '';
            this.notice.show('Video added');
            await this.reload();
        } catch (e) {
            this.notice.show(errorMessage(e, 'Video upload failed.'));
            input.value = '';
        } finally { this.busy.set(false); }
    }

    async toggle(video: HomeVideo): Promise<void> {
        try { await this.service.setActive(video.id, !video.active); await this.reload(); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not update the video.')); }
    }

    async remove(video: HomeVideo): Promise<void> {
        if (!confirm(`Delete this video${video.title ? ` “${video.title}”` : ''}?`)) return;
        try { await this.service.remove(video); this.notice.show('Video removed'); await this.reload(); }
        catch (e) { this.notice.show(errorMessage(e, 'Could not delete the video.')); }
    }
}