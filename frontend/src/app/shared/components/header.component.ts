import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AppNotification } from '../../core/models';
import { FavoritesService } from '../../core/services/account.services';
import { NotificationService } from '../../core/services/notification.service';
import { ROLE_LABEL } from '../../core/utils/labels';
import { AgoPipe } from '../pipes/format.pipes';
import { IconComponent } from './icon.component';
import { LogoComponent } from './ui.components';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, IconComponent, LogoComponent, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="hdr">
      <div class="container inner">
        <app-logo />
        <span class="vr"></span>

        <nav class="nav" aria-label="Основная навигация">
          @for (l of links(); track l.path; let last = $last) {
            <a [routerLink]="l.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: l.path === '/' }">{{ l.label }}</a>
            @if (!last) { <span class="dot">•</span> }
          }
        </nav>

        <span class="spacer"></span>

        @if (panel(); as p) {
          <a class="btn btn-soft btn-sm panel" [routerLink]="p.path"><app-icon [name]="p.icon" [size]="16" /> <span class="lbl">{{ p.label }}</span></a>
        }

        <div class="icons">
          <a class="icon-btn" routerLink="/" aria-label="Главная"><app-icon name="home" [size]="24" /></a>
          <a class="icon-btn" routerLink="/properties" aria-label="Поиск"><app-icon name="search" [size]="24" /></a>
          <a class="icon-btn" routerLink="/favorites" aria-label="Избранное">
            <app-icon name="heart" [size]="24" />
            @if (favCount() > 0) { <span class="count">{{ favCount() }}</span> }
          </a>

          @if (auth.isLoggedIn()) {
            <div class="dd">
              <button class="icon-btn" (click)="toggle('notif', $event)" aria-label="Уведомления" [attr.aria-expanded]="open() === 'notif'">
                <app-icon name="bell" [size]="24" />
                @if (notifications.unread() > 0) { <span class="dot-badge"></span> }
              </button>
              @if (open() === 'notif') {
                <div class="menu notif" (click)="$event.stopPropagation()">
                  <div class="menu-head">
                    <strong>Уведомления</strong>
                    @if (notifications.unread() > 0) { <button class="link" (click)="notifications.markAllRead()">Прочитать все</button> }
                  </div>
                  <div class="notif-list">
                    @for (n of notifications.items(); track n.id) {
                      <button class="notif-item" [class.unread]="!n.isRead" (click)="openNotification(n)">
                        <span class="nd" [class]="'nd ' + n.type"></span>
                        <span class="nt">
                          <span class="t">{{ n.title }}</span>
                          <span class="b">{{ n.body }}</span>
                          <span class="d">{{ n.createdAt | ago }}</span>
                        </span>
                      </button>
                    } @empty {
                      <p class="muted small" style="padding: 20px; text-align: center">Пока нет уведомлений</p>
                    }
                  </div>
                </div>
              }
            </div>

            <div class="dd">
              <button class="avatar" (click)="toggle('user', $event)" [attr.aria-expanded]="open() === 'user'" aria-label="Меню профиля">
                {{ initials() }}
              </button>
              @if (open() === 'user') {
                <div class="menu user-menu" (click)="$event.stopPropagation()">
                  <div class="who">
                    <strong>{{ auth.user()?.firstName }} {{ auth.user()?.lastName }}</strong>
                    <span class="muted small">{{ auth.user()?.email }}</span>
                    <span class="badge badge-teal plain" style="margin-top:6px; width: fit-content">{{ roleLabel() }}</span>
                  </div>
                  <a routerLink="/profile" (click)="close()"><app-icon name="user" [size]="18" /> Профиль</a>
                  @if (auth.role() === 'student') {
                    <a routerLink="/bookings" (click)="close()"><app-icon name="calendar" [size]="18" /> Мои заявки</a>
                  }
                  <a routerLink="/chat" (click)="close()"><app-icon name="message" [size]="18" /> Сообщения</a>
                  @if (panel(); as p) {
                    <a [routerLink]="p.path" (click)="close()"><app-icon [name]="p.icon" [size]="18" /> {{ p.label }}</a>
                  }
                  <button (click)="logout()"><app-icon name="log-out" [size]="18" /> Выйти</button>
                </div>
              }
            </div>
          } @else {
            <a class="btn btn-primary btn-sm login" routerLink="/login"><app-icon name="log-in" [size]="16" /> Войти</a>
          }
        </div>
      </div>
    </header>`,
  styles: [`
    .hdr { position: sticky; top: 0; z-index: 1000; background: rgba(255,255,255,.92); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); }
    .inner { display: flex; align-items: center; gap: 24px; height: var(--header-h); }
    .vr { width: 1px; height: 40px; background: var(--border-strong); }
    .nav { display: flex; align-items: center; gap: 12px; }
    .nav a { white-space: nowrap; color: var(--navy); font-weight: 500; font-size: 16px; padding: 6px 2px; border-bottom: 2px solid transparent; }
    .nav a:hover { color: var(--teal-600); }
    .nav a.active { color: var(--teal-600); border-bottom-color: var(--teal); }
    .dot { color: var(--navy); opacity: .7; }
    .spacer { flex: 1; }
    .icons { display: flex; align-items: center; gap: 8px; }
    .icons .icon-btn { width: 44px; height: 44px; }
    .count { position: absolute; top: 4px; right: 2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--navy); color: #fff; font-size: 11px; font-weight: 700; display: grid; place-items: center; }
    .dot-badge { position: absolute; top: 8px; right: 9px; width: 10px; height: 10px; border-radius: 50%; background: var(--teal); border: 2px solid #fff; }
    .avatar { width: 42px; height: 42px; border-radius: 50%; border: 2px solid var(--teal-100); background: var(--navy); color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; margin-left: 6px; }
    .login { margin-left: 8px; }
    .dd { position: relative; }
    .menu { position: absolute; right: 0; top: calc(100% + 10px); background: #fff; border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow-lg); min-width: 260px; overflow: hidden; animation: pop .15s ease-out; }
    @keyframes pop { from { opacity: 0; transform: translateY(-6px); } }
    .menu-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; border-bottom: 1px solid var(--border); }
    .link { border: 0; background: none; color: var(--teal-600); font-weight: 600; cursor: pointer; font-size: 13px; }
    .notif { width: 360px; }
    .notif-list { max-height: 420px; overflow-y: auto; }
    .notif-item { display: flex; gap: 12px; width: 100%; text-align: left; border: 0; background: #fff; padding: 12px 16px; cursor: pointer; border-bottom: 1px solid var(--border); font: inherit; }
    .notif-item:hover { background: var(--surface-2); }
    .notif-item.unread { background: #f4fbfa; }
    .nd { width: 8px; height: 8px; border-radius: 50%; margin-top: 7px; flex-shrink: 0; background: var(--blue); }
    .nd.success { background: var(--green); } .nd.warning { background: var(--orange); }
    .nt { display: flex; flex-direction: column; gap: 2px; }
    .nt .t { font-weight: 600; font-size: 14px; color: var(--navy); }
    .nt .b { font-size: 13px; color: var(--text-2); }
    .nt .d { font-size: 12px; color: var(--muted); }
    .who { display: flex; flex-direction: column; padding: 16px; border-bottom: 1px solid var(--border); }
    .user-menu a, .user-menu button { display: flex; align-items: center; gap: 10px; padding: 11px 16px; color: var(--text); font-size: 14px; width: 100%; border: 0; background: none; cursor: pointer; font: inherit; text-align: left; }
    .user-menu a:hover, .user-menu button:hover { background: var(--surface-2); color: var(--teal-700); }
    @media (max-width: 1360px) { .panel .lbl { display: none; } }
    @media (max-width: 1180px) { .nav, .vr, .panel { display: none; } }
  `],
})
export class HeaderComponent {
  protected auth = inject(AuthService);
  protected notifications = inject(NotificationService);
  private favorites = inject(FavoritesService);
  private router = inject(Router);

  protected readonly open = signal<'notif' | 'user' | null>(null);
  protected readonly favCount = computed(() => this.favorites.ids().size);
  protected readonly initials = computed(() => {
    const u = this.auth.user();
    return u ? `${u.firstName[0] ?? ''}${u.lastName[0] ?? ''}`.toUpperCase() : '';
  });
  protected readonly roleLabel = computed(() => (this.auth.role() ? ROLE_LABEL[this.auth.role()!] : ''));

  protected readonly links = computed(() => [
    { path: '/properties', label: 'Жильё' },
    { path: '/map', label: 'Карта' },
    { path: '/services', label: 'Услуги' },
    { path: '/contact', label: 'Контакты' },
    { path: '/faq', label: 'FAQ' },
  ]);

  protected readonly panel = computed(() => {
    switch (this.auth.role()) {
      case 'operator': return { path: '/operator', label: 'Панель оператора', icon: 'headset' };
      case 'agency': return { path: '/agency', label: 'Кабинет агентства', icon: 'building' };
      case 'admin': return { path: '/admin', label: 'Администрирование', icon: 'settings' };
      default: return null;
    }
  });

  toggle(which: 'notif' | 'user', e: Event): void {
    e.stopPropagation();
    this.open.update(v => (v === which ? null : which));
  }

  close(): void {
    this.open.set(null);
  }

  openNotification(n: AppNotification): void {
    this.notifications.markRead(n);
    this.close();
    if (n.link) this.router.navigateByUrl(n.link);
  }

  logout(): void {
    this.close();
    this.auth.logout();
  }

  @HostListener('document:click')
  onDocClick(): void {
    this.close();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    this.close();
  }
}
