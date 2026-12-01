import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <article class="card card-pad doc">
        <h1>Политика конфиденциальности</h1>
        <p class="muted">Документ-шаблон. Финальный текст согласуется с юристом перед запуском (Регламент ЕС 2016/679 — GDPR).</p>

        <h3>1. Оператор данных</h3>
        <p>DOMIK CRM, Via Giuseppe Garibaldi 54, 98122 Messina, Italia. Контакт по вопросам данных: privacy&#64;domik.it.</p>

        <h3>2. Какие данные мы обрабатываем</h3>
        <ul>
          <li>Данные Google-аккаунта: имя, фамилия, email (при входе через Google OAuth).</li>
          <li>Данные профиля: телефон, университет, страна (по желанию).</li>
          <li>Заявки на просмотр и аренду, резервации, заселения, сообщения в чате.</li>
          <li>Технические журналы: действия в системе (audit log) для безопасности.</li>
        </ul>

        <h3>3. Цели и основания</h3>
        <p>Исполнение договора (бронирование жилья), законный интерес (безопасность, предотвращение мошенничества), согласие (обращения через форму обратной связи).</p>

        <h3>4. Кому передаются данные</h3>
        <p>Операторам платформы и агентству-владельцу объекта — только в объёме, необходимом для обработки заявки. Страна жильцов показывается другим пользователям исключительно в агрегированном виде.</p>

        <h3>5. Ваши права</h3>
        <p>Доступ, исправление, удаление, ограничение обработки, переносимость данных, возражение. Скачать копию данных или удалить аккаунт можно в <a routerLink="/profile">профиле</a>.</p>

        <h3>6. Сроки хранения</h3>
        <p>Данные аккаунта — пока аккаунт активен. История бронирований после удаления аккаунта хранится в обезличенном виде.</p>

        <h3 id="cookies">7. Cookies и локальное хранилище</h3>
        <p>Используются технически необходимые cookies (сессия, CSRF-защита) и локальное хранилище браузера для избранного. Аналитические cookies не используются без согласия.</p>
      </article>
    </div>`,
  styles: [`
    .narrow { max-width: 860px; }
    .doc { padding: 40px; }
    .doc h1 { margin-bottom: 8px; }
    .doc h3 { margin: 26px 0 8px; }
    .doc p, .doc li { color: var(--text-2); }
    .doc ul { padding-left: 20px; display: flex; flex-direction: column; gap: 6px; }
  `],
})
export class PrivacyComponent {}
