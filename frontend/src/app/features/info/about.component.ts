import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CoastArtComponent } from '../../shared/components/coast-art.component';
import { IconComponent } from '../../shared/components/icon.component';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink, IconComponent, CoastArtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <section class="hero">
        <app-coast-art />
        <div class="hero-body">
          <h1>О платформе DOMIK</h1>
          <p>Централизованная система поиска, бронирования и управления студенческим жильём. Первый город — Мессина, Сицилия.</p>
        </div>
      </section>

      <div class="grid-3" style="margin-top: 28px">
        @for (p of pillars; track p.title) {
          <div class="card card-pad pillar">
            <span class="ic"><app-icon [name]="p.icon" [size]="26" /></span>
            <h3>{{ p.title }}</h3>
            <p class="text-2">{{ p.text }}</p>
          </div>
        }
      </div>

      <div class="grid-2" style="margin-top: 28px">
        <div class="card card-pad">
          <h3 style="margin-bottom: 12px">Для кого</h3>
          <ul class="list">
            <li><app-icon name="user" [size]="18" /> <span><b>Студенты</b> — поиск, просмотры, заявки и чат с оператором</span></li>
            <li><app-icon name="building" [size]="18" /> <span><b>Агентства</b> — размещение объектов и управление доступностью</span></li>
            <li><app-icon name="headset" [size]="18" /> <span><b>Операторы</b> — обработка заявок, резерваций и заселений</span></li>
            <li><app-icon name="settings" [size]="18" /> <span><b>Администраторы</b> — модерация, роли, интеграции и аудит</span></li>
          </ul>
        </div>
        <div class="card card-pad">
          <h3 style="margin-bottom: 12px">Принципы</h3>
          <ul class="list">
            <li><app-icon name="check" [size]="18" /> Доступность рассчитывается, а не вводится вручную</li>
            <li><app-icon name="check" [size]="18" /> Защита от двойного бронирования одного ресурса</li>
            <li><app-icon name="check" [size]="18" /> Разграничение прав и журнал действий</li>
            <li><app-icon name="check" [size]="18" /> Соответствие GDPR</li>
          </ul>
          <div class="row" style="margin-top: 18px">
            <a class="btn btn-primary" routerLink="/properties">Найти жильё</a>
            <a class="btn btn-outline" routerLink="/agency/register">Стать партнёром</a>
          </div>
        </div>
      </div>
    </div>`,
  styles: [`
    .hero { position: relative; border-radius: var(--radius-lg); overflow: hidden; min-height: 300px; display: flex; align-items: center; color: #fff; }
    .hero-body { position: relative; z-index: 1; padding: 48px; max-width: 640px; }
    .hero h1 { color: #fff; margin-bottom: 12px; }
    .hero p { font-size: 17px; opacity: .92; }
    .pillar { display: flex; flex-direction: column; gap: 10px; }
    .ic { width: 52px; height: 52px; border-radius: 14px; background: var(--teal-600); color: #fff; display: grid; place-items: center; }
    .list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
    .list li { display: flex; gap: 10px; align-items: flex-start; color: var(--text-2); }
    .list app-icon { color: var(--teal-600); margin-top: 2px; }
  `],
})
export class AboutComponent {
  protected readonly pillars = [
    { icon: 'building', title: 'Property Management', text: 'Управление объектами, комнатами и местами с актуальной доступностью.' },
    { icon: 'calendar', title: 'Booking Management', text: 'Просмотры, заявки, резервации и заселения — единый цикл бронирования.' },
    { icon: 'message', title: 'Communication', text: 'Чат студентов с операторами в реальном времени и уведомления.' },
  ];
}
