import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from './icon.component';
import { LogoComponent } from './ui.components';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink, IconComponent, LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="ftr">
      <div class="container cols">
        <div class="brand">
          <app-logo />
          <p class="muted">Платформа поиска, бронирования и управления студенческим жильём. Сейчас работаем в Мессине, Сицилия.</p>
          <div class="soc">
            <a class="icon-btn" href="https://instagram.com" target="_blank" rel="noopener" aria-label="Instagram"><app-icon name="instagram" /></a>
            <a class="icon-btn" href="https://t.me" target="_blank" rel="noopener" aria-label="Telegram"><app-icon name="telegram" /></a>
            <a class="icon-btn" href="https://wa.me" target="_blank" rel="noopener" aria-label="WhatsApp"><app-icon name="whatsapp" /></a>
          </div>
        </div>
        <div>
          <h4>Студентам</h4>
          <a routerLink="/properties">Каталог жилья</a>
          <a routerLink="/map">Карта Мессины</a>
          <a routerLink="/services">Переезд и документы</a>
          <a routerLink="/faq">Частые вопросы</a>
        </div>
        <div>
          <h4>Партнёрам</h4>
          <a routerLink="/agency/register">Регистрация агентства</a>
          <a routerLink="/about">О платформе</a>
          <a routerLink="/contact">Связаться с нами</a>
        </div>
        <div>
          <h4>Контакты</h4>
          <span><app-icon name="mail" [size]="16" /> support&#64;domik.it</span>
          <span><app-icon name="phone" [size]="16" /> +39 090 123 4567</span>
          <span><app-icon name="clock" [size]="16" /> Пн–Пт 9:00–19:00, Сб 10:00–14:00</span>
          <span><app-icon name="map-pin" [size]="16" /> Via Garibaldi 54, Messina</span>
        </div>
      </div>
      <div class="container bottom">
        <span>© {{ year }} DOMIK CRM · Messina, Italia</span>
        <span class="links">
          <a routerLink="/privacy">Политика конфиденциальности</a>
          <a routerLink="/privacy" fragment="cookies">Cookies</a>
        </span>
      </div>
    </footer>`,
  styles: [`
    .ftr { background: #fff; border-top: 1px solid var(--border); margin-top: 40px; }
    .cols { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1.3fr; gap: 40px; padding-top: 44px; padding-bottom: 32px; }
    .brand p { margin: 16px 0; max-width: 340px; font-size: 14px; }
    .soc { display: flex; gap: 6px; }
    .soc .icon-btn { background: var(--teal-50); color: var(--teal-700); }
    h4 { margin-bottom: 14px; }
    .cols > div:not(.brand) { display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
    .cols a { color: var(--text-2); }
    .cols a:hover { color: var(--teal-600); }
    .cols span { display: inline-flex; align-items: center; gap: 8px; color: var(--text-2); }
    .bottom { display: flex; justify-content: space-between; padding-top: 18px; padding-bottom: 22px; border-top: 1px solid var(--border); font-size: 13px; color: var(--muted); }
    .links { display: flex; gap: 20px; }
    .links a { color: var(--muted); }
    @media (max-width: 900px) { .cols { grid-template-columns: 1fr 1fr; } }
  `],
})
export class FooterComponent {
  protected year = new Date().getFullYear();
}
