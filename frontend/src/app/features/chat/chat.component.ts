import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Chat, Message, UserShort } from '../../core/models';
import { ChatService } from '../../core/services/chat.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/components/icon.component';
import { EmptyStateComponent } from '../../shared/components/ui.components';
import { AgoPipe } from '../../shared/pipes/format.pipes';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, RouterLink, IconComponent, EmptyStateComponent, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="chat card">
        <!-- dialogs -->
        <aside class="list">
          <div class="list-head">
            <h3>Сообщения</h3>
            @if (auth.role() === 'student') {
              <button class="btn btn-soft btn-sm" (click)="newSupportChat()"><app-icon name="plus" [size]="16" /> Новый вопрос</button>
            }
          </div>
          <div class="dialogs">
            @for (c of chats(); track c.id) {
              <a class="dlg" [class.active]="c.id === chatId()" [routerLink]="['/chat', c.id]">
                <span class="av">{{ initialsOf(c) }}</span>
                <span class="dlg-body">
                  <span class="dlg-top"><strong>{{ c.title }}</strong><small>{{ c.lastMessage?.sentAt | ago }}</small></span>
                  @if (c.relatedRequest) { <span class="rel">{{ c.relatedRequest.label }}</span> }
                  <span class="last">{{ c.lastMessage?.text ?? 'Нет сообщений' }}</span>
                </span>
                @if (c.unreadCount && c.id !== chatId()) { <span class="unread">{{ c.unreadCount }}</span> }
              </a>
            } @empty {
              <p class="muted small" style="padding: 20px">Диалогов пока нет. Напишите оператору со страницы объявления.</p>
            }
          </div>
        </aside>

        <!-- conversation -->
        <section class="conv">
          @if (active(); as c) {
            <header class="conv-head">
              <div>
                <strong>{{ c.title }}</strong>
                <span class="muted small">
                  @if (c.relatedRequest) { {{ c.relatedRequest.label }} · }
                  {{ operatorName(c) }}
                </span>
              </div>
              @if (isStaff() && operators().length > 1) {
                <label class="transfer">
                  <span class="small muted">Ответственный:</span>
                  <select class="select" [ngModel]="c.operatorId" (ngModelChange)="transfer(c, $event)">
                    <option [ngValue]="null" disabled>Не назначен</option>
                    @for (o of operators(); track o.id) { <option [ngValue]="o.id">{{ o.firstName }} {{ o.lastName }}</option> }
                  </select>
                </label>
              }
            </header>

            <div class="msgs" #scroller>
              @for (m of messages(); track m.id; let i = $index) {
                @if (i === 0 || dayOf(messages()[i - 1].sentAt) !== dayOf(m.sentAt)) {
                  <div class="day"><span>{{ dayLabel(m.sentAt) }}</span></div>
                }
                <div class="msg" [class.mine]="m.senderId === me()">
                  <div class="bubble">
                    @if (m.senderId !== me()) { <span class="author">{{ authorName(c, m.senderId) }}</span> }
                    <span class="text">{{ m.text }}</span>
                    <span class="time">
                      {{ timeOf(m.sentAt) }}
                      @if (m.senderId === me()) {
                        <app-icon [name]="m.readAt ? 'check-check' : 'check'" [size]="14" [class.read]="!!m.readAt" [attr.title]="m.readAt ? 'Прочитано' : 'Отправлено'" />
                      }
                    </span>
                  </div>
                </div>
              } @empty {
                <p class="muted center">Напишите первое сообщение — оператор ответит в рабочее время.</p>
              }
              @if (typing()) { <div class="msg"><div class="bubble typing"><i></i><i></i><i></i></div></div> }
            </div>

            <form class="composer" (ngSubmit)="send()">
              <textarea name="text" [(ngModel)]="draft" placeholder="Сообщение…" rows="1" maxlength="2000"
                        (keydown.enter)="onEnter($event)" aria-label="Текст сообщения"></textarea>
              <button class="btn btn-primary" type="submit" [disabled]="!draft.trim() || sending()" aria-label="Отправить"><app-icon name="send" [size]="18" /></button>
            </form>
          } @else {
            <app-empty icon="message" title="Выберите диалог" text="Здесь отображается переписка с оператором по вашим заявкам." />
          }
        </section>
      </div>
    </div>`,
  styles: [`
    .chat { display: grid; grid-template-columns: 360px 1fr; height: calc(100vh - var(--header-h) - 64px); min-height: 520px; overflow: hidden; }
    .list { border-right: 1px solid var(--border); display: flex; flex-direction: column; min-height: 0; }
    .list-head { display: flex; align-items: center; justify-content: space-between; padding: 18px; border-bottom: 1px solid var(--border); }
    .dialogs { overflow-y: auto; flex: 1; }
    .dlg { display: flex; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--border); color: inherit; position: relative; }
    .dlg:hover { background: var(--surface-2); }
    .dlg.active { background: var(--teal-50); }
    .av { width: 42px; height: 42px; border-radius: 50%; background: var(--navy); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; flex-shrink: 0; }
    .dlg-body { display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 2px; }
    .dlg-top { display: flex; justify-content: space-between; gap: 8px; }
    .dlg-top strong { color: var(--navy); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dlg-top small { color: var(--muted); font-size: 11px; white-space: nowrap; }
    .rel { font-size: 11px; color: var(--teal-700); font-weight: 600; }
    .last { font-size: 13px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .unread { position: absolute; right: 18px; bottom: 14px; background: var(--teal-600); color: #fff; min-width: 20px; height: 20px; border-radius: 10px; font-size: 11px; font-weight: 700; display: grid; place-items: center; padding: 0 6px; }
    .conv { display: flex; flex-direction: column; min-height: 0; background: #fafcfd; }
    .conv-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 14px 22px; background: #fff; border-bottom: 1px solid var(--border); }
    .conv-head div { display: flex; flex-direction: column; }
    .conv-head strong { color: var(--navy); }
    .transfer { display: flex; align-items: center; gap: 8px; }
    .transfer .select { height: 36px; width: 200px; font-size: 13px; }
    .msgs { flex: 1; overflow-y: auto; padding: 20px 22px; display: flex; flex-direction: column; gap: 8px; }
    .day { text-align: center; margin: 10px 0; }
    .day span { background: #fff; border: 1px solid var(--border); border-radius: 999px; padding: 3px 12px; font-size: 12px; color: var(--muted); }
    .msg { display: flex; }
    .msg.mine { justify-content: flex-end; }
    .bubble { max-width: 70%; background: #fff; border: 1px solid var(--border); border-radius: 16px 16px 16px 4px; padding: 10px 14px; display: flex; flex-direction: column; gap: 2px; box-shadow: var(--shadow-sm); }
    .mine .bubble { background: var(--teal-600); color: #fff; border-color: var(--teal-600); border-radius: 16px 16px 4px 16px; }
    .author { font-size: 12px; font-weight: 700; color: var(--teal-700); }
    .text { white-space: pre-wrap; word-break: break-word; font-size: 14px; }
    .time { align-self: flex-end; font-size: 11px; opacity: .75; display: inline-flex; align-items: center; gap: 4px; }
    .time .read { color: #b9fff6; }
    .typing { flex-direction: row; gap: 4px; padding: 14px; }
    .typing i { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); animation: b 1s infinite; }
    .typing i:nth-child(2) { animation-delay: .15s; } .typing i:nth-child(3) { animation-delay: .3s; }
    @keyframes b { 50% { transform: translateY(-4px); opacity: .5; } }
    .composer { display: flex; gap: 10px; padding: 14px 22px; background: #fff; border-top: 1px solid var(--border); }
    .composer textarea { flex: 1; resize: none; border: 1px solid var(--border-strong); border-radius: 12px; padding: 11px 14px; font: inherit; font-size: 14px; outline: none; max-height: 120px; }
    .composer textarea:focus { border-color: var(--teal-600); }
    .center { text-align: center; margin: auto; }
    @media (max-width: 860px) { .chat { grid-template-columns: 1fr; height: auto; } .list { max-height: 260px; } .conv { height: 70vh; } }
  `],
})
export class ChatComponent {
  protected auth = inject(AuthService);
  private chatService = inject(ChatService);
  private realtime = inject(RealtimeService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');

  readonly chatId = input<string | undefined>(undefined);

  protected readonly chats = signal<Chat[]>([]);
  protected readonly messages = signal<Message[]>([]);
  protected readonly operators = signal<UserShort[]>([]);
  protected readonly sending = signal(false);
  protected readonly typing = signal(false);
  protected draft = '';

  protected readonly me = computed(() => this.auth.user()?.id);
  protected readonly isStaff = computed(() => this.auth.hasRole('operator', 'admin'));
  protected readonly active = computed(() => this.chats().find(c => c.id === this.chatId()) ?? null);

  constructor() {
    this.loadChats();
    if (this.isStaff()) this.chatService.operators().subscribe(o => this.operators.set(o));

    effect(() => {
      const id = this.chatId();
      this.messages.set([]);
      this.typing.set(false);
      if (id) untracked(() => this.loadMessages(id));
    });

    this.realtime.messages$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(m => {
      if (m.chatId === this.chatId()) {
        this.typing.set(false);
        this.messages.update(list => (list.some(x => x.id === m.id) ? list : [...list, m]));
        // a reply from the other side means my previous messages were read
        if (m.senderId !== this.me()) {
          this.messages.update(list => list.map(x => (x.senderId === this.me() && !x.readAt ? { ...x, readAt: m.sentAt } : x)));
        }
        this.chatService.markRead(m.chatId).subscribe({ error: () => void 0 });
        this.scrollDown();
      }
      this.loadChats();
    });
  }

  private loadChats(): void {
    this.chatService.list().subscribe(list => {
      this.chats.set(list);
      if (!this.chatId() && list.length) this.router.navigate(['/chat', list[0].id], { replaceUrl: true });
    });
  }

  private loadMessages(id: string): void {
    this.chatService.messages(id).subscribe({
      next: list => {
        this.messages.set(list);
        this.chats.update(cs => cs.map(c => (c.id === id ? { ...c, unreadCount: 0 } : c)));
        this.scrollDown();
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  send(): void {
    const text = this.draft.trim();
    const id = this.chatId();
    if (!text || !id) return;
    this.sending.set(true);
    this.chatService.send(id, text).subscribe({
      next: m => {
        this.draft = '';
        this.sending.set(false);
        this.messages.update(list => [...list, m]);
        this.chats.update(cs => cs.map(c => (c.id === id ? { ...c, lastMessage: m, updatedAt: m.sentAt } : c)));
        if (this.auth.role() === 'student') this.typing.set(true);
        this.scrollDown();
      },
      error: e => { this.sending.set(false); this.toast.error(apiErrorMessage(e)); },
    });
  }

  onEnter(e: Event): void {
    const ke = e as KeyboardEvent;
    if (!ke.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  newSupportChat(): void {
    this.chatService.create({ subject: 'Вопрос в поддержку' }).subscribe(c => {
      this.chats.update(list => [c, ...list.filter(x => x.id !== c.id)]);
      this.router.navigate(['/chat', c.id]);
    });
  }

  transfer(c: Chat, operatorId: string): void {
    this.chatService.transfer(c.id, operatorId).subscribe({
      next: upd => {
        this.chats.update(list => list.map(x => (x.id === upd.id ? upd : x)));
        this.toast.success('Диалог передан');
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  initialsOf(c: Chat): string {
    return c.title.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  operatorName(c: Chat): string {
    const op = c.participants.find(p => p.id === c.operatorId);
    return op ? `Оператор: ${op.firstName} ${op.lastName}` : 'Оператор ещё не назначен';
  }

  authorName(c: Chat, id: string): string {
    const p = c.participants.find(x => x.id === id);
    return p ? `${p.firstName} ${p.lastName}` : 'Оператор';
  }

  dayOf(iso: string): string { return new Date(iso).toDateString(); }

  dayLabel(iso: string): string {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Сегодня';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }

  timeOf(iso: string): string {
    return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  private scrollDown(): void {
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
