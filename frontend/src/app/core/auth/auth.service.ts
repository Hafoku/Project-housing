import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, of, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse, Role, User } from '../models';

const TOKEN_KEY = 'domik.access';

/**
 * Session handling. Login goes through Google OAuth 2.0 / OpenID Connect:
 * the Google ID token is exchanged for an API token at POST /auth/google/.
 * Roles are always assigned by the backend — a Google account never grants
 * agency/operator/admin rights by itself (spec §8).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private api = environment.apiUrl;

  private readonly _user = signal<User | null>(null);
  private readonly _token = signal<string | null>(readToken());
  private readonly _ready = signal(false);

  readonly user = this._user.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly isLoggedIn = computed(() => !!this._user());
  readonly role = computed<Role | null>(() => this._user()?.role ?? null);

  get token(): string | null {
    return this._token();
  }

  /** Called once on app start (APP_INITIALIZER). */
  restoreSession(): Observable<unknown> {
    if (!this._token()) {
      this._ready.set(true);
      return of(null);
    }
    return this.http.get<User>(`${this.api}/users/me/`).pipe(
      tap(u => this._user.set(u)),
      catchError(() => {
        this.clear();
        return of(null);
      }),
      finalize(() => this._ready.set(true)),
    );
  }

  /** `credential` is the Google ID token (or `demo:<role>` in mock mode). */
  loginWithGoogle(credential: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.api}/auth/google/`, { credential }).pipe(
      tap(res => {
        this.setToken(res.access);
        this._user.set(res.user);
      }),
    );
  }

  logout(): void {
    this.http.post(`${this.api}/auth/logout/`, {}).pipe(catchError(() => of(null))).subscribe();
    this.clear();
    this.router.navigateByUrl('/');
  }

  /** Drop the session locally (used by the 401 interceptor). */
  clear(): void {
    this.setToken(null);
    this._user.set(null);
  }

  updateLocalUser(u: User): void {
    this._user.set(u);
  }

  hasRole(...roles: Role[]): boolean {
    const r = this.role();
    return !!r && roles.includes(r);
  }

  /** Default landing page for a role after login. */
  homeFor(role: Role | null): string {
    switch (role) {
      case 'operator': return '/operator';
      case 'agency': return '/agency';
      case 'admin': return '/admin';
      default: return '/properties';
    }
  }

  private setToken(t: string | null): void {
    this._token.set(t);
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch { /* storage unavailable */ }
  }
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
