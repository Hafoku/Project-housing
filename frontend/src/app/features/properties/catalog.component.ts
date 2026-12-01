import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Property, PropertyFilters, PropertyMapItem } from '../../core/models';
import { PropertyService } from '../../core/services/property.service';
import { pluralRu } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { PropertyCardComponent } from '../../shared/components/property-card.component';
import { PropertyMapComponent } from '../../shared/components/property-map.component';
import { EmptyStateComponent } from '../../shared/components/ui.components';
import { PropertyFiltersComponent, filtersFromQuery, filtersToQuery } from './property-filters.component';

type View = 'grid' | 'split';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [RouterLink, IconComponent, PropertyCardComponent, PropertyMapComponent, PropertyFiltersComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Поиск жилья</h1>
          <p>Messina · {{ countLabel() }}</p>
        </div>
        <div class="row">
          <select class="select sort" [value]="ordering()" (change)="setOrdering($any($event.target).value)" aria-label="Сортировка">
            <option value="">Сначала новые</option>
            <option value="price">Сначала дешевле</option>
            <option value="-price">Сначала дороже</option>
            <option value="-available_beds">Больше свободных мест</option>
          </select>
          <div class="tabs" role="tablist">
            <button class="tab" [class.active]="view() === 'split'" (click)="view.set('split')"><app-icon name="columns" [size]="16" /> Список + карта</button>
            <button class="tab" [class.active]="view() === 'grid'" (click)="view.set('grid')"><app-icon name="grid" [size]="16" /> Плитка</button>
            <a class="tab" routerLink="/map" [queryParams]="queryParams()"><app-icon name="map" [size]="16" /> Карта</a>
          </div>
        </div>
      </div>

      <div class="layout" [class.split]="view() === 'split'">
        <aside class="card card-pad side">
          <app-property-filters [initial]="filters()" (changed)="apply($event)" />
        </aside>

        <section class="results">
          @if (loading() && !items().length) {
            <div class="list">
              @for (i of [1, 2, 3, 4]; track i) { <div class="skeleton" style="height: 420px"></div> }
            </div>
          } @else if (!items().length) {
            <div class="card">
              <app-empty icon="search" title="Ничего не найдено" text="Попробуйте изменить фильтры: расширить диапазон цены или выбрать другой район." />
            </div>
          } @else {
            <div class="list" [class.three]="view() === 'grid'">
              @for (p of items(); track p.id) {
                <app-property-card [property]="p" [highlighted]="hovered() === p.id" (hover)="hovered.set($event)" />
              }
            </div>
            @if (hasMore()) {
              <div class="more">
                <button class="btn btn-outline" (click)="loadMore()" [disabled]="loading()">
                  {{ loading() ? 'Загрузка…' : 'Показать ещё' }}
                </button>
              </div>
            }
          }
        </section>

        @if (view() === 'split') {
          <aside class="map-pane">
            <app-property-map [items]="mapItems()" [selectedId]="hovered()" height="calc(100vh - var(--header-h) - 48px)" (markerHover)="hovered.set($event)" />
          </aside>
        }
      </div>
    </div>`,
  styles: [`
    .sort { width: 230px; }
    .layout { display: grid; grid-template-columns: 290px 1fr; gap: 24px; align-items: start; }
    .layout.split { grid-template-columns: 290px minmax(0, 1fr) minmax(0, 0.9fr); }
    .side { position: sticky; top: calc(var(--header-h) + 24px); max-height: calc(100vh - var(--header-h) - 48px); overflow-y: auto; }
    .list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
    .list.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .split .list { grid-template-columns: 1fr; }
    .map-pane { position: sticky; top: calc(var(--header-h) + 24px); border-radius: var(--radius); box-shadow: var(--shadow); }
    .more { display: flex; justify-content: center; margin-top: 24px; }
    @media (min-width: 1500px) { .split .list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 1200px) {
      .layout.split { grid-template-columns: 260px 1fr; }
      .map-pane { display: none; }
      .list.three { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 860px) {
      .layout, .layout.split { grid-template-columns: 1fr; }
      .side { position: static; max-height: none; }
      .list, .list.three { grid-template-columns: 1fr; }
    }
  `],
})
export class CatalogComponent {
  private properties = inject(PropertyService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected readonly view = signal<View>('split');
  protected readonly filters = signal<PropertyFilters>(filtersFromQuery(this.route.snapshot.queryParams));
  protected readonly ordering = signal<string>(this.route.snapshot.queryParams['ordering'] ?? '');
  protected readonly items = signal<Property[]>([]);
  protected readonly mapItems = signal<PropertyMapItem[]>([]);
  protected readonly count = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly hasMore = signal(false);
  protected readonly hovered = signal<string | null>(null);
  protected readonly queryParams = signal(filtersToQuery(this.filters()));

  constructor() {
    this.load(true);
  }

  protected countLabel(): string {
    const n = this.count();
    return `Найдено ${n} ${pluralRu(n, ['объект', 'объекта', 'объектов'])}`;
  }

  apply(f: PropertyFilters): void {
    this.filters.set(f);
    this.syncUrl();
    this.load(true);
  }

  setOrdering(o: string): void {
    this.ordering.set(o);
    this.syncUrl();
    this.load(true);
  }

  loadMore(): void {
    this.page.update(p => p + 1);
    this.load(false);
  }

  private syncUrl(): void {
    const qp = { ...filtersToQuery(this.filters()), ordering: this.ordering() || null };
    this.queryParams.set(qp);
    this.router.navigate([], { queryParams: qp, replaceUrl: true });
  }

  private load(reset: boolean): void {
    if (reset) this.page.set(1);
    this.loading.set(true);
    const f = { ...this.filters(), ordering: this.ordering(), page: this.page(), pageSize: 12 };
    this.properties.list(f).subscribe({
      next: res => {
        this.items.update(list => (reset ? res.results : [...list, ...res.results]));
        this.count.set(res.count);
        this.hasMore.set(!!res.next);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    if (reset) this.properties.map(this.filters()).subscribe(m => this.mapItems.set(m.filter(i => i.availability !== 'inactive')));
  }
}
