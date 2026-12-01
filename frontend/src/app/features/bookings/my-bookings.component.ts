import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Occupancy, RentalRequest, Reservation, ViewingRequest } from '../../core/models';
import { BookingService } from '../../core/services/booking.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/components/icon.component';
import { EmptyStateComponent, StatusBadgeComponent } from '../../shared/components/ui.components';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { AgoPipe, HumanDatePipe } from '../../shared/pipes/format.pipes';

type Tab = 'viewings' | 'rentals' | 'reservations';

@Component({
  selector: 'app-my-bookings',
  standalone: true,
  imports: [RouterLink, IconComponent, StatusBadgeComponent, EmptyStateComponent, ImgFallbackDirective, HumanDatePipe, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Мои заявки</h1>
          <p>Просмотры, заявки на аренду, резервации и заселения</p>
        </div>
        <a class="btn btn-primary" routerLink="/properties"><app-icon name="search" [size]="18" /> Найти жильё</a>
      </div>

      <div class="tabs" style="margin-bottom: 20px">
        <button class="tab" [class.active]="tab() === 'viewings'" (click)="tab.set('viewings')">Просмотры <span class="count">{{ viewings().length }}</span></button>
        <button class="tab" [class.active]="tab() === 'rentals'" (click)="tab.set('rentals')">Заявки на аренду <span class="count">{{ rentals().length }}</span></button>
        <button class="tab" [class.active]="tab() === 'reservations'" (click)="tab.set('reservations')">Бронирования <span class="count">{{ reservations().length + occupancies().length }}</span></button>
      </div>

      @if (loading()) {
        <div class="stack">@for (i of [1, 2, 3]; track i) { <div class="skeleton" style="height: 96px"></div> }</div>
      } @else {
        @switch (tab()) {
          @case ('viewings') {
            <div class="stack">
              @for (v of viewings(); track v.id) {
                <article class="card item">
                  <img [src]="v.property?.image" alt="" appImgFallback />
                  <div class="info">
                    <a class="title" [routerLink]="['/properties', v.propertyId]">{{ v.property?.title }}</a>
                    <span class="meta"><app-icon name="calendar" [size]="16" /> {{ v.preferredDate | humanDate }}, {{ v.preferredTime }}</span>
                    <span class="meta small muted">Создана {{ v.createdAt | ago }}</span>
                  </div>
                  <app-status-badge [status]="v.status" />
                  <div class="acts">
                    @if (v.status === 'pending' || v.status === 'confirmed') {
                      <button class="btn btn-danger btn-sm" (click)="cancelViewing(v)" [disabled]="busy() === v.id">Отменить</button>
                    }
                  </div>
                </article>
              } @empty {
                <div class="card"><app-empty icon="calendar" title="Нет записей на просмотр" text="Откройте объявление и выберите удобное время для просмотра." /></div>
              }
            </div>
          }
          @case ('rentals') {
            <div class="stack">
              @for (r of rentals(); track r.id) {
                <article class="card item">
                  <img [src]="r.property?.image" alt="" appImgFallback />
                  <div class="info">
                    <a class="title" [routerLink]="['/properties', r.propertyId]">{{ r.property?.title }}</a>
                    <span class="meta"><app-icon name="door" [size]="16" /> {{ r.resourceLabel }}</span>
                    <span class="meta"><app-icon name="calendar" [size]="16" /> {{ r.startDate | humanDate }} — {{ r.endDate | humanDate }}</span>
                  </div>
                  <app-status-badge [status]="r.status" />
                  <div class="acts">
                    @if (r.chatId) { <a class="btn btn-soft btn-sm" [routerLink]="['/chat', r.chatId]"><app-icon name="message" [size]="16" /> Чат</a> }
                    @if (r.status === 'pending' || r.status === 'under_review') {
                      <button class="btn btn-danger btn-sm" (click)="cancelRental(r)" [disabled]="busy() === r.id">Отменить</button>
                    }
                  </div>
                </article>
              } @empty {
                <div class="card"><app-empty icon="file-text" title="Нет заявок на аренду" text="Подайте заявку на квартиру, комнату или спальное место." /></div>
              }
            </div>
          }
          @case ('reservations') {
            <div class="stack">
              @for (r of reservations(); track r.id) {
                <article class="card item">
                  <img [src]="r.property?.image" alt="" appImgFallback />
                  <div class="info">
                    <a class="title" [routerLink]="['/properties', r.propertyId]">{{ r.property?.title }}</a>
                    <span class="meta"><app-icon name="key" [size]="16" /> Резервация · {{ r.resourceLabel }}</span>
                    <span class="meta"><app-icon name="calendar" [size]="16" /> {{ r.startDate | humanDate }} — {{ r.endDate | humanDate }}</span>
                  </div>
                  <app-status-badge [status]="r.status" />
                  <div class="acts"></div>
                </article>
              }
              @for (o of occupancies(); track o.id) {
                <article class="card item">
                  <img [src]="o.property?.image" alt="" appImgFallback />
                  <div class="info">
                    <a class="title" [routerLink]="['/properties', o.propertyId]">{{ o.property?.title }}</a>
                    <span class="meta"><app-icon name="home" [size]="16" /> Заселение · {{ o.resourceLabel }}</span>
                    <span class="meta"><app-icon name="calendar" [size]="16" /> {{ o.startDate | humanDate }} — {{ o.endDate | humanDate }}</span>
                  </div>
                  <app-status-badge [status]="o.status" />
                  <div class="acts"></div>
                </article>
              }
              @if (!reservations().length && !occupancies().length) {
                <div class="card"><app-empty icon="key" title="Пока нет бронирований" text="Здесь появятся подтверждённые резервации и заселения после одобрения заявки оператором." /></div>
              }
            </div>
          }
        }
      }
    </div>`,
  styles: [`
    .stack { gap: 12px; }
    .item { display: grid; grid-template-columns: 120px 1fr auto 220px; gap: 18px; align-items: center; padding: 12px 18px 12px 12px; }
    .item img { width: 120px; height: 84px; border-radius: 12px; object-fit: cover; }
    .info { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .title { font-weight: 700; color: var(--navy); font-size: 16px; }
    .meta { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); font-size: 14px; }
    .acts { display: flex; gap: 8px; justify-content: flex-end; }
    @media (max-width: 860px) { .item { grid-template-columns: 90px 1fr; } .item img { width: 90px; height: 70px; } .acts { grid-column: 1 / -1; justify-content: flex-start; } }
  `],
})
export class MyBookingsComponent {
  private bookings = inject(BookingService);
  private toast = inject(ToastService);

  protected readonly tab = signal<Tab>('viewings');
  protected readonly loading = signal(true);
  protected readonly busy = signal<string | null>(null);
  protected readonly viewings = signal<ViewingRequest[]>([]);
  protected readonly rentals = signal<RentalRequest[]>([]);
  protected readonly reservations = signal<Reservation[]>([]);
  protected readonly occupancies = signal<Occupancy[]>([]);

  constructor() {
    this.load();
  }

  private load(): void {
    forkJoin({
      v: this.bookings.viewings(), r: this.bookings.rentals(), res: this.bookings.reservations(), o: this.bookings.occupancies(),
    }).subscribe({
      next: ({ v, r, res, o }) => {
        this.viewings.set(v);
        this.rentals.set(r);
        this.reservations.set(res);
        this.occupancies.set(o);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  cancelViewing(v: ViewingRequest): void {
    if (!confirm('Отменить запись на просмотр?')) return;
    this.busy.set(v.id);
    this.bookings.setViewingStatus(v.id, 'cancelled').subscribe({
      next: upd => { this.viewings.update(l => l.map(x => (x.id === upd.id ? upd : x))); this.busy.set(null); this.toast.success('Запись отменена'); },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  cancelRental(r: RentalRequest): void {
    if (!confirm('Отменить заявку на аренду?')) return;
    this.busy.set(r.id);
    this.bookings.setRentalStatus(r.id, 'cancelled').subscribe({
      next: upd => { this.rentals.update(l => l.map(x => (x.id === upd.id ? upd : x))); this.busy.set(null); this.toast.success('Заявка отменена'); },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }
}
