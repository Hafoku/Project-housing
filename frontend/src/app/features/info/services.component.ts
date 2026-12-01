import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CoastArtComponent } from '../../shared/components/coast-art.component';
import { FlagComponent } from '../../shared/components/flag.component';
import { IconComponent } from '../../shared/components/icon.component';

@Component({
  selector: 'app-services',
  standalone: true,
  imports: [RouterLink, IconComponent, CoastArtComponent, FlagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page">
      <div class="page-head">
        <div>
          <h1>Наши услуги</h1>
          <p>Помогаем не только найти жильё, но и спокойно переехать в Италию</p>
        </div>
      </div>

      <div class="layout">
        <div class="stack" style="gap: 14px">
          @for (s of services; track s.title) {
            <article class="card svc">
              <span class="ic"><app-icon [name]="s.icon" [size]="28" /></span>
              <div class="body">
                <h3>{{ s.title }} @if (s.badge) { <span class="badge badge-new plain">{{ s.badge }}</span> }</h3>
                <p class="text-2">{{ s.text }}</p>
                @if (s.items) {
                  <ul>
                    @for (i of s.items; track i[0]) {
                      <li><app-icon name="check" [size]="18" [stroke]="2.4" /> <b>{{ i[0] }}</b> <span class="muted">({{ i[1] }})</span></li>
                    }
                  </ul>
                }
              </div>
              <a class="btn btn-soft" routerLink="/contact" [queryParams]="{ subject: s.title }">Заказать <app-icon name="chevron-right" [size]="16" /></a>
            </article>
          }
        </div>

        <aside class="stack" style="gap: 16px">
          <div class="banner">
            <app-coast-art />
            <div class="b-body">
              <div class="b-top"><h2>Переезд в Италию<br />без стресса</h2><app-flag code="IT" [w]="36" /></div>
              <p>Встретим в аэропорту Катании, поможем с SIM-картой, банковским счётом и регистрацией.</p>
              <a class="btn btn-primary" routerLink="/contact">Получить консультацию</a>
            </div>
          </div>
          <div class="card card-pad">
            <h3 style="margin-bottom: 12px">Как проходит сопровождение</h3>
            <ol class="steps">
              <li><b>Консультация</b><span>Обсуждаем сроки, бюджет и документы</span></li>
              <li><b>Подбор жилья</b><span>Онлайн-просмотр и бронирование на платформе</span></li>
              <li><b>Документы</b><span>Codice Fiscale и запись в Questura</span></li>
              <li><b>Заселение</b><span>Встреча, ключи, помощь на месте</span></li>
            </ol>
          </div>
        </aside>
      </div>
    </div>`,
  styles: [`
    .layout { display: grid; grid-template-columns: 1fr 420px; gap: 24px; align-items: start; }
    .svc { display: grid; grid-template-columns: 64px 1fr auto; gap: 18px; padding: 22px; align-items: start; }
    .ic { width: 64px; height: 64px; border-radius: 50%; background: var(--teal-50); color: var(--teal-600); display: grid; place-items: center; }
    .body h3 { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
    ul { list-style: none; padding: 0; margin: 12px 0 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
    li { display: flex; align-items: center; gap: 8px; }
    li app-icon { color: var(--teal-600); }
    .banner { position: relative; border-radius: var(--radius-lg); overflow: hidden; min-height: 340px; color: #fff; display: flex; align-items: flex-end; box-shadow: var(--shadow); }
    .b-body { position: relative; z-index: 1; padding: 26px; display: flex; flex-direction: column; gap: 12px; }
    .b-top { display: flex; justify-content: space-between; align-items: flex-start; }
    .b-body h2 { color: #fff; }
    .steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 12px; }
    .steps li { display: flex; flex-direction: column; align-items: flex-start; gap: 0; }
    .steps span { font-size: 13px; color: var(--muted); }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .svc { grid-template-columns: 1fr; } }
  `],
})
export class ServicesComponent {
  protected readonly services: { icon: string; title: string; text: string; badge?: string; items?: [string, string][] }[] = [
    { icon: 'truck', title: 'Помощь при переезде', text: 'Организация переезда, трансфер из аэропорта, перевозка вещей и заселение.', badge: 'Новое' },
    {
      icon: 'file-text', title: 'Оформление документов', text: 'Быстрое и надёжное оформление документов в Италии:',
      items: [['Codice Fiscale', 'налоговый код'], ['Permesso di Soggiorno', 'ВНЖ'], ['Residenza', 'регистрация по месту жительства'], ['Tessera Sanitaria', 'медицинская карта']],
    },
    { icon: 'shield-check', title: 'Сопровождение и поддержка', text: 'Консультации, запись в учреждения, перевод и помощь на месте.' },
    { icon: 'zap', title: 'Быстрое оформление', text: 'Поможем подготовить документы и записаться в ближайшие сроки.' },
  ];
}
