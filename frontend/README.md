# DOMIK — Student Housing Platform · Frontend (Angular)

Frontend по ТЗ `../Source/student_housing_platform_specification.md`, дизайн (цвета, шрифт Inter, стиль карточек) — по `../Source/design.jpg`, адаптирован под десктоп.

## Запуск

```bash
npm install
npm start                 # http://localhost:4200 — работает БЕЗ бэкенда (mock API)
npm run start:backend     # с реальным Django на http://localhost:8000 (proxy.conf.json)
npm run build             # production-сборка (useMockApi: false)
```

В mock-режиме на странице входа есть демо-вход за 4 роли: студент, оператор, агентство, администратор.
Данные хранятся в `localStorage`; сбросить их можно в админке («Сбросить демо-данные»).

## Окружения (`src/environments`)

| файл | когда | `useMockApi` |
|---|---|---|
| `environment.ts` | `ng serve` | `true` |
| `environment.backend.ts` | `npm run start:backend` | `false` |
| `environment.prod.ts` | `ng build` | `false` |

`googleClientId` — client id Google OAuth. Если он задан, рендерится официальная кнопка Google, и ID-токен отправляется на `POST /api/v1/auth/google/`.

## Структура (раздел 14 ТЗ)

```
src/app/
  core/       auth (сессия, Google Identity), guards (auth/role/guest), interceptors (JWT, ошибки),
              services (API-клиенты), models (контракты API), mock (in-browser backend), utils
  shared/     components (карта Leaflet, карточка объекта, календарь, иконки, флаги…), directives, pipes
  features/   home, properties, map, bookings, chat, profile, auth, agencies, operator, admin, info
```

Standalone-компоненты, signals, Reactive Forms, lazy loading для всех страниц, route guards, HTTP-интерцепторы.

## Контракт API для бэкенда

Базовый префикс — `/api/v1/`. Тела JSON в **camelCase** (на Django: `djangorestframework-camel-case`),
query-параметры — в snake_case (`price_min`, `has_free_beds`, `available_from` …). Пагинация — стандартная DRF
(`count/next/previous/results`, `page`, `page_size`). Ошибки — `{detail}` или `{field: [msg]}`.
Авторизация — `Authorization: Bearer <access>`, CSRF — cookie `csrftoken` / заголовок `X-CSRFToken`.
WebSocket — `/ws/events/?token=…`, события `{type:'message', message}` и `{type:'notification'}`.

Полный список эндпоинтов с правилами (права, валидация, проверка пересечений бронирований) реализован в
`src/app/core/mock/mock-backend.interceptor.ts` — его удобно использовать как исполняемую спецификацию.
Помимо эндпоинтов из ТЗ используются: `/neighborhoods/`, `/viewing-slots/`, `/notifications/`, `/operators/`,
`/properties/{id}/moderate/`, `/properties/{id}/beds/{bedId}/`, `/admin/stats/`, `/admin/users/`, `/audit-logs/`,
`/contact/`, `/users/me/export/`, `DELETE /users/me/`.
