import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Property, ViewingRequest, ViewingSlot } from '../../core/models';
import { BookingService } from '../../core/services/booking.service';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { CalendarComponent } from '../../shared/components/calendar.component';
import { IconComponent } from '../../shared/components/icon.component';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { EurPipe, HumanDatePipe } from '../../shared/pipes/format.pipes';
import { PHONE_PATTERN } from '../../core/utils/validators';

@Component({
  selector: 'app-viewing-booking',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, CalendarComponent, ImgFallbackDirective, EurPipe, HumanDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <a class="back" [routerLink]="['/properties', id()]"><app-icon name="chevron-left" [size]="18" /> К объявлению</a>
      <h1>Запись на просмотр</h1>

      @if (property(); as p) {
        <div class="card prop">
          <img [src]="p.images[0]" alt="" appImgFallback />
          <div>
            <strong>{{ p.title }}</strong>
            <span class="muted small">{{ p.address }}</span>
            <span class="price">{{ p.price | eur }} / мес</span>
          </div>
        </div>
      }

      <div class="steps">
        <!-- STEP 1 -->
        <section class="card step" [class.done]="step() > 1">
          <header class="step-head">
            <span class="num">1</span>
            <h3>Выберите дату и время</h3>
            @if (step() > 1 && selectedSlot(); as s) {
              <span class="summary">{{ s.date | humanDate }}, {{ s.startTime }}–{{ s.endTime }}</span>
              <button class="btn btn-ghost btn-sm" (click)="step.set(1)">Изменить</button>
            }
          </header>
          @if (step() === 1) {
            <div class="pick">
              <app-calendar [(selected)]="date" [availableDates]="availableDates()" />
              <div class="slots-col">
                <h4>{{ date() ? (date()! | humanDate) : 'Выберите день в календаре' }}</h4>
                @if (loadingSlots()) {
                  <div class="slots">@for (i of [1, 2, 3, 4, 5, 6]; track i) { <div class="skeleton" style="height: 48px"></div> }</div>
                } @else if (date()) {
                  <div class="slots">
                    @for (s of daySlots(); track s.id) {
                      <button type="button" class="slot" [class.sel]="slotId() === s.id" [disabled]="!s.isAvailable" (click)="slotId.set(s.id)">
                        {{ s.startTime }}
                        @if (!s.isAvailable) { <small>занято</small> }
                      </button>
                    } @empty {
                      <p class="muted small">На этот день нет свободных слотов.</p>
                    }
                  </div>
                }
                <p class="hint"><app-icon name="info" [size]="16" /> Один слот — одна встреча. Время закрепляется после подтверждения оператором.</p>
              </div>
            </div>
            <div class="actions">
              <button class="btn btn-primary btn-lg" [disabled]="!selectedSlot()" (click)="step.set(2)">Далее</button>
            </div>
          }
        </section>

        <!-- STEP 2 -->
        <section class="card step" [class.done]="step() > 2" [class.muted-step]="step() < 2">
          <header class="step-head"><span class="num">2</span><h3>Подтвердите данные</h3></header>
          @if (step() === 2) {
            <form [formGroup]="form" (ngSubmit)="submit()" class="form">
              <div class="form-grid">
                <label class="field">
                  <span>Имя и фамилия</span>
                  <input class="input" [value]="fullName()" disabled />
                </label>
                <label class="field">
                  <span>Email</span>
                  <input class="input" [value]="auth.user()?.email" disabled />
                </label>
                <label class="field">
                  <span>Телефон для связи *</span>
                  <input class="input" formControlName="phone" placeholder="+39 345 000 0000" autocomplete="tel" />
                  @if (form.controls.phone.touched && form.controls.phone.invalid) {
                    <span class="field-error">{{ form.controls.phone.hasError('required') ? 'Укажите телефон' : 'Некорректный номер' }}</span>
                  }
                </label>
                <label class="field">
                  <span>Язык общения</span>
                  <select class="select" formControlName="language">
                    <option value="ru">Русский</option><option value="en">English</option><option value="it">Italiano</option>
                  </select>
                </label>
                <label class="field full">
                  <span>Комментарий для оператора</span>
                  <textarea class="textarea" formControlName="comment" maxlength="500" placeholder="Например: интересует комната K2, приду с другом"></textarea>
                  <span class="field-hint">{{ form.value.comment?.length ?? 0 }} / 500</span>
                </label>
                <label class="check full">
                  <input type="checkbox" formControlName="consent" />
                  <span>Согласен(на) на обработку персональных данных в соответствии с <a routerLink="/privacy" target="_blank">политикой конфиденциальности</a> (GDPR)</span>
                </label>
                @if (form.controls.consent.touched && form.controls.consent.invalid) { <span class="field-error full">Необходимо согласие</span> }
              </div>
              @if (error()) { <div class="alert alert-error"><app-icon name="alert" [size]="18" /> {{ error() }}</div> }
              <div class="actions">
                <button type="button" class="btn btn-ghost" (click)="step.set(1)">Назад</button>
                <button type="submit" class="btn btn-primary btn-lg" [disabled]="submitting()">{{ submitting() ? 'Отправляем…' : 'Записаться на просмотр' }}</button>
              </div>
            </form>
          }
        </section>

        <!-- STEP 3 -->
        <section class="card step" [class.muted-step]="step() < 3">
          <header class="step-head"><span class="num">3</span><h3>Готово</h3></header>
          @if (step() === 3 && created(); as v) {
            <div class="done-box">
              <span class="ok"><app-icon name="check" [size]="32" [stroke]="2.4" /></span>
              <h2>Заявка отправлена!</h2>
              <p class="muted">Просмотр {{ v.preferredDate | humanDate }} в {{ v.preferredTime }}. Оператор подтвердит запись — уведомление придёт на сайте.</p>
              <div class="row">
                <a class="btn btn-primary" routerLink="/bookings">Мои заявки</a>
                <a class="btn btn-outline" [routerLink]="['/properties', id(), 'rent']">Подать заявку на аренду</a>
              </div>
            </div>
          }
        </section>
      </div>
    </div>`,
  styles: [`
    .narrow { max-width: 980px; }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--text-2); font-weight: 600; margin-bottom: 12px; }
    h1 { margin-bottom: 20px; }
    .prop { display: flex; gap: 16px; align-items: center; padding: 12px; margin-bottom: 20px; }
    .prop img { width: 110px; height: 80px; border-radius: 12px; object-fit: cover; }
    .prop div { display: flex; flex-direction: column; gap: 2px; }
    .prop strong { color: var(--navy); font-size: 16px; }
    .price { font-weight: 700; color: var(--navy); }
    .steps { display: flex; flex-direction: column; gap: 14px; }
    .step { padding: 20px 24px; }
    .muted-step { opacity: .6; }
    .step-head { display: flex; align-items: center; gap: 14px; }
    .num { width: 34px; height: 34px; border-radius: 50%; background: var(--teal-50); color: var(--teal-700); display: grid; place-items: center; font-weight: 700; flex-shrink: 0; }
    .step:not(.muted-step) .num { background: var(--teal-600); color: #fff; }
    .step.done .num { background: var(--teal-50); color: var(--teal-700); }
    .summary { margin-left: auto; font-weight: 600; color: var(--teal-700); }
    .pick { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 20px; }
    .slots-col h4 { margin-bottom: 14px; }
    .slots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .slot { height: 48px; border-radius: 12px; border: 1px solid var(--border-strong); background: #fff; font: inherit; font-weight: 600; font-size: 15px; color: var(--navy); cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; }
    .slot small { font-size: 10px; font-weight: 500; color: var(--muted); }
    .slot:hover:not(:disabled) { border-color: var(--teal); }
    .slot.sel { background: var(--teal-600); border-color: var(--teal-600); color: #fff; }
    .slot:disabled { background: var(--surface-2); color: #b6c0c8; cursor: not-allowed; }
    .hint { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: var(--muted); margin-top: 18px; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    .actions .btn-lg { min-width: 240px; }
    .form { margin-top: 20px; display: flex; flex-direction: column; gap: 16px; }
    .field > span { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .done-box { text-align: center; padding: 24px 0 8px; display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .ok { width: 72px; height: 72px; border-radius: 50%; background: var(--teal-600); color: #fff; display: grid; place-items: center; }
    @media (max-width: 760px) { .pick { grid-template-columns: 1fr; } }
  `],
})
export class ViewingBookingComponent {
  protected auth = inject(AuthService);
  private properties = inject(PropertyService);
  private bookings = inject(BookingService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  readonly id = input.required<string>();

  protected readonly property = signal<Property | null>(null);
  protected readonly slots = signal<ViewingSlot[]>([]);
  protected readonly loadingSlots = signal(true);
  protected readonly date = signal<string | null>(null);
  protected readonly slotId = signal<string | null>(null);
  protected readonly step = signal(1);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly created = signal<ViewingRequest | null>(null);

  protected readonly fullName = computed(() => `${this.auth.user()?.firstName ?? ''} ${this.auth.user()?.lastName ?? ''}`);
  protected readonly availableDates = computed(() => new Set(this.slots().filter(s => s.isAvailable).map(s => s.date)));
  protected readonly daySlots = computed(() => this.slots().filter(s => s.date === this.date()));
  protected readonly selectedSlot = computed(() => this.slots().find(s => s.id === this.slotId()) ?? null);

  protected readonly form = this.fb.nonNullable.group({
    phone: [this.auth.user()?.phone ?? '', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    language: ['ru'],
    comment: ['', Validators.maxLength(500)],
    consent: [false, Validators.requiredTrue],
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.properties.get(id).subscribe(p => this.property.set(p));
      this.loadSlots(id);
    });
    // reset the chosen slot when the day changes
    effect(() => {
      this.date();
      this.slotId.set(null);
    });
  }

  private loadSlots(id: string, keepDate = false): void {
    this.loadingSlots.set(true);
    this.properties.availability(id).subscribe({
      next: a => {
        this.slots.set(a.slots);
        if (!keepDate) {
          const first = a.slots.find(s => s.isAvailable);
          this.date.set(first?.date ?? null);
        }
        this.loadingSlots.set(false);
      },
      error: () => this.loadingSlots.set(false),
    });
  }

  submit(): void {
    this.form.markAllAsTouched();
    const slot = this.selectedSlot();
    if (this.form.invalid || !slot) return;
    this.submitting.set(true);
    this.error.set(null);
    const { phone, comment, language } = this.form.getRawValue();
    this.bookings.createViewing({ propertyId: this.id(), slotId: slot.id, phone, comment: [comment, language !== 'ru' ? `Язык: ${language}` : ''].filter(Boolean).join('\n') }).subscribe({
      next: v => {
        this.created.set(v);
        this.step.set(3);
        this.submitting.set(false);
        this.toast.success('Заявка на просмотр отправлена');
      },
      error: e => {
        this.submitting.set(false);
        this.error.set(apiErrorMessage(e));
        if (e.status === 409) {
          // slot was taken meanwhile — refresh and go back to the picker
          this.loadSlots(this.id(), true);
          this.slotId.set(null);
          this.step.set(1);
          this.toast.error(apiErrorMessage(e));
        }
      },
    });
  }
}
