import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  readonly message = signal('');
  readonly visible = signal(false);
  private closeHandle?: ReturnType<typeof setTimeout>;

  show(message: string): void {
    this.message.set(message);
    this.visible.set(true);
    if (this.closeHandle) clearTimeout(this.closeHandle);
    this.closeHandle = setTimeout(() => this.visible.set(false), 2600);
  }
}
