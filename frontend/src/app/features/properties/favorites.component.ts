import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of, catchError } from 'rxjs';
import { Property } from '../../core/models';
import { FavoritesService } from '../../core/services/account.services';
import { PropertyService } from '../../core/services/property.service';
import { PropertyCardComponent } from '../../shared/components/property-card.component';
import { EmptyStateComponent } from '../../shared/components/ui.components';

@Component({
  selector: 'app-favorites',
  standalone: true,
  imports: [RouterLink, PropertyCardComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Избранное</h1>
          <p>Сохранённые объявления хранятся в этом браузере</p>
        </div>
      </div>
      @if (loading()) {
        <div class="grid-3">@for (i of [1, 2, 3]; track i) { <div class="skeleton" style="height: 420px"></div> }</div>
      } @else if (visible().length) {
        <div class="grid-3">
          @for (p of visible(); track p.id) { <app-property-card [property]="p" /> }
        </div>
      } @else {
        <div class="card">
          <app-empty icon="heart" title="Здесь пока пусто" text="Нажмите на сердечко на карточке объявления, чтобы сохранить его.">
            <a class="btn btn-primary" routerLink="/properties">Перейти в каталог</a>
          </app-empty>
        </div>
      }
    </div>`,
})
export class FavoritesComponent {
  private favorites = inject(FavoritesService);
  private properties = inject(PropertyService);

  protected readonly loading = signal(true);
  private readonly loaded = signal<Property[]>([]);
  /** Hide cards un-favourited on this page without refetching. */
  protected readonly visible = computed(() => this.loaded().filter(p => this.favorites.ids().has(p.id)));

  constructor() {
    effect(() => {
      const ids = [...untracked(() => this.favorites.ids())];
      if (!ids.length) { this.loading.set(false); return; }
      forkJoin(ids.map(id => this.properties.get(id).pipe(catchError(() => of(null))))).subscribe(list => {
        this.loaded.set(list.filter((p): p is Property => !!p));
        this.loading.set(false);
      });
    });
  }
}
