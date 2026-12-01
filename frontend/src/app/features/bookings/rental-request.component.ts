import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { debounceTime, filter } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../core/interceptors/http.interceptors';
import { Property, RentalRequest, ResourceType, Room } from '../../core/models';
import { BookingService } from '../../core/services/booking.service';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { addMonths, monthsBetween, todayIso } from '../../core/utils/dates';
import { RESOURCE_LABEL } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { EurPipe, HumanDatePipe, PluralPipe } from '../../shared/pipes/format.pipes';

/** start ≥ today, end > start, duration ≥ minimum stay */
function periodValidator(minMonths: () => number): ValidatorFn {
  return (g: AbstractControl): ValidationErrors | null => {
    const start = g.get('startDate')?.value as string;
    const end = g.get('endDate')?.value as string;
    if (!start || !end) return null;
    if (start < todayIso()) return { startPast: true };
    if (end <= start) return { endBeforeStart: true };
    if (monthsBetween(start, end) < minMonths()) return { tooShort: true };
    return null;
  };
}

@Component({
  selector: 'app-rental-request',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, ImgFallbackDirective, EurPipe, HumanDatePipe, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <a class="back" [routerLink]="['/properties', id()]"><app-icon name="chevron-left" [size]="18" /> К объявлению</a>
      <h1>Заявка на аренду</h1>

      @if (created(); as r) {
        <div class="card card-pad done-box">
          <span class="ok"><app-icon name="check" [size]="32" [stroke]="2.4" /></span>
          <h2>Заявка отправлена</h2>
          <p class="muted">{{ r.resourceLabel }} · {{ r.startDate | humanDate }} — {{ r.endDate | humanDate }}</p>
          <p class="muted small">Статус «Ожидает» не резервирует жильё: место закрепится за вами после подтверждения оператором. Мы создали чат по заявке.</p>
          <div class="row">
            <a class="btn btn-primary" routerLink="/bookings">Мои заявки</a>
            @if (r.chatId) { <a class="btn btn-outline" [routerLink]="['/chat', r.chatId]"><app-icon name="message" [size]="18" /> Открыть чат</a> }
          </div>
        </div>
      } @else { @if (property(); as p) {
        <div class="layout">
          <form class="card card-pad form" [formGroup]="form" (ngSubmit)="submit()">
            <section>
              <h3>1. Период аренды</h3>
              <p class="muted small">Минимальный срок — {{ p.minStayMonths | plural: 'месяц' : 'месяца' : 'месяцев' }}</p>
              <div class="form-grid" style="margin-top: 12px">
                <label class="field">
                  <span>Дата начала *</span>
                  <input class="input" type="date" formControlName="startDate" [min]="today" />
                </label>
                <label class="field">
                  <span>Дата окончания *</span>
                  <input class="input" type="date" formControlName="endDate" [min]="form.value.startDate || today" />
                </label>
              </div>
              @if (form.errors && (form.controls.startDate.touched || form.controls.endDate.touched)) {
                <span class="field-error">
                  @if (form.hasError('startPast')) { Дата начала не может быть в прошлом. }
                  @if (form.hasError('endBeforeStart')) { Дата окончания должна быть позже даты начала. }
                  @if (form.hasError('tooShort')) { Срок меньше минимального ({{ p.minStayMonths }} мес.). }
                </span>
              }
              @if (serverErrors()['startDate'] || serverErrors()['endDate']) {
                <span class="field-error">{{ serverErrors()['startDate'] || serverErrors()['endDate'] }}</span>
              }
            </section>

            <section>
              <h3>2. {{ resourceTitle() }}</h3>
              @if (checking()) {
                <div class="res-grid">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton" style="height: 78px"></div> }</div>
              } @else if (resourceType() === 'property') {
                <button type="button" class="res" [class.sel]="form.value.resourceId === p.id" [disabled]="!wholeFree()" (click)="choose(p.id)">
                  <app-icon name="home" [size]="22" />
                  <strong>Вся квартира</strong>
                  <span>{{ wholeFree() ? 'Свободна на выбранный период' : 'Занята на выбранный период' }}</span>
                </button>
              } @else {
                <div class="res-grid">
                  @for (r of rooms(); track r.id) {
                    @if (resourceType() === 'room') {
                      <button type="button" class="res" [class.sel]="form.value.resourceId === r.id" [disabled]="r.availableBeds < r.beds.length" (click)="choose(r.id)">
                        <app-icon name="door" [size]="22" />
                        <strong>Комната {{ r.name }}</strong>
                        <span>{{ r.availableBeds < r.beds.length ? 'Занята' : (r.price ? (r.price | eur) + ' / мес' : 'Свободна') }}@if (r.areaM2) { · {{ r.areaM2 }} м²}</span>
                      </button>
                    } @else {
                      @for (b of r.beds; track b.id) {
                        <button type="button" class="res" [class.sel]="form.value.resourceId === b.id" [disabled]="b.isOccupied" (click)="choose(b.id)">
                          <app-icon name="bed" [size]="22" />
                          <strong>{{ r.name }} · место {{ b.name }}</strong>
                          <span>{{ b.isOccupied ? 'Занято' : 'Свободно' }}</span>
                        </button>
                      }
                    }
                  }
                </div>
              }
              @if (form.controls.resourceId.touched && form.controls.resourceId.invalid) { <span class="field-error">Выберите {{ resourceType() === 'bed' ? 'место' : 'комнату' }}</span> }
              <p class="muted small" style="margin-top: 10px"><app-icon name="info" [size]="14" /> Занятость рассчитана по подтверждённым бронированиям на выбранные даты.</p>
            </section>

            <section>
              <h3>3. Сообщение оператору</h3>
              <textarea class="textarea" formControlName="message" maxlength="1000" placeholder="Расскажите о себе: университет, курс, когда планируете заселиться"></textarea>
              <label class="check" style="margin-top: 12px">
                <input type="checkbox" formControlName="consent" />
                <span>Согласен(на) на обработку персональных данных (<a routerLink="/privacy" target="_blank">GDPR</a>)</span>
              </label>
              @if (form.controls.consent.touched && form.controls.consent.invalid) { <span class="field-error">Необходимо согласие</span> }
            </section>

            @if (error()) { <div class="alert alert-error"><app-icon name="alert" [size]="18" /> {{ error() }}</div> }

            <button class="btn btn-primary btn-lg" type="submit" [disabled]="submitting()">{{ submitting() ? 'Отправляем…' : 'Отправить заявку' }}</button>
          </form>

          <aside class="card summary">
            <img [src]="p.images[0]" alt="" appImgFallback />
            <div class="sum-body">
              <strong>{{ p.title }}</strong>
              <span class="muted small">{{ p.address }}</span>
              <div class="divider" style="margin: 12px 0"></div>
              <div class="line"><span>Формат</span><b>{{ resourceLabel() }}</b></div>
              <div class="line"><span>Стоимость</span><b>{{ (chosenRoomPrice() ?? p.price) | eur }} / мес</b></div>
              <div class="line"><span>Депозит</span><b>{{ p.deposit | eur }}</b></div>
              @if (months() > 0) {
                <div class="line"><span>Срок</span><b>{{ months() | plural: 'месяц' : 'месяца' : 'месяцев' }}</b></div>
              }
              <div class="line"><span>Коммунальные</span><b>{{ p.utilitiesIncluded ? 'включены' : 'отдельно' }}</b></div>
            </div>
          </aside>
        </div>
      } @else {
        <div class="skeleton" style="height: 480px"></div>
      } }
    </div>`,
  styles: [`
    .narrow { max-width: 1100px; }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--text-2); font-weight: 600; margin-bottom: 12px; }
    h1 { margin-bottom: 20px; }
    .layout { display: grid; grid-template-columns: 1fr 340px; gap: 24px; align-items: start; }
    .form { display: flex; flex-direction: column; gap: 28px; }
    .form h3 { margin-bottom: 4px; }
    .field > span { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .res-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
    .res { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 14px; border: 1.5px solid var(--border-strong); background: #fff; cursor: pointer; font: inherit; text-align: left; color: var(--navy); width: 100%; }
    .res strong { font-size: 14px; }
    .res span { font-size: 12px; color: var(--blue); font-weight: 600; }
    .res:hover:not(:disabled) { border-color: var(--teal); }
    .res.sel { border-color: var(--teal-600); background: var(--teal-50); box-shadow: 0 0 0 3px rgba(46,196,182,.15); }
    .res:disabled { background: var(--surface-2); color: #a9b4bd; cursor: not-allowed; }
    .res:disabled span { color: #a9b4bd; }
    .summary { position: sticky; top: calc(var(--header-h) + 24px); overflow: hidden; }
    .summary img { width: 100%; height: 170px; object-fit: cover; }
    .sum-body { padding: 18px; display: flex; flex-direction: column; gap: 4px; }
    .sum-body strong { color: var(--navy); }
    .line { display: flex; justify-content: space-between; font-size: 14px; padding: 4px 0; color: var(--text-2); }
    .line b { color: var(--navy); }
    .done-box { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 40px; }
    .ok { width: 72px; height: 72px; border-radius: 50%; background: var(--teal-600); color: #fff; display: grid; place-items: center; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .res-grid { grid-template-columns: repeat(2, 1fr); } .summary { position: static; } }
  `],
})
export class RentalRequestComponent {
  private properties = inject(PropertyService);
  private bookings = inject(BookingService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);

  readonly id = input.required<string>();

  protected readonly today = todayIso();
  protected readonly property = signal<Property | null>(null);
  protected readonly rooms = signal<Room[]>([]);
  protected readonly checking = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly created = signal<RentalRequest | null>(null);
  private readonly period = signal<{ start: string; end: string }>({ start: '', end: '' });

  protected readonly resourceType = computed<ResourceType>(() => {
    const t = this.property()?.propertyType;
    return t === 'apartment' ? 'property' : t === 'shared_room' ? 'bed' : 'room';
  });
  protected readonly resourceTitle = computed(() => ({ property: 'Объект аренды', room: 'Выберите комнату', bed: 'Выберите спальное место' })[this.resourceType()]);
  protected readonly wholeFree = computed(() => this.rooms().length > 0 && this.rooms().every(r => r.availableBeds === r.beds.length));
  protected readonly months = computed(() => {
    const { start, end } = this.period();
    return start && end && end > start ? Math.max(1, monthsBetween(start, end)) : 0;
  });
  private readonly selectedId = signal<string>('');
  protected readonly resourceLabel = computed(() => {
    const id = this.selectedId();
    if (!id) return RESOURCE_LABEL[this.resourceType()];
    if (this.resourceType() === 'property') return 'Вся квартира';
    for (const r of this.rooms()) {
      if (r.id === id) return `Комната ${r.name}`;
      const b = r.beds.find(x => x.id === id);
      if (b) return `Комната ${r.name}, место ${b.name}`;
    }
    return RESOURCE_LABEL[this.resourceType()];
  });
  protected readonly chosenRoomPrice = computed(() => this.rooms().find(r => r.id === this.selectedId())?.price ?? null);

  protected readonly form = this.fb.nonNullable.group({
    startDate: [addMonths(todayIso(), 1).slice(0, 8) + '01', Validators.required],
    endDate: ['', Validators.required],
    resourceId: ['', Validators.required],
    message: ['', Validators.maxLength(1000)],
    consent: [false, Validators.requiredTrue],
  }, { validators: periodValidator(() => this.property()?.minStayMonths ?? 1) });

  constructor() {
    effect(() => {
      const id = this.id();
      this.properties.get(id).subscribe(p => {
        this.property.set(p);
        const start = this.form.controls.startDate.value;
        this.form.controls.endDate.setValue(addMonths(start, Math.max(p.minStayMonths, 10)));
      });
    });

    // Re-check availability for the chosen period (spec §5.4: check before creating the request)
    this.form.valueChanges.pipe(
      debounceTime(300),
      filter(() => !!this.property()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(v => {
      this.selectedId.set(v.resourceId ?? '');
      const start = v.startDate ?? '';
      const end = v.endDate ?? '';
      const prev = this.period();
      if (start === prev.start && end === prev.end) return;
      this.period.set({ start, end });
      if (start && end && end > start) this.checkAvailability(start, end);
    });
  }

  choose(id: string): void {
    this.form.controls.resourceId.setValue(id);
    this.form.controls.resourceId.markAsTouched();
  }

  private checkAvailability(start: string, end: string): void {
    this.checking.set(true);
    this.properties.availability(this.id(), start, end).subscribe({
      next: a => {
        this.rooms.set(a.rooms);
        this.checking.set(false);
        // drop a selection that became unavailable for the new period
        const sel = this.form.controls.resourceId.value;
        if (sel && !this.isFree(sel)) this.form.controls.resourceId.setValue('');
      },
      error: () => this.checking.set(false),
    });
  }

  private isFree(id: string): boolean {
    if (this.resourceType() === 'property') return this.wholeFree();
    for (const r of this.rooms()) {
      if (r.id === id) return r.availableBeds === r.beds.length;
      const b = r.beds.find(x => x.id === id);
      if (b) return !b.isOccupied;
    }
    return false;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.submitting.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    this.bookings.createRental({
      propertyId: this.id(), resourceType: this.resourceType(), resourceId: v.resourceId,
      startDate: v.startDate, endDate: v.endDate, message: v.message.trim(),
    }).subscribe({
      next: r => {
        this.created.set(r);
        this.submitting.set(false);
        this.toast.success('Заявка на аренду отправлена');
      },
      error: e => {
        this.submitting.set(false);
        this.serverErrors.set(apiFieldErrors(e));
        this.error.set(apiErrorMessage(e));
        if (e.status === 409) this.checkAvailability(v.startDate, v.endDate);
      },
    });
  }
}
