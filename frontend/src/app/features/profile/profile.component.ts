import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/interceptors/http.interceptors';
import { UserService } from '../../core/services/account.services';
import { ToastService } from '../../core/services/toast.service';
import { COUNTRY_NAME, ROLE_LABEL } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { HumanDatePipe } from '../../shared/pipes/format.pipes';
import { PHONE_PATTERN } from '../../core/utils/validators';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, HumanDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <div class="page-head">
        <div>
          <h1>Профиль</h1>
          <p>Данные помогают оператору быстрее обработать ваши заявки</p>
        </div>
      </div>

      @if (auth.user(); as u) {
        <div class="layout">
          <aside class="card card-pad who">
            <span class="avatar">{{ u.firstName[0] }}{{ u.lastName[0] }}</span>
            <strong>{{ u.firstName }} {{ u.lastName }}</strong>
            <span class="muted small">{{ u.email }}</span>
            <span class="badge badge-teal plain">{{ roleLabel[u.role] }}</span>
            <span class="muted xs">С нами с {{ u.dateJoined | humanDate }}</span>
            <div class="divider" style="width: 100%"></div>
            @if (u.role === 'student') {
              <a routerLink="/bookings" class="btn btn-soft btn-block"><app-icon name="calendar" [size]="18" /> Мои заявки</a>
            }
            <a routerLink="/chat" class="btn btn-ghost btn-block"><app-icon name="message" [size]="18" /> Сообщения</a>
          </aside>

          <div class="stack">
            <form class="card card-pad" [formGroup]="form" (ngSubmit)="save()">
              <h3 style="margin-bottom: 18px">Личные данные</h3>
              <div class="form-grid">
                <label class="field">
                  <span>Имя *</span>
                  <input class="input" formControlName="firstName" autocomplete="given-name" />
                  @if (err('firstName')) { <span class="field-error">{{ err('firstName') }}</span> }
                </label>
                <label class="field">
                  <span>Фамилия *</span>
                  <input class="input" formControlName="lastName" autocomplete="family-name" />
                  @if (err('lastName')) { <span class="field-error">{{ err('lastName') }}</span> }
                </label>
                <label class="field">
                  <span>Email (Google)</span>
                  <input class="input" [value]="u.email" disabled />
                </label>
                <label class="field">
                  <span>Телефон</span>
                  <input class="input" formControlName="phone" placeholder="+39 345 000 0000" autocomplete="tel" />
                  @if (err('phone')) { <span class="field-error">{{ err('phone') }}</span> }
                </label>
                <label class="field">
                  <span>Университет</span>
                  <input class="input" formControlName="university" placeholder="Università degli Studi di Messina" />
                </label>
                <label class="field">
                  <span>Страна</span>
                  <select class="select" formControlName="nationality">
                    <option value="">Не указана</option>
                    @for (c of countries; track c[0]) { <option [value]="c[0]">{{ c[1] }}</option> }
                  </select>
                  <span class="field-hint">Отображается только в агрегированном виде (флаги жильцов)</span>
                </label>
              </div>
              <div class="actions">
                <button class="btn btn-primary" type="submit" [disabled]="saving() || form.pristine">{{ saving() ? 'Сохраняем…' : 'Сохранить' }}</button>
              </div>
            </form>

            <section class="card card-pad">
              <h3><app-icon name="shield-check" [size]="20" /> Персональные данные (GDPR)</h3>
              <p class="muted small" style="margin: 8px 0 16px">Вы можете получить копию своих данных или удалить аккаунт. История бронирований будет обезличена.</p>
              <div class="row">
                <button class="btn btn-outline" (click)="exportData()"><app-icon name="download" [size]="18" /> Скачать мои данные</button>
                <button class="btn btn-danger" (click)="deleteAccount()"><app-icon name="trash" [size]="18" /> Удалить аккаунт</button>
              </div>
            </section>
          </div>
        </div>
      }
    </div>`,
  styles: [`
    .narrow { max-width: 1080px; }
    .layout { display: grid; grid-template-columns: 300px 1fr; gap: 24px; align-items: start; }
    .who { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
    .avatar { width: 88px; height: 88px; border-radius: 50%; background: var(--navy); color: #fff; font-size: 30px; font-weight: 800; display: grid; place-items: center; border: 4px solid var(--teal-100); margin-bottom: 8px; }
    .who strong { color: var(--navy); font-size: 18px; }
    .field > span:first-child { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .actions { display: flex; justify-content: flex-end; margin-top: 20px; }
    h3 { display: flex; align-items: center; gap: 8px; }
    @media (max-width: 860px) { .layout { grid-template-columns: 1fr; } }
  `],
})
export class ProfileComponent {
  protected auth = inject(AuthService);
  private users = inject(UserService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected readonly roleLabel = ROLE_LABEL;
  protected readonly countries = Object.entries(COUNTRY_NAME);
  protected readonly saving = signal(false);
  private readonly serverErrors = signal<Record<string, string>>({});

  protected readonly form = this.fb.nonNullable.group({
    firstName: [this.auth.user()?.firstName ?? '', [Validators.required, Validators.maxLength(60)]],
    lastName: [this.auth.user()?.lastName ?? '', [Validators.required, Validators.maxLength(60)]],
    phone: [this.auth.user()?.phone ?? '', Validators.pattern(PHONE_PATTERN)],
    university: [this.auth.user()?.university ?? '', Validators.maxLength(120)],
    nationality: [this.auth.user()?.nationality ?? ''],
  });

  err(key: 'firstName' | 'lastName' | 'phone' | 'university' | 'nationality'): string | null {
    const c = this.form.controls[key];
    if (this.serverErrors()[key]) return this.serverErrors()[key];
    if (!c.touched || c.valid) return null;
    if (c.hasError('required')) return 'Обязательное поле';
    if (c.hasError('pattern')) return 'Некорректный формат';
    if (c.hasError('maxlength')) return 'Слишком длинное значение';
    return null;
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.saving.set(true);
    this.serverErrors.set({});
    this.users.updateMe(this.form.getRawValue()).subscribe({
      next: u => {
        this.auth.updateLocalUser(u);
        this.form.markAsPristine();
        this.saving.set(false);
        this.toast.success('Профиль сохранён');
      },
      error: e => {
        this.saving.set(false);
        this.serverErrors.set(apiFieldErrors(e));
        this.toast.error(apiErrorMessage(e));
      },
    });
  }

  exportData(): void {
    this.users.exportMe().subscribe(data => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'domik-my-data.json';
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  deleteAccount(): void {
    if (!confirm('Удалить аккаунт? Персональные данные будут обезличены, отменить действие нельзя.')) return;
    this.users.deleteMe().subscribe({
      next: () => {
        this.toast.success('Аккаунт удалён');
        this.auth.logout();
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }
}
