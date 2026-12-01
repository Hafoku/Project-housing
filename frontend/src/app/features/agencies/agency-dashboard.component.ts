import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Agency, Bed, Property } from '../../core/models';
import { AgencyService } from '../../core/services/account.services';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { PROPERTY_TYPE_LABEL } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { AvailabilityBadgeComponent, EmptyStateComponent, StatusBadgeComponent } from '../../shared/components/ui.components';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { AgoPipe, EurPipe } from '../../shared/pipes/format.pipes';

type Filter = 'all' | 'active' | 'pending_moderation' | 'archived';

@Component({
  selector: 'app-agency-dashboard',
  standalone: true,
  imports: [RouterLink, IconComponent, StatusBadgeComponent, AvailabilityBadgeComponent, EmptyStateComponent, ImgFallbackDirective, EurPipe, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Кабинет агентства</h1>
          <p>{{ agency()?.name ?? 'Все агентства (администратор)' }}
            @if (agency(); as a) { · <app-status-badge [status]="a.status === 'approved' ? 'active' : 'pending'" /> }
          </p>
        </div>
        <a class="btn btn-primary" routerLink="/agency/properties/new" [class.disabled]="!canCreate()"><app-icon name="plus" [size]="18" /> Добавить объявление</a>
      </div>

      @if (agency()?.mode === 'contact_only') {
        <div class="alert alert-info" style="margin-bottom: 16px"><app-icon name="info" [size]="18" /> Агентство работает в режиме «Только контакты»: объявления размещает платформа.</div>
      }

      <div class="grid-4" style="margin-bottom: 24px">
        <div class="card stat"><div class="label">Опубликовано</div><div class="value">{{ count('active') }}</div></div>
        <div class="card stat"><div class="label">На модерации</div><div class="value">{{ count('pending_moderation') }}</div></div>
        <div class="card stat"><div class="label">Свободных мест</div><div class="value">{{ freeBeds() }}<span class="muted" style="font-size: 16px"> / {{ totalBeds() }}</span></div></div>
        <div class="card stat"><div class="label">В архиве</div><div class="value">{{ count('archived') }}</div></div>
      </div>

      <div class="row" style="margin-bottom: 14px">
        <div class="tabs">
          @for (f of filters; track f.key) {
            <button class="tab" [class.active]="filter() === f.key" (click)="filter.set(f.key)">{{ f.label }}</button>
          }
        </div>
      </div>

      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th>Объект</th><th>Статус</th><th>Доступность</th><th>Цена</th><th>Обновлено</th><th></th></tr></thead>
          <tbody>
            @for (p of visible(); track p.id) {
              <tr>
                <td>
                  <div class="cell-prop">
                    <img [src]="p.images[0]" alt="" appImgFallback />
                    <div>
                      <a class="bold" [routerLink]="['/properties', p.id]">{{ p.title }}</a>
                      <div class="muted xs">{{ typeLabel[p.propertyType] }} · {{ p.neighborhood }} @if (p.externalId) { · ext: {{ p.externalId }} }</div>
                    </div>
                  </div>
                </td>
                <td><app-status-badge [status]="p.status" /></td>
                <td>
                  <app-availability-badge [level]="p.availability" />
                  <div class="muted xs" style="margin-top: 4px">{{ p.availableBeds }} / {{ p.totalBeds }} мест</div>
                </td>
                <td class="bold">{{ p.price | eur }}</td>
                <td class="muted small">{{ p.updatedAt | ago }}</td>
                <td>
                  <div class="actions">
                    <button class="btn btn-ghost btn-sm" (click)="toggleExpand(p.id)" title="Доступность"><app-icon name="users" [size]="16" /></button>
                    <a class="btn btn-ghost btn-sm" [routerLink]="['/agency/properties', p.id, 'edit']" title="Редактировать"><app-icon name="edit" [size]="16" /></a>
                    @if (p.status === 'archived') {
                      <button class="btn btn-soft btn-sm" (click)="setStatus(p, 'pending_moderation')">Восстановить</button>
                    } @else {
                      <button class="btn btn-ghost btn-sm" (click)="setStatus(p, 'archived')" title="В архив"><app-icon name="archive" [size]="16" /></button>
                    }
                  </div>
                </td>
              </tr>
              @if (expanded() === p.id) {
                <tr class="expand">
                  <td colspan="6">
                    <div class="avail">
                      <p class="small muted"><app-icon name="info" [size]="14" /> Места, занятые бронированиями платформы, рассчитываются автоматически. Здесь можно отметить места, занятые вне платформы.</p>
                      <div class="rooms">
                        @for (r of p.rooms; track r.id) {
                          <div class="room">
                            <strong>Комната {{ r.name }}</strong>
                            <div class="beds">
                              @for (b of r.beds; track b.id) {
                                <button class="bed" [class.busy]="b.isOccupied" (click)="toggleBed(p, b)" [disabled]="busyBed() === b.id">
                                  <app-icon name="bed" [size]="16" /> {{ b.name }} · {{ b.isOccupied ? 'занято' : 'свободно' }}
                                </button>
                              }
                            </div>
                          </div>
                        }
                      </div>
                    </div>
                  </td>
                </tr>
              }
            } @empty {
              <tr><td colspan="6"><app-empty icon="building" title="Нет объявлений" text="Добавьте первый объект — он появится в каталоге после модерации." /></td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>`,
  styles: [`
    .disabled { opacity: .5; pointer-events: none; }
    .expand td { background: var(--surface-2) !important; }
    .avail { display: flex; flex-direction: column; gap: 12px; }
    .rooms { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
    .room { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .room strong { color: var(--navy); font-size: 14px; }
    .beds { display: flex; flex-wrap: wrap; gap: 6px; }
    .bed { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--blue); color: var(--blue); background: var(--blue-50); border-radius: 8px; padding: 5px 10px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
    .bed.busy { border-color: var(--border-strong); color: var(--muted); background: #eef1f4; }
  `],
})
export class AgencyDashboardComponent {
  private auth = inject(AuthService);
  private properties = inject(PropertyService);
  private agencies = inject(AgencyService);
  private toast = inject(ToastService);

  protected readonly typeLabel = PROPERTY_TYPE_LABEL;
  protected readonly items = signal<Property[]>([]);
  protected readonly agency = signal<Agency | null>(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly expanded = signal<string | null>(null);
  protected readonly busyBed = signal<string | null>(null);

  protected readonly filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'Все' }, { key: 'active', label: 'Опубликованные' }, { key: 'pending_moderation', label: 'На модерации' }, { key: 'archived', label: 'Архив' },
  ];
  protected readonly visible = computed(() => (this.filter() === 'all' ? this.items() : this.items().filter(p => p.status === this.filter())));
  protected readonly freeBeds = computed(() => this.items().filter(p => p.status === 'active').reduce((s, p) => s + p.availableBeds, 0));
  protected readonly totalBeds = computed(() => this.items().filter(p => p.status === 'active').reduce((s, p) => s + p.totalBeds, 0));
  protected readonly canCreate = computed(() => this.auth.role() === 'admin' || (this.agency()?.status === 'approved' && this.agency()?.mode === 'managed'));

  constructor() {
    this.load();
    const agencyId = this.auth.user()?.agencyId;
    if (agencyId) this.agencies.get(agencyId).subscribe(a => this.agency.set(a));
  }

  count(status: Property['status']): number {
    return this.items().filter(p => p.status === status).length;
  }

  private load(): void {
    this.properties.mine().subscribe(res => this.items.set(res.results));
  }

  toggleExpand(id: string): void {
    this.expanded.update(v => (v === id ? null : id));
  }

  setStatus(p: Property, status: 'archived' | 'pending_moderation'): void {
    if (status === 'archived' && !confirm(`Перенести «${p.title}» в архив? Объявление исчезнет из каталога.`)) return;
    this.properties.update(p.id, { status }).subscribe({
      next: upd => {
        this.replace(upd);
        this.toast.success(status === 'archived' ? 'Объявление в архиве' : 'Отправлено на модерацию');
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  toggleBed(p: Property, b: Bed): void {
    this.busyBed.set(b.id);
    this.properties.setBedOccupied(p.id, b.id, !b.isOccupied).subscribe({
      next: upd => { this.replace(upd); this.busyBed.set(null); },
      error: e => { this.busyBed.set(null); this.toast.error(apiErrorMessage(e)); },
    });
  }

  private replace(p: Property): void {
    this.items.update(list => list.map(x => (x.id === p.id ? p : x)));
  }
}
