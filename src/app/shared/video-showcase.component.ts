import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, Output, QueryList, ViewChild, ViewChildren, computed, signal, viewChild } from '@angular/core';
import { HomeVideo, VideoService } from '../core/video.service';

@Component({
  selector: 'app-video-card',
  standalone: true,
  template: `
    <div class="video-card">
      <video #el class="video-card-media" [src]="video.url" loop playsinline preload="metadata"
             (play)="playing.set(true)" (pause)="playing.set(false)" (click)="togglePlay()"></video>
      <div class="video-card-controls">
        <button type="button" class="video-btn" (click)="togglePlay()" [attr.aria-label]="playing() ? 'Pause video' : 'Play video'">
          @if (playing()) {
            <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
          } @else {
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>
          }
        </button>
        <button type="button" class="video-btn" (click)="toggleMute()" [attr.aria-label]="muted() ? 'Unmute video' : 'Mute video'">
          @if (muted()) {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor"/><path d="m16 9 5 6M21 9l-5 6"/></svg>
          } @else {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>
          }
        </button>
      </div>
      @if (muted()) { <span class="video-hint">Tap the speaker for sound</span> }
      @if (video.title) { <p class="video-title">{{ video.title }}</p> }
    </div>
  `
})
export class VideoCardComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) video!: HomeVideo;
  @Output() unmuted = new EventEmitter<VideoCardComponent>();
  @ViewChild('el', { static: true }) el!: ElementRef<HTMLVideoElement>;

  readonly muted = signal(true);
  readonly playing = signal(false);
  private observer?: IntersectionObserver;
  private userPaused = false;

  ngAfterViewInit(): void {
    const v = this.el.nativeElement;
    v.muted = true;                       // browsers only allow autoplay when muted
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (!this.userPaused) void v.play().catch(() => undefined);
      } else {
        v.pause();
      }
    }, { threshold: [0, 0.5, 1] });
    this.observer.observe(v);
  }

  ngOnDestroy(): void { this.observer?.disconnect(); }

  togglePlay(): void {
    const v = this.el.nativeElement;
    if (v.paused) { this.userPaused = false; void v.play().catch(() => undefined); }
    else { this.userPaused = true; v.pause(); }
  }

  toggleMute(): void {
    const v = this.el.nativeElement;
    v.muted = !v.muted;
    this.muted.set(v.muted);
    if (!v.muted) {
      this.unmuted.emit(this);
      if (v.paused) { this.userPaused = false; void v.play().catch(() => undefined); }
    }
  }

  forceMute(): void { this.el.nativeElement.muted = true; this.muted.set(true); }
}

@Component({
  selector: 'app-video-showcase',
  standalone: true,
  imports: [VideoCardComponent],
  template: `
    @if (videos().length) {
      <section class="section-wrap content-section video-section">
        <div class="section-heading"><span class="heading-flourish">✧</span><div><p class="eyebrow">SEE IT IN MOTION</p><h2>ARUVA Moments</h2><p class="section-subtitle">A closer look at the pieces you love</p></div><span class="heading-flourish">✧</span></div>
        <div class="video-carousel">
          @if (showArrows()) {
            <button type="button" class="video-arrow video-arrow-left" [disabled]="!canLeft()" (click)="scrollBy(-1)" aria-label="Previous videos">‹</button>
          }
          <div class="video-track" #track (scroll)="update()">
            @for (video of videos(); track video.id) {
              <app-video-card [video]="video" (unmuted)="onUnmuted($event)" />
            }
          </div>
          @if (showArrows()) {
            <button type="button" class="video-arrow video-arrow-right" [disabled]="!canRight()" (click)="scrollBy(1)" aria-label="Next videos">›</button>
          }
        </div>
      </section>
    }
  `
})
export class VideoShowcaseComponent {
  readonly videos = signal<HomeVideo[]>([]);
  readonly canLeft = signal(false);
  readonly canRight = signal(false);
  readonly showArrows = computed(() => this.canLeft() || this.canRight());
  private readonly track = viewChild<ElementRef<HTMLDivElement>>('track');
  @ViewChildren(VideoCardComponent) private cards!: QueryList<VideoCardComponent>;

  constructor(private readonly service: VideoService) {
    this.service.list(false)
      .then(list => { this.videos.set(list); setTimeout(() => this.update(), 80); })
      .catch(err => console.error('Videos failed to load:', err));
  }

  @HostListener('window:resize')
  update(): void {
    const el = this.track()?.nativeElement;
    if (!el) return;
    this.canLeft.set(el.scrollLeft > 4);
    this.canRight.set(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }

  scrollBy(direction: 1 | -1): void {
    const el = this.track()?.nativeElement;
    if (el) el.scrollBy({ left: direction * el.clientWidth, behavior: 'smooth' });
  }

  /** Only one video may have sound at a time. */
  onUnmuted(active: VideoCardComponent): void {
    this.cards.forEach(card => { if (card !== active) card.forceMute(); });
  }
}
