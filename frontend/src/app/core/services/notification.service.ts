import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { AppNotification } from '../models';
import { RealtimeService } from './realtime.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private url = `${environment.apiUrl}/notifications`;

  readonly items = signal<AppNotification[]>([]);
  readonly unread = computed(() => this.items().filter(n => !n.isRead).length);

  constructor() {
    effect(() => {
      if (this.auth.user()) untracked(() => this.load());
      else this.items.set([]);
    });
    inject(RealtimeService).notifications$.subscribe(() => this.load());
  }

  load(): void {
    this.http.get<AppNotification[]>(`${this.url}/`).subscribe({ next: list => this.items.set(list), error: () => void 0 });
  }

  markAllRead(): void {
    this.items.update(list => list.map(n => ({ ...n, isRead: true })));
    this.http.post(`${this.url}/read-all/`, {}).subscribe({ error: () => void 0 });
  }

  markRead(n: AppNotification): void {
    if (n.isRead) return;
    this.items.update(list => list.map(x => (x.id === n.id ? { ...x, isRead: true } : x)));
    this.http.patch(`${this.url}/${n.id}/`, { isRead: true }).subscribe({ error: () => void 0 });
  }
}
