import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Property } from '../../core/models';
import { FavoritesService } from '../../core/services/account.services';
import { PROPERTY_TYPE_LABEL } from '../../core/utils/labels';
import { ImgFallbackDirective } from '../directives/img-fallback.directive';
import { EurPipe, PluralPipe } from '../pipes/format.pipes';
import { IconComponent } from './icon.component';
import { AvailabilityBadgeComponent, OccupancyStripComponent, ResidentsComponent } from './ui.components';

@Component({
  selector: 'app-property-card',
  standalone: true,
  imports: [RouterLink, IconComponent, ImgFallbackDirective, EurPipe, PluralPipe, AvailabilityBadgeComponent, OccupancyStripComponent, ResidentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="card pc" [class.active]="highlighted()" (mouseenter)="hover.emit(p().id)" (mouseleave)="hover.emit(null)">
      <a class="media" [routerLink]="['/properties', p().id]">
        <img [src]="p().images[0]" [alt]="p().title" loading="lazy" appImgFallback />
        <span class="price">{{ p().price | eur }} <small>/ мес</small></span>
        <span class="avail"><app-availability-badge [level]="p().availability" [solid]="true" /></span>
      </a>
      <button class="fav" type="button" [class.on]="fav()" (click)="favorites.toggle(p().id)"
              [attr.aria-label]="fav() ? 'Убрать из избранного' : 'В избранное'" [attr.aria-pressed]="fav()">
        <app-icon name="heart" [size]="19" />
      </button>

      <div class="body">
        <a class="title" [routerLink]="['/properties', p().id]">{{ p().title }}</a>
        <div class="meta">
          <span><app-icon name="bed" [size]="16" /> {{ p().totalRooms | plural: 'комната' : 'комнаты' : 'комнат' }}</span>
          <span class="sep"></span>
          <span><app-icon name="area" [size]="16" /> {{ p().areaM2 }} м²</span>
          <span class="sep"></span>
          <span class="type">{{ typeLabel() }}</span>
        </div>
        <div class="addr"><app-icon name="map-pin" [size]="16" /> {{ p().city }}, {{ p().neighborhood }}</div>

        @if (!compact()) {
          <app-residents [items]="p().residentsByCountry" />
          <app-occupancy-strip [rooms]="p().rooms" [byBeds]="p().propertyType === 'shared_room'" />
        }
      </div>
    </article>`,
  styles: [`
    .pc { overflow: hidden; position: relative; display: flex; flex-direction: column; transition: box-shadow .2s, transform .2s, border-color .2s; }
    .pc:hover, .pc.active { box-shadow: var(--shadow-lg); border-color: var(--teal-100); }
    .media { position: relative; display: block; aspect-ratio: 16 / 10; background: var(--teal-50); overflow: hidden; }
    .media img { width: 100%; height: 100%; object-fit: cover; transition: transform .4s; }
    .pc:hover .media img { transform: scale(1.04); }
    .price { position: absolute; left: 12px; bottom: 12px; background: rgba(19, 47, 63, .82); color: #fff; font-weight: 700; font-size: 16px; padding: 6px 12px; border-radius: 10px; backdrop-filter: blur(4px); }
    .price small { font-weight: 500; font-size: 13px; opacity: .85; }
    .avail { position: absolute; left: 12px; top: 12px; }
    .fav { position: absolute; top: 12px; right: 12px; width: 38px; height: 38px; border-radius: 50%; border: 0; background: #fff; color: var(--navy); display: grid; place-items: center; cursor: pointer; box-shadow: var(--shadow); transition: color .15s, transform .15s; }
    .fav:hover { transform: scale(1.06); }
    .fav.on { color: var(--red); }
    .fav.on ::ng-deep path { fill: var(--red); }
    .body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
    .title { font-size: 16px; font-weight: 700; color: var(--navy); line-height: 1.3; }
    .title:hover { color: var(--teal-600); }
    .meta { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--text-2); flex-wrap: wrap; }
    .meta span { display: inline-flex; align-items: center; gap: 6px; }
    .sep { width: 1px; height: 14px; background: var(--border-strong); }
    .type { color: var(--teal-700); font-weight: 600; }
    .addr { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-2); }
  `],
})
export class PropertyCardComponent {
  protected favorites = inject(FavoritesService);
  readonly p = input.required<Property>({ alias: 'property' });
  readonly compact = input(false);
  readonly highlighted = input(false);
  readonly hover = output<string | null>();

  protected readonly fav = computed(() => this.favorites.ids().has(this.p().id));
  protected readonly typeLabel = computed(() => PROPERTY_TYPE_LABEL[this.p().propertyType]);
}
