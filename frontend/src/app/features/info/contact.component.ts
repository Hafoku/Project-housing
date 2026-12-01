import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/interceptors/http.interceptors';
import { ContactService } from '../../core/services/account.services';
import { EMAIL_PATTERN } from '../../core/utils/validators';
import { IconComponent } from '../../shared/components/icon.component';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Связаться с нами</h1>
          <p>Ответим на вопросы об аренде, переезде и документах</p>
        </div>
      </div>

      <div class="layout">
        <aside class="stack" style="gap: 14px">
          @for (c of contacts; track c.label) {
            <a class="card contact" [href]="c.href" [attr.target]="c.href.startsWith('http') ? '_blank' : null" rel="noopener">
              <span class="ic"><app-icon [name]="c.icon" [size]="22" /></span>
              <span><span class="muted small">{{ c.label }}</span><strong>{{ c.value }}</strong></span>
            </a>
          }
          <div class="card card-pad">
            <h4 style="margin-bottom: 10px">Время работы операторов</h4>
            <div class="hours"><span>Понедельник — пятница</span><b>9:00 – 19:00</b></div>
            <div class="hours"><span>Суббота</span><b>10:00 – 14:00</b></div>
            <div class="hours"><span>Воскресенье</span><b>выходной</b></div>
            <p class="xs muted" style="margin-top: 8px">Время местное (CET). Сообщения в чате принимаются круглосуточно.</p>
          </div>
          <div class="soc">
            <a class="btn btn-outline" href="https://instagram.com" target="_blank" rel="noopener"><app-icon name="instagram" [size]="18" /> Instagram</a>
            <a class="btn btn-outline" href="https://t.me" target="_blank" rel="noopener"><app-icon name="telegram" [size]="18" /> Telegram</a>
            <a class="btn btn-outline" href="https://wa.me" target="_blank" rel="noopener"><app-icon name="whatsapp" [size]="18" /> WhatsApp</a>
          </div>
        </aside>

        <div class="card card-pad">
          @if (sent()) {
            <div class="done">
              <span class="ok"><app-icon name="check" [size]="30" [stroke]="2.4" /></span>
              <h2>Сообщение отправлено</h2>
              <p class="muted">Мы ответим на указанный email в течение рабочего дня.</p>
              <button class="btn btn-outline" (click)="sent.set(false)">Написать ещё</button>
            </div>
          } @else {
            <h3 style="margin-bottom: 16px">Форма обратной связи</h3>
            <form [formGroup]="form" (ngSubmit)="submit()" class="form-grid">
              <label class="field"><span class="label">Имя *</span><input class="input" formControlName="name" autocomplete="name" />
                @if (err('name')) { <span class="field-error">{{ err('name') }}</span> }</label>
              <label class="field"><span class="label">Email *</span><input class="input" type="email" formControlName="email" autocomplete="email" />
                @if (err('email')) { <span class="field-error">{{ err('email') }}</span> }</label>
              <label class="field full"><span class="label">Тема</span>
                <select class="select" formControlName="subject">
                  @for (s of subjects; track s) { <option [value]="s">{{ s }}</option> }
                </select>
              </label>
              <label class="field full"><span class="label">Сообщение *</span>
                <textarea class="textarea" formControlName="message" rows="6" maxlength="2000"></textarea>
                @if (err('message')) { <span class="field-error">{{ err('message') }}</span> }</label>
              <label class="check full"><input type="checkbox" formControlName="consent" />
                <span>Согласен(на) на обработку персональных данных согласно <a routerLink="/privacy">политике конфиденциальности</a></span></label>
              @if (err('consent')) { <span class="field-error full">{{ err('consent') }}</span> }
              @if (error()) { <div class="alert alert-error full">{{ error() }}</div> }
              <div class="full" style="display: flex; justify-content: flex-end">
                <button class="btn btn-primary btn-lg" type="submit" [disabled]="busy()">{{ busy() ? 'Отправляем…' : 'Отправить' }}</button>
              </div>
            </form>
          }
        </div>
      </div>
    </div>`,
  styles: [`
    .layout { display: grid; grid-template-columns: 380px 1fr; gap: 24px; align-items: start; }
    .contact { display: flex; gap: 14px; align-items: center; padding: 16px; color: inherit; }
    .contact > span:last-child { display: flex; flex-direction: column; }
    .contact strong { color: var(--navy); }
    .ic { width: 48px; height: 48px; border-radius: 50%; background: var(--teal-50); color: var(--teal-600); display: grid; place-items: center; flex-shrink: 0; }
    .hours { display: flex; justify-content: space-between; font-size: 14px; padding: 4px 0; color: var(--text-2); }
    .hours b { color: var(--navy); }
    .soc { display: flex; gap: 8px; flex-wrap: wrap; }
    .done { text-align: center; padding: 40px 0; display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .ok { width: 68px; height: 68px; border-radius: 50%; background: var(--teal-600); color: #fff; display: grid; place-items: center; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
  `],
})
export class ContactComponent implements OnInit {
  private contact = inject(ContactService);
  private auth = inject(AuthService);
  private fb = inject(FormBuilder);

  readonly subject = input<string | undefined>(undefined);

  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly serverErrors = signal<Record<string, string>>({});

  protected readonly subjects = ['Вопрос по аренде', 'Помощь при переезде', 'Оформление документов', 'Сопровождение и поддержка', 'Быстрое оформление', 'Сотрудничество с агентством', 'Другое'];
  protected readonly contacts = [
    { icon: 'mail', label: 'Email поддержки', value: 'support@domik.it', href: 'mailto:support@domik.it' },
    { icon: 'phone', label: 'Телефон', value: '+39 090 123 4567', href: 'tel:+390901234567' },
    { icon: 'map-pin', label: 'Офис', value: 'Via Giuseppe Garibaldi 54, 98122 Messina', href: 'https://www.openstreetmap.org/?mlat=38.1925&mlon=15.5545#map=17/38.1925/15.5545' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    name: [this.auth.user() ? `${this.auth.user()!.firstName} ${this.auth.user()!.lastName}` : '', [Validators.required, Validators.maxLength(100)]],
    email: [this.auth.user()?.email ?? '', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    subject: ['Вопрос по аренде'],
    message: ['', [Validators.required, Validators.minLength(10)]],
    consent: [false, Validators.requiredTrue],
  });

  ngOnInit(): void {
    const s = this.subject();
    if (s && this.subjects.includes(s)) this.form.controls.subject.setValue(s);
  }

  err(k: 'name' | 'email' | 'message' | 'consent'): string | null {
    if (this.serverErrors()[k]) return this.serverErrors()[k];
    const c = this.form.controls[k];
    if (!c.touched || c.valid) return null;
    if (k === 'consent') return 'Необходимо согласие';
    if (c.hasError('required')) return 'Обязательное поле';
    if (c.hasError('minlength')) return 'Минимум 10 символов';
    return 'Некорректный формат';
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    this.contact.send(this.form.getRawValue()).subscribe({
      next: () => { this.busy.set(false); this.sent.set(true); this.form.controls.message.reset(''); },
      error: e => { this.busy.set(false); this.serverErrors.set(apiFieldErrors(e)); this.error.set(apiErrorMessage(e)); },
    });
  }
}
