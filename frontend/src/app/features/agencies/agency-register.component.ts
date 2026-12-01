import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage, apiFieldErrors } from '../../core/interceptors/http.interceptors';
import { AgencyMode } from '../../core/models';
import { AgencyService } from '../../core/services/account.services';
import { EMAIL_PATTERN, PHONE_PATTERN } from '../../core/utils/validators';
import { IconComponent } from '../../shared/components/icon.component';

@Component({
  selector: 'app-agency-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <h1>Регистрация агентства</h1>
      <p class="muted" style="margin: 6px 0 24px">Заявка проходит проверку администратором. После одобрения вы получите доступ к кабинету.</p>

      @if (done()) {
        <div class="card card-pad done">
          <span class="ok"><app-icon name="check" [size]="30" [stroke]="2.4" /></span>
          <h2>Заявка отправлена</h2>
          <p class="muted">Мы проверим данные и свяжемся с вами по email в течение 1–2 рабочих дней.</p>
          <a class="btn btn-primary" routerLink="/">На главную</a>
        </div>
      } @else {
        <form class="card card-pad" [formGroup]="form" (ngSubmit)="submit()">
          <h3 style="margin-bottom: 14px">Режим работы</h3>
          <div class="modes">
            @for (m of modes; track m.value) {
              <button type="button" class="mode" [class.sel]="form.value.mode === m.value" (click)="form.controls.mode.setValue(m.value)">
                <app-icon [name]="m.icon" [size]="24" />
                <strong>{{ m.title }}</strong>
                <span>{{ m.text }}</span>
              </button>
            }
          </div>

          <h3 style="margin: 24px 0 14px">Данные агентства</h3>
          <div class="form-grid">
            <label class="field full"><span>Название *</span><input class="input" formControlName="name" />
              @if (err('name')) { <span class="field-error">{{ err('name') }}</span> }</label>
            <label class="field"><span>Email *</span><input class="input" type="email" formControlName="email" />
              @if (err('email')) { <span class="field-error">{{ err('email') }}</span> }</label>
            <label class="field"><span>Телефон *</span><input class="input" formControlName="phone" placeholder="+39 090 000 0000" />
              @if (err('phone')) { <span class="field-error">{{ err('phone') }}</span> }</label>
            <label class="field"><span>Адрес офиса</span><input class="input" formControlName="officeAddress" /></label>
            <label class="field"><span>Веб-сайт</span><input class="input" formControlName="website" placeholder="https://" />
              @if (err('website')) { <span class="field-error">{{ err('website') }}</span> }</label>
            <label class="field full"><span>Описание</span><textarea class="textarea" formControlName="description" maxlength="1000"></textarea></label>
            <label class="check full"><input type="checkbox" formControlName="consent" /> Подтверждаю достоверность данных и согласие с условиями платформы</label>
          </div>
          @if (error()) { <div class="alert alert-error" style="margin-top: 16px">{{ error() }}</div> }
          <div class="actions"><button class="btn btn-primary btn-lg" [disabled]="busy()">Отправить заявку</button></div>
        </form>
      }
    </div>`,
  styles: [`
    .narrow { max-width: 860px; }
    .modes { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .mode { display: flex; flex-direction: column; gap: 6px; text-align: left; padding: 18px; border-radius: 14px; border: 1.5px solid var(--border-strong); background: #fff; cursor: pointer; font: inherit; color: var(--navy); }
    .mode span { font-size: 13px; color: var(--text-2); }
    .mode.sel { border-color: var(--teal-600); background: var(--teal-50); }
    .field > span:first-child { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .actions { display: flex; justify-content: flex-end; margin-top: 20px; }
    .done { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 40px; }
    .ok { width: 68px; height: 68px; border-radius: 50%; background: var(--teal-600); color: #fff; display: grid; place-items: center; }
  `],
})
export class AgencyRegisterComponent {
  private agencies = inject(AgencyService);
  private fb = inject(FormBuilder);

  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly serverErrors = signal<Record<string, string>>({});

  protected readonly modes: { value: AgencyMode; icon: string; title: string; text: string }[] = [
    { value: 'managed', icon: 'building', title: 'Управление объявлениями', text: 'Личный кабинет: объекты, фото, цены и доступность. Публикация после модерации.' },
    { value: 'contact_only', icon: 'phone', title: 'Только контакты', text: 'Объявления размещает платформа, а в карточке указываются контакты агентства.' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    mode: this.fb.nonNullable.control<AgencyMode>('managed'),
    name: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    officeAddress: [''],
    website: ['', Validators.pattern(/^(https?:\/\/.+)?$/)],
    description: [''],
    consent: [false, Validators.requiredTrue],
  });

  err(k: 'name' | 'email' | 'phone' | 'website'): string | null {
    if (this.serverErrors()[k]) return this.serverErrors()[k];
    const c = this.form.controls[k];
    if (!c.touched || c.valid) return null;
    return c.hasError('required') ? 'Обязательное поле' : 'Некорректный формат';
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    const { consent: _c, ...body } = this.form.getRawValue();
    this.agencies.register(body).subscribe({
      next: () => { this.busy.set(false); this.done.set(true); },
      error: e => { this.busy.set(false); this.serverErrors.set(apiFieldErrors(e)); this.error.set(apiErrorMessage(e)); },
    });
  }
}
