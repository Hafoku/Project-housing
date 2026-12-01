import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmptyStateComponent } from '../../shared/components/ui.components';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="card">
        <app-empty icon="map-pin" title="404 — страница не найдена" text="Возможно, ссылка устарела. Попробуйте найти жильё через каталог.">
          <div class="row"><a class="btn btn-primary" routerLink="/">На главную</a><a class="btn btn-outline" routerLink="/properties">Каталог</a></div>
        </app-empty>
      </div>
    </div>`,
})
export class NotFoundComponent {}

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="card">
        <app-empty icon="shield-check" title="Нет доступа" text="У вашей роли нет прав на этот раздел. Если это ошибка — обратитесь к администратору.">
          <a class="btn btn-primary" routerLink="/">На главную</a>
        </app-empty>
      </div>
    </div>`,
})
export class ForbiddenComponent {}
