import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LookService, LookSlide } from '../core/look.service';

interface LookItem { slide: LookSlide; index: number; off: number; transform: string; opacity: number; z: number; load: boolean; }

// How each position (distance from the centre) is placed: sideways shift (x card-widths), scale and tilt.
const STEPS = [
    { x: 0, s: 1, r: 0 },
    { x: 0.86, s: 0.84, r: 16 },
    { x: 1.62, s: 0.74, r: 22 },
    { x: 2.2, s: 0.6, r: 26 }
];

@Component({
    selector: 'app-look-carousel',
    standalone: true,
    template: `
    @if (slides().length) {
      <section class="look-section" aria-label="Style gallery"
               (mouseenter)="paused = true" (mouseleave)="paused = false"
               (touchstart)="onTouchStart($event)" (touchend)="onTouchEnd($event)">
                       <div class="section-heading"><span class="heading-flourish">✧</span><div><p class="eyebrow">SHOP THE LOOK</p><h2>Styled with ARUVA</h2><p class="section-subtitle">Jewellery for every mood and moment</p></div><span class="heading-flourish">✧</span></div>
        <div class="look-viewport">
          @for (item of layout(); track item.slide.id) {
            <div class="look-card" [style.transform]="item.transform" [style.opacity]="item.opacity" [style.z-index]="item.z"
                 [style.pointer-events]="item.opacity ? 'auto' : 'none'" (click)="onCard(item)">
              <img [attr.src]="item.load ? item.slide.url : null" [alt]="item.slide.title || 'ARUVA style'" draggable="false" />
              @if (item.slide.title) { <span class="look-label">{{ item.slide.title }}</span> }
            </div>
          }
        </div>
        @if (slides().length > 1) {
          <button type="button" class="look-arrow look-arrow-left" (click)="step(-1)" aria-label="Previous">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>
          </button>
          <button type="button" class="look-arrow look-arrow-right" (click)="step(1)" aria-label="Next">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>
          </button>
        }
      </section>
    }
  `
})
export class LookCarouselComponent implements OnDestroy {
    private readonly service = inject(LookService);
    private readonly router = inject(Router);

    readonly slides = signal<LookSlide[]>([]);
    readonly index = signal(0);
    private readonly seen = signal<Set<number>>(new Set());
    paused = false;
    private touchX = 0;
    private suppressClick = false;
    private skipTicks = 0;
    private readonly timer: ReturnType<typeof setInterval>;

    readonly layout = computed<LookItem[]>(() => {
        const list = this.slides();
        const n = list.length;
        const centre = this.index();
        const seen = this.seen();
        return list.map((slide, i) => {
            let off = (i - centre) % n;
            if (off > n / 2) off -= n;
            if (off < -n / 2) off += n;
            const a = Math.abs(off);
            const sign = Math.sign(off);
            const p = STEPS[Math.min(a, 3)];
            return {
                slide, index: i, off,
                transform: `translateX(calc(var(--cw) * ${sign * p.x})) rotateY(${-sign * p.r}deg) scale(${p.s})`,
                opacity: a <= 2 ? 1 : 0,
                z: 10 - a,
                load: seen.has(i)
            };
        });
    });

    constructor() {
        this.service.list(false)
            .then(list => { this.slides.set(list); this.index.set(0); this.markSeen(); })
            .catch(err => console.error('Photo slider failed to load:', err));
        const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.timer = setInterval(() => {
            if (reduce || this.paused || document.hidden || this.slides().length < 2) return;
            if (this.skipTicks > 0) { this.skipTicks--; return; }
            this.go(this.index() + 1);
        }, 3600);
    }

    ngOnDestroy(): void { clearInterval(this.timer); }

    step(direction: 1 | -1): void { this.skipTicks = 1; this.go(this.index() + direction); }

    private go(target: number): void {
        const n = this.slides().length;
        if (!n) return;
        this.index.set(((target % n) + n) % n);
        this.markSeen();
    }

    /** Only photos near the centre are downloaded, so 50 photos stay light. */
    private markSeen(): void {
        const n = this.slides().length;
        const centre = this.index();
        const next = new Set(this.seen());
        for (let d = -4; d <= 4; d++) next.add((((centre + d) % n) + n) % n);
        this.seen.set(next);
    }

    onCard(item: LookItem): void {
        if (this.suppressClick) return;
        if (item.off !== 0) { this.skipTicks = 1; this.go(item.index); return; }
        const link = item.slide.link.trim();
        if (!link) return;
        if (link.startsWith('/')) void this.router.navigateByUrl(link);
        else if (/^https?:\/\//i.test(link)) window.open(link, '_blank', 'noopener');
    }

    onTouchStart(event: TouchEvent): void { this.touchX = event.changedTouches[0].clientX; }

    onTouchEnd(event: TouchEvent): void {
        const dx = event.changedTouches[0].clientX - this.touchX;
        if (Math.abs(dx) < 50) return;
        this.suppressClick = true;
        setTimeout(() => (this.suppressClick = false), 350);
        this.step(dx < 0 ? 1 : -1);
    }
}