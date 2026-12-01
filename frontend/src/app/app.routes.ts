import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards/auth.guards';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent), title: 'DOMIK — студенческое жильё в Мессине' },

  /* Catalogue & property */
  { path: 'properties', loadComponent: () => import('./features/properties/catalog.component').then(m => m.CatalogComponent), title: 'Каталог жилья — DOMIK' },
  { path: 'properties/:id', loadComponent: () => import('./features/properties/property-detail.component').then(m => m.PropertyDetailComponent), title: 'Объявление — DOMIK' },
  { path: 'map', loadComponent: () => import('./features/map/map-page.component').then(m => m.MapPageComponent), title: 'Карта Мессины — DOMIK' },
  { path: 'favorites', loadComponent: () => import('./features/properties/favorites.component').then(m => m.FavoritesComponent), title: 'Избранное — DOMIK' },

  /* Booking flows */
  { path: 'properties/:id/viewing', canActivate: [authGuard], loadComponent: () => import('./features/bookings/viewing-booking.component').then(m => m.ViewingBookingComponent), title: 'Запись на просмотр — DOMIK' },
  { path: 'properties/:id/rent', canActivate: [authGuard], loadComponent: () => import('./features/bookings/rental-request.component').then(m => m.RentalRequestComponent), title: 'Заявка на аренду — DOMIK' },
  { path: 'bookings', canActivate: [authGuard], loadComponent: () => import('./features/bookings/my-bookings.component').then(m => m.MyBookingsComponent), title: 'Мои заявки — DOMIK' },

  /* Communication */
  { path: 'chat', canActivate: [authGuard], loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent), title: 'Сообщения — DOMIK' },
  { path: 'chat/:chatId', canActivate: [authGuard], loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent), title: 'Сообщения — DOMIK' },

  /* Account */
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent), title: 'Вход — DOMIK' },
  { path: 'profile', canActivate: [authGuard], loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent), title: 'Профиль — DOMIK' },

  /* Panels — RBAC in the UI is UX only; the backend enforces permissions (spec §9) */
  { path: 'agency/register', canActivate: [authGuard], loadComponent: () => import('./features/agencies/agency-register.component').then(m => m.AgencyRegisterComponent), title: 'Регистрация агентства — DOMIK' },
  {
    path: 'agency',
    canActivate: [roleGuard('agency', 'admin')],
    children: [
      { path: '', loadComponent: () => import('./features/agencies/agency-dashboard.component').then(m => m.AgencyDashboardComponent), title: 'Кабинет агентства — DOMIK' },
      { path: 'properties/new', loadComponent: () => import('./features/agencies/property-form.component').then(m => m.PropertyFormComponent), title: 'Новое объявление — DOMIK' },
      { path: 'properties/:id/edit', loadComponent: () => import('./features/agencies/property-form.component').then(m => m.PropertyFormComponent), title: 'Редактирование — DOMIK' },
    ],
  },
  { path: 'operator', canActivate: [roleGuard('operator', 'admin')], loadComponent: () => import('./features/operator/operator-dashboard.component').then(m => m.OperatorDashboardComponent), title: 'Панель оператора — DOMIK' },
  { path: 'admin', canActivate: [roleGuard('admin')], loadComponent: () => import('./features/admin/admin-dashboard.component').then(m => m.AdminDashboardComponent), title: 'Администрирование — DOMIK' },

  /* Info pages */
  { path: 'services', loadComponent: () => import('./features/info/services.component').then(m => m.ServicesComponent), title: 'Переезд и документы — DOMIK' },
  { path: 'contact', loadComponent: () => import('./features/info/contact.component').then(m => m.ContactComponent), title: 'Контакты — DOMIK' },
  { path: 'faq', loadComponent: () => import('./features/info/faq.component').then(m => m.FaqComponent), title: 'FAQ — DOMIK' },
  { path: 'about', loadComponent: () => import('./features/info/about.component').then(m => m.AboutComponent), title: 'О платформе — DOMIK' },
  { path: 'privacy', loadComponent: () => import('./features/info/privacy.component').then(m => m.PrivacyComponent), title: 'Конфиденциальность — DOMIK' },

  { path: 'forbidden', loadComponent: () => import('./features/info/status-pages.component').then(m => m.ForbiddenComponent), title: 'Нет доступа — DOMIK' },
  { path: '**', loadComponent: () => import('./features/info/status-pages.component').then(m => m.NotFoundComponent), title: 'Страница не найдена — DOMIK' },
];
