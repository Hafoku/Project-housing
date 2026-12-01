import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { Role } from '../models';

/** Waits until the session is restored, then evaluates `check`. */
function whenReady(check: (auth: AuthService, router: Router, url: string) => boolean | ReturnType<Router['createUrlTree']>): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return toObservable(auth.ready).pipe(
      filter(Boolean),
      take(1),
      map(() => check(auth, router, state.url)),
    );
  };
}

/** Requires an authenticated user. NB: UI guards are UX only — the backend enforces permissions (spec §9). */
export const authGuard: CanActivateFn = whenReady((auth, router, url) =>
  auth.isLoggedIn() ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: url } }));

export function roleGuard(...roles: Role[]): CanActivateFn {
  return whenReady((auth, router, url) => {
    if (!auth.isLoggedIn()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: url } });
    return auth.hasRole(...roles) ? true : router.createUrlTree(['/forbidden']);
  });
}

/** Keeps logged-in users away from /login. */
export const guestGuard: CanActivateFn = whenReady((auth, router) =>
  auth.isLoggedIn() ? router.createUrlTree([auth.homeFor(auth.role())]) : true);
