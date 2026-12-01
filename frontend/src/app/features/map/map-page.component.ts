import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AvailabilityLevel, PropertyFilters, PropertyMapItem } from '../../core/models';
import { PropertyService } from '../../core/services/property.service';
import { AVAILABILITY, pluralRu } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { PropertyMapComponent } from '../../shared/components/property-map.component';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { EurPipe } from '../../shared/pipes/format.pipes';
import { PropertyFiltersComponent, filtersFromQuery, filtersToQuery } from '../properties/property-filters.component';

/** Full-screen interactive map of Messina (spec §4). */
@Component({
  selector: 'app-map-page',
  standalone: true,
  imports: [RouterLink, IconComponent, PropertyMapComponent, PropertyFiltersComponent, ImgFallbackDirective, EurPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <aside class="panel">
        <div class="panel-head">
          <h2>Карта Мессины</h2>
          <a class="btn btn-ghost btn-sm" routerLink="/properties" [queryParams]="qp()"><app-icon name="list" [size]="16" /> Списком</a>
        </div>

        <div class="levels">
          @for (l of levels; track l.key) {
            <button class="lv" [class.off]="hidden().has(l.key)" (click)="toggleLevel(l.key)" [attr.aria-pressed]="!hidden().has(l.key)">
              <i [style.background]="l.color"></i> {{ l.label }} <b>{{ countBy()[l.key] }}</b>
            </button>
          }
        </div>

        <app-property-filters [initial]="filters()" (changed)="apply($event)" />

        <div class="divider"></div>
        <p class="small muted">{{ visible().length }} {{ plural(visible().length) }} на карте</p>
        <div class="mini-list">
          @for (it of visible(); track it.id) {
            <button class="mini" [class.active]="hovered() === it.id" (mouseenter)="hovered.set(it.id)" (mouseleave)="hovered.set(null)" (click)="focus(it.id)">
              <img [src]="it.image" alt="" appImgFallback loading="lazy" />
              <span class="mi-body">
                <span class="mi-title">{{ it.title }}</span>
                <span class="mi-meta"><i [style.background]="color(it.availability)"></i>{{ it.price | eur }} · {{ it.neighborhood }}</span>
              </span>
            </button>
          }
        </div>
      </aside>
      <app-property-map class="map" [items]="visible()" [selectedId]="hovered()" height="100%" (markerHover)="hovered.set($event)" />
    </div>`,
  styles: [`
    .wrap { display: grid; grid-template-columns: 360px 1fr; height: calc(100vh - var(--header-h)); }
    .panel { background: #fff; border-right: 1px solid var(--border); overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
    .panel-head { display: flex; align-items: center; justify-content: space-between; }
    .map { height: 100%; border-radius: 0; }
    .levels { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .lv { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); font: inherit; font-size: 12px; font-weight: 600; color: var(--text); cursor: pointer; }
    .lv b { margin-left: auto; color: var(--navy); }
    .lv i { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
    .lv.off { opacity: .45; text-decoration: line-through; }
    .mini-list { display: flex; flex-direction: column; gap: 8px; }
    .mini { display: flex; gap: 10px; align-items: center; padding: 8px; border-radius: 12px; border: 1px solid var(--border); background: #fff; cursor: pointer; text-align: left; font: inherit; }
    .mini.active, .mini:hover { border-color: var(--teal); background: var(--teal-50); }
    .mini img { width: 64px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; }
    .mi-body { display: flex; flex-direction: column; min-width: 0; }
    .mi-title { font-weight: 600; font-size: 13px; color: var(--navy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mi-meta { font-size: 12px; color: var(--text-2); display: flex; align-items: center; gap: 6px; }
    .mi-meta i { width: 8px; height: 8px; border-radius: 50%; }
    @media (max-width: 860px) { .wrap { grid-template-columns: 1fr; grid-template-rows: auto 60vh; height: auto; } .panel { border-right: 0; } }
  `],
})
export class MapPageComponent {
  private properties = inject(PropertyService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private map = viewChild.required(PropertyMapComponent);

  protected readonly filters = signal<PropertyFilters>(filtersFromQuery(this.route.snapshot.queryParams));
  protected readonly qp = computed(() => filtersToQuery(this.filters()));
  protected readonly items = signal<PropertyMapItem[]>([]);
  protected readonly hidden = signal<Set<AvailabilityLevel>>(new Set());
  protected readonly hovered = signal<string | null>(null);

  protected readonly levels = (['available', 'limited', 'full', 'inactive'] as const).map(key => ({ key, ...AVAILABILITY[key] }));
  protected readonly visible = computed(() => this.items().filter(i => !this.hidden().has(i.availability)));
  protected readonly countBy = computed(() => {
    const out: Record<AvailabilityLevel, number> = { available: 0, limited: 0, full: 0, inactive: 0 };
    this.items().forEach(i => out[i.availability]++);
    return out;
  });

  constructor() {
    this.load();
  }

  apply(f: PropertyFilters): void {
    this.filters.set(f);
    this.router.navigate([], { queryParams: filtersToQuery(f), replaceUrl: true });
    this.load();
  }

  toggleLevel(l: AvailabilityLevel): void {
    this.hidden.update(s => {
      const n = new Set(s);
      if (n.has(l)) n.delete(l); else n.add(l);
      return n;
    });
  }

  focus(id: string): void {
    this.map().focus(id);
  }

  color(l: AvailabilityLevel): string {
    return AVAILABILITY[l].color;
  }

  plural(n: number): string {
    return pluralRu(n, ['объект', 'объекта', 'объектов']);
  }

  private load(): void {
    this.properties.map(this.filters()).subscribe(items => this.items.set(items));
  }
}
