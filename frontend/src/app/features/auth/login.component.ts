import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { GoogleIdentityService } from '../../core/auth/google-identity.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Role } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';
import { CoastArtComponent } from '../../shared/components/coast-art.component';
import { IconComponent } from '../../shared/components/icon.component';
import { LogoComponent } from '../../shared/components/ui.components';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink, IconComponent, LogoComponent, CoastArtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="login card">
        <div class="art">
          <app-coast-art />
          <div class="art-text">
            <h2>Жильё в Италии<br />с полной поддержкой</h2>
            <ul>
              <li><app-icon name="check" [size]="18" /> Актуальная занятость комнат и мест</li>
              <li><app-icon name="check" [size]="18" /> Запись на просмотр онлайн</li>
              <li><app-icon name="check" [size]="18" /> Чат с оператором на русском</li>
            </ul>
          </div>
        </div>

        <div class="form">
          <app-logo [compact]="true" />
          <h1>Вход</h1>
          <p class="muted">Используйте Google-аккаунт. Права агентства, оператора и администратора назначаются только администрацией платформы.</p>

          @if (google.enabled) {
            <div #gbtn class="gbtn"></div>
          } @else {
            <button class="btn btn-outline btn-lg btn-block google" (click)="demo('student')" [disabled]="busy()">
              <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              Войти через Google
            </button>
          }

          @if (demoEnabled) {
            <div class="demo">
              <div class="demo-head"><app-icon name="sparkles" [size]="16" /> Демо-режим{{ mock ? ' (mock API)' : '' }} — войти как:</div>
              <div class="demo-grid">
                @for (r of roles; track r.role) {
                  <button class="demo-btn" (click)="demo(r.role)" [disabled]="busy()">
                    <app-icon [name]="r.icon" [size]="20" />
                    <span><strong>{{ r.label }}</strong><small>{{ r.who }}</small></span>
                  </button>
                }
              </div>
            </div>
          }

          <p class="small muted legal">Продолжая, вы принимаете <a routerLink="/privacy">политику конфиденциальности</a> и соглашаетесь на обработку персональных данных (GDPR).</p>
          <p class="small">Вы агентство недвижимости? <a routerLink="/agency/register">Подайте заявку на подключение</a></p>
        </div>
      </div>
    </div>`,
  styles: [`
    .login { display: grid; grid-template-columns: 1fr 1fr; overflow: hidden; min-height: 600px; max-width: 1100px; margin: 0 auto; }
    .art { position: relative; color: #fff; display: flex; align-items: flex-end; }
    .art-text { position: relative; z-index: 1; padding: 40px; }
    .art-text h2 { color: #fff; font-size: 32px; margin-bottom: 18px; }
    .art-text ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
    .art-text li { display: flex; gap: 10px; align-items: center; }
    .form { padding: 48px; display: flex; flex-direction: column; gap: 16px; justify-content: center; }
    .form h1 { margin-top: 12px; }
    .google { gap: 12px; }
    .gbtn { min-height: 44px; }
    .demo { border: 1px dashed var(--teal); background: var(--teal-50); border-radius: 14px; padding: 14px; }
    .demo-head { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--teal-700); margin-bottom: 10px; }
    .demo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .demo-btn { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border); background: #fff; cursor: pointer; text-align: left; font: inherit; color: var(--navy); }
    .demo-btn:hover:not(:disabled) { border-color: var(--teal); }
    .demo-btn span { display: flex; flex-direction: column; }
    .demo-btn strong { font-size: 14px; }
    .demo-btn small { font-size: 11px; color: var(--muted); }
    .legal { margin-top: 8px; }
    @media (max-width: 860px) { .login { grid-template-columns: 1fr; } .art { min-height: 220px; } .form { padding: 28px; } }
  `],
})
export class LoginComponent {
  protected auth = inject(AuthService);
  protected google = inject(GoogleIdentityService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private gbtn = viewChild<ElementRef<HTMLDivElement>>('gbtn');

  readonly returnUrl = input<string | undefined>(undefined);

  protected readonly mock = environment.useMockApi;
  protected readonly demoEnabled = environment.useMockApi || environment.demoLogin;
  protected readonly busy = signal(false);
  protected readonly roles: { role: Role; label: string; who: string; icon: string }[] = [
    { role: 'student', label: 'Студент', who: 'Алина Сейтова', icon: 'user' },
    { role: 'operator', label: 'Оператор', who: 'Marco Rossi', icon: 'headset' },
    { role: 'agency', label: 'Агентство', who: 'Casa Peloro', icon: 'building' },
    { role: 'admin', label: 'Администратор', who: 'admin@domik.it', icon: 'settings' },
  ];

  constructor() {
    afterNextRender(() => {
      const el = this.gbtn()?.nativeElement;
      if (el) this.google.renderButton(el, token => this.login(token)).catch(() => this.toast.error('Не удалось загрузить вход Google'));
    });
  }

  demo(role: Role): void {
    if (!this.demoEnabled) return;
    this.login(`demo:${role}`);
  }

  private login(credential: string): void {
    this.busy.set(true);
    this.auth.loginWithGoogle(credential).subscribe({
      next: res => {
        this.busy.set(false);
        this.toast.success(`Добро пожаловать, ${res.user.firstName}!`);
        const target = this.returnUrl() && this.returnUrl()!.startsWith('/') ? this.returnUrl()! : this.auth.homeFor(res.user.role);
        this.router.navigateByUrl(target);
      },
      error: e => {
        this.busy.set(false);
        this.toast.error(apiErrorMessage(e, 'Не удалось войти'));
      },
    });
  }
}
