import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, map } from 'rxjs';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import {
  Occupancy, OccupancyStatus, RentalRequest, RentalStatus, Reservation, ViewingRequest, ViewingSlot, ViewingStatus,
} from '../../core/models';
import { BookingService } from '../../core/services/booking.service';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, todayIso } from '../../core/utils/dates';
import { COUNTRY_NAME } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { EmptyStateComponent, StatusBadgeComponent } from '../../shared/components/ui.components';
import { AgoPipe, HumanDatePipe } from '../../shared/pipes/format.pipes';

type Tab = 'rentals' | 'viewings' | 'reservations' | 'occupancies' | 'slots';

@Component({
  selector: 'app-operator-dashboard',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, IconComponent, StatusBadgeComponent, EmptyStateComponent, HumanDatePipe, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './operator-dashboard.component.html',
  styles: [`
    .tabs { margin-bottom: 16px; }
    .table td:nth-child(2) { min-width: 220px; }
    .toolbar { display: flex; align-items: center; gap: 16px; margin-bottom: 14px; }
    .who { display: flex; flex-direction: column; }
    .who .bold { color: var(--navy); }
    .stat-tile { cursor: pointer; transition: border-color .15s; }
    .stat-tile:hover { border-color: var(--teal); }
    .stat .value.accent { color: var(--teal-600); }
    .slots-layout { display: grid; grid-template-columns: 340px 1fr; gap: 20px; align-items: start; }
    .slot-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
    .slot { border: 1px solid var(--border); border-radius: 12px; padding: 12px; background: #fff; display: flex; flex-direction: column; gap: 4px; }
    .slot strong { color: var(--navy); font-size: 16px; }
    .slot.booked { background: var(--teal-50); border-color: var(--teal-100); }
    .slot-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .field > span:first-child { font-size: 13px; font-weight: 600; color: var(--text-2); }
    .table .actions { flex-wrap: wrap; min-width: 190px; }
    .msg { max-width: 180px; font-size: 13px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    @media (max-width: 900px) { .slots-layout { grid-template-columns: 1fr; } }
  `],
})
export class OperatorDashboardComponent {
  private bookings = inject(BookingService);
  private properties = inject(PropertyService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected readonly tab = signal<Tab>('rentals');
  protected readonly openOnly = signal(true);
  protected readonly busy = signal<string | null>(null);
  protected readonly countryName: Partial<typeof COUNTRY_NAME> = COUNTRY_NAME;

  protected readonly rentals = signal<RentalRequest[]>([]);
  protected readonly viewings = signal<ViewingRequest[]>([]);
  protected readonly reservations = signal<Reservation[]>([]);
  protected readonly occupancies = signal<Occupancy[]>([]);

  protected readonly shownRentals = computed(() => this.rentals().filter(r => !this.openOnly() || r.status === 'pending' || r.status === 'under_review'));
  protected readonly shownViewings = computed(() => this.viewings().filter(v => !this.openOnly() || v.status === 'pending' || v.status === 'confirmed'));
  protected readonly shownReservations = computed(() => this.reservations().filter(r => !this.openOnly() || r.status === 'confirmed' || r.status === 'pending_confirmation'));
  protected readonly shownOccupancies = computed(() => this.occupancies().filter(o => !this.openOnly() || o.status === 'active' || o.status === 'scheduled'));
  protected readonly occupiedReservationIds = computed(() => new Set(this.occupancies().filter(o => o.status !== 'cancelled').map(o => o.reservationId)));

  protected readonly stats = computed(() => ({
    rentals: this.rentals().filter(r => r.status === 'pending' || r.status === 'under_review').length,
    viewings: this.viewings().filter(v => v.status === 'pending').length,
    reservations: this.reservations().filter(r => r.status === 'confirmed' && !this.occupiedReservationIds().has(r.id)).length,
    occupancies: this.occupancies().filter(o => o.status === 'active').length,
  }));

  /* ---- slots management (§5.5) ---- */
  protected readonly propertyOptions = toSignal(
    this.properties.list({ pageSize: 100 }).pipe(map(r => r.results.map(p => ({ id: p.id, title: p.title })))),
    { initialValue: [] },
  );
  protected readonly slotProperty = signal<string>('');
  protected readonly slotDate = signal<string>(addDays(todayIso(), 1));
  protected readonly slots = signal<ViewingSlot[]>([]);
  protected readonly minDate = todayIso();
  protected readonly slotForm = this.fb.nonNullable.group({
    startTime: ['10:00', Validators.required],
    endTime: ['10:30', Validators.required],
    capacity: [1, [Validators.required, Validators.min(1), Validators.max(10)]],
  }, { validators: g => (g.get('endTime')!.value <= g.get('startTime')!.value ? { order: true } : null) });

  constructor() {
    this.reload();
  }

  reload(): void {
    forkJoin({
      r: this.bookings.rentals(), v: this.bookings.viewings(), res: this.bookings.reservations(), o: this.bookings.occupancies(),
    }).subscribe(({ r, v, res, o }) => {
      this.rentals.set(r);
      this.viewings.set(v);
      this.reservations.set(res);
      this.occupancies.set(o);
    });
  }

  /* ---- rentals ---- */
  setRental(r: RentalRequest, status: RentalStatus): void {
    if (status === 'rejected' && !confirm('Отклонить заявку?')) return;
    this.busy.set(r.id);
    this.bookings.setRentalStatus(r.id, status).subscribe({
      next: () => {
        this.busy.set(null);
        this.toast.success(status === 'approved' ? 'Заявка одобрена — резервация создана' : 'Статус обновлён');
        this.reload(); // approval creates a reservation and may auto-reject conflicting requests
      },
      error: e => {
        this.busy.set(null);
        this.toast.error(apiErrorMessage(e));
      },
    });
  }

  /* ---- viewings ---- */
  setViewing(v: ViewingRequest, status: ViewingStatus): void {
    this.busy.set(v.id);
    this.bookings.setViewingStatus(v.id, status).subscribe({
      next: upd => {
        this.busy.set(null);
        this.viewings.update(l => l.map(x => (x.id === upd.id ? upd : x)));
        this.toast.success('Статус просмотра обновлён');
      },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  /* ---- reservations ---- */
  cancelReservation(r: Reservation): void {
    if (!confirm('Отменить резервацию? Ресурс будет освобождён.')) return;
    this.busy.set(r.id);
    this.bookings.setReservationStatus(r.id, 'cancelled').subscribe({
      next: () => { this.busy.set(null); this.toast.success('Резервация отменена, ресурс освобождён'); this.reload(); },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  checkIn(r: Reservation): void {
    this.busy.set(r.id);
    this.bookings.createOccupancy(r.id).subscribe({
      next: () => { this.busy.set(null); this.toast.success('Заселение зарегистрировано'); this.reload(); },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  /* ---- occupancies ---- */
  setOccupancy(o: Occupancy, status: OccupancyStatus): void {
    if (!confirm(status === 'completed' ? 'Завершить проживание? Место освободится.' : 'Отменить заселение?')) return;
    this.busy.set(o.id);
    this.bookings.setOccupancyStatus(o.id, status).subscribe({
      next: upd => { this.busy.set(null); this.occupancies.update(l => l.map(x => (x.id === upd.id ? upd : x))); this.toast.success('Статус обновлён'); },
      error: e => { this.busy.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  /* ---- slots ---- */
  loadSlots(): void {
    if (!this.slotProperty() || !this.slotDate()) return;
    this.bookings.slots(this.slotProperty(), this.slotDate()).subscribe(s => this.slots.set(s));
  }

  setSlotProperty(id: string): void { this.slotProperty.set(id); this.loadSlots(); }
  setSlotDate(d: string): void { this.slotDate.set(d); this.loadSlots(); }

  addSlot(): void {
    this.slotForm.markAllAsTouched();
    if (this.slotForm.invalid || !this.slotProperty()) return;
    this.bookings.createSlot({ propertyId: this.slotProperty(), date: this.slotDate(), ...this.slotForm.getRawValue() }).subscribe({
      next: () => { this.toast.success('Слот добавлен'); this.loadSlots(); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  deleteSlot(s: ViewingSlot): void {
    this.bookings.deleteSlot(s.id).subscribe({
      next: () => { this.slots.update(l => l.filter(x => x.id !== s.id)); this.toast.success('Слот удалён'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }
}
