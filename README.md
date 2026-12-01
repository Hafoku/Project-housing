# DOMIK — студенческое жильё в Мессине

`frontend/` — Angular (см. его README), бэкенд — Django + DRF + Channels в корне.

## Быстрый старт

```bash
make install   # uv sync + migrate + npm install
make seed      # демо-данные: агентства, объекты, жильцы, слоты, заявки, чат
make back      # терминал 1: Django на http://localhost:8080 (HTTP + WebSocket)
make front     # терминал 2: Angular на http://localhost:4200 (прокси /api и /ws → :8080)
```

Открывать **http://localhost:4200**. На странице входа — демо-кнопки «Студент / Оператор / Агентство / Админ»
(флаг `demoLogin` во `frontend/src/environments`, бэкенд принимает их только при `DEMO_MODE`).

- `npm start` во `frontend/` — фронт без бэкенда, на in-browser mock API.
- Swagger: http://localhost:8080/api/v1/docs/ · Django-админка: http://localhost:8080/admin/
  (`uv run manage.py createsuperuser` → роль `admin`)
- `make test` — тесты бэкенда, `make lint` — ruff, `make reset` — пересоздать демо-данные.

## Вход

Только через Google: фронт отправляет ID-токен на `POST /api/v1/auth/google/`, бэкенд проверяет его
(`GOOGLE_CLIENT_ID`) и отдаёт `{access, user}`. Новые аккаунты — всегда `student`; роли
agency/operator/admin назначает админ (или одобрение заявки агентства).

В dev (`DEMO_MODE`, включён в `core.settings.development`) принимается `credential: "demo:<role>"`
(student / operator / agency / admin) — входит первым пользователем этой роли из `seed_demo`.

## Контракт API

Повторяет `frontend/src/app/core/mock/mock-backend.interceptor.ts`: префикс `/api/v1/`, JSON в camelCase,
query-параметры в snake_case, UUID-идентификаторы, ошибки `{detail}` или `{field: [msg]}`, 409 — конфликт.
WebSocket: `/ws/events/?token=<access>`, события `{type: "message", message}` и `{type: "notification"}`.

Занятость не хранится, а вычисляется (`apps/properties/availability.py`) из подтверждённых резерваций,
заселений и ручных блокировок мест с учётом дерева объект → комната → место. Одобрение заявки и создание
резервации идут под `select_for_update` объекта с повторной проверкой пересечений.

| app | что внутри |
|---|---|
| `users` | пользователь с ролью, Google-вход, профиль, GDPR-экспорт/удаление, управление пользователями |
| `agencies` | агентства (заявка → модерация), интеграции и синхронизация фидов (JSON/CSV по http) |
| `properties` | объекты, комнаты, места, районы, каталог/карта/фильтры, модерация, движок занятости |
| `bookings` | слоты и записи на просмотр, заявки на аренду, резервации, заселения |
| `chat` / `notifications` | диалоги с операторами, уведомления, WebSocket-консьюмер |
| `common` | аудит, форма контактов, статистика админки, `seed_demo` |

## Фоновые задачи

Celery beat (`celery -A core worker -B`): статусы заселений по датам и синхронизация интеграций.
Без Celery: `manage.py refresh_occupancies` по cron.

## Прод

`DJANGO_SETTINGS_MODULE=core.settings.production`, переменные — в `.env.example`. Запуск через ASGI
(нужен для WebSocket): `daphne -b 0.0.0.0 -p 8000 core.asgi:application`, статика — `collectstatic` + whitenoise.
