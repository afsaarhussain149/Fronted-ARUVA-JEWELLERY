import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

/** When the visitor switches to another browser tab, the tab title blinks to win them back. */
@Injectable({ providedIn: 'root' })
export class TabAttentionService {
    private readonly doc = inject(DOCUMENT);
    private readonly messages = ['Come back! 💎', 'You left this… 💍'];   // <- change the texts here
    private readonly intervalMs = 1500;
    private original = '';
    private timer?: ReturnType<typeof setInterval>;
    private turn = 0;

    constructor() {
        this.doc.addEventListener('visibilitychange', () => (this.doc.hidden ? this.start() : this.stop()));
    }

    private start(): void {
        if (this.timer) return;
        this.original = this.doc.title;
        this.turn = 0;
        this.tick();
        this.timer = setInterval(() => this.tick(), this.intervalMs);
    }

    private tick(): void {
        this.doc.title = this.messages[this.turn++ % this.messages.length];
    }

    private stop(): void {
        if (this.timer) { clearInterval(this.timer); this.timer = undefined; }
        if (this.original) { this.doc.title = this.original; this.original = ''; }
    }
}