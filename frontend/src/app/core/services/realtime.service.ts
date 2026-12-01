import { Injectable, OnDestroy, effect, inject } from '@angular/core';
import { Observable, Subject, Subscription, filter, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { mockEvents } from '../mock/mock-db';
import { Message } from '../models';

export type RealtimeEvent =
  | { type: 'message'; message: Message }
  | { type: 'notification' };

/**
 * Real-time channel (Django Channels / WebSockets, spec §7).
 * One socket per session: ws://<host>/ws/events/?token=<access>.
 * In mock mode events come from the in-browser mock backend.
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService implements OnDestroy {
  private auth = inject(AuthService);
  private events$ = new Subject<RealtimeEvent>();
  private socket?: WebSocket;
  private mockSub?: Subscription;
  private retry = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;

  readonly messages$: Observable<Message> = this.events$.pipe(
    filter((e): e is Extract<RealtimeEvent, { type: 'message' }> => e.type === 'message'),
    map(e => e.message),
  );
  readonly notifications$ = this.events$.pipe(filter(e => e.type === 'notification'));

  constructor() {
    effect(() => {
      const user = this.auth.user();
      this.disconnect();
      if (user) this.connect(user.id);
    });
  }

  private connect(userId: string): void {
    if (environment.useMockApi) {
      this.mockSub = mockEvents.subscribe(e => {
        if (e.type === 'message') this.events$.next(e);
        else if (e.userId === userId) this.events$.next({ type: 'notification' });
      });
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const base = environment.wsUrl.startsWith('ws') ? environment.wsUrl : `${proto}://${location.host}${environment.wsUrl}`;
    this.socket = new WebSocket(`${base}/events/?token=${encodeURIComponent(this.auth.token ?? '')}`);
    this.socket.onopen = () => (this.retry = 0);
    this.socket.onmessage = ev => {
      try { this.events$.next(JSON.parse(ev.data) as RealtimeEvent); } catch { /* ignore malformed */ }
    };
    this.socket.onclose = () => {
      if (!this.auth.user()) return;
      const wait = Math.min(30000, 1000 * 2 ** this.retry++);
      this.retryTimer = setTimeout(() => this.auth.user() && this.connect(userId), wait);
    };
  }

  private disconnect(): void {
    this.mockSub?.unsubscribe();
    this.mockSub = undefined;
    clearTimeout(this.retryTimer);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = undefined;
    }
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
