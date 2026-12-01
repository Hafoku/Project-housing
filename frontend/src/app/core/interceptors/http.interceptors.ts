import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { ToastService } from '../services/toast.service';

/** Adds the API token and sends cookies (session/CSRF) to our own API only. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) return next(req);
  const token = inject(AuthService).token;
  return next(req.clone({
    withCredentials: true,
    setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  }));
};

/** Central API error handling (spec §11 — "Обработка ошибок API"). */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.endsWith('/users/me/')) {
        auth.clear();
        toast.error('Сессия истекла. Войдите снова.');
        router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      } else if (err.status === 0) {
        toast.error('Нет соединения с сервером.');
      } else if (err.status >= 500) {
        toast.error('Ошибка сервера. Попробуйте позже.');
      } else if (err.status === 429) {
        toast.error('Слишком много запросов. Подождите немного.');
      }
      // 400 / 403 / 404 / 409 are handled by the calling component via apiErrorMessage()
      return throwError(() => err);
    }),
  );
};

/** Turns a DRF error payload into a readable message. */
export function apiErrorMessage(err: unknown, fallback = 'Не удалось выполнить действие.'): string {
  if (!(err instanceof HttpErrorResponse)) return fallback;
  const e = err.error;
  if (!e) return fallback;
  if (typeof e === 'string') return e;
  if (typeof e.detail === 'string') return e.detail;
  if (Array.isArray(e.non_field_errors)) return e.non_field_errors.join(' ');
  const first = Object.values(e).find(v => Array.isArray(v)) as string[] | undefined;
  return first?.join(' ') ?? fallback;
}

/** Field-level DRF errors: { field: ['msg'] } → { field: 'msg' }. */
export function apiFieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof HttpErrorResponse) || !err.error || typeof err.error !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(err.error)) if (Array.isArray(v)) out[k] = v.join(' ');
  return out;
}
