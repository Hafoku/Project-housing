import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminStats, Agency, AuditLog, ContactMessage, Integration, IntegrationKind, Role, SyncLog, User,
} from '../models';
import { toParams } from './property.service';

const api = environment.apiUrl;

@Injectable({ providedIn: 'root' })
export class UserService {
  private http = inject(HttpClient);
  updateMe(body: Partial<User>): Observable<User> { return this.http.patch<User>(`${api}/users/me/`, body); }
  /** GDPR — data portability */
  exportMe(): Observable<unknown> { return this.http.get(`${api}/users/me/export/`); }
  /** GDPR — erasure / anonymisation */
  deleteMe(): Observable<void> { return this.http.delete<void>(`${api}/users/me/`); }
}

@Injectable({ providedIn: 'root' })
export class AgencyService {
  private http = inject(HttpClient);
  list(): Observable<Agency[]> { return this.http.get<Agency[]>(`${api}/agencies/`); }
  get(id: string): Observable<Agency> { return this.http.get<Agency>(`${api}/agencies/${id}/`); }
  register(body: Partial<Agency>): Observable<Agency> { return this.http.post<Agency>(`${api}/agencies/`, body); }
  update(id: string, body: Partial<Agency>): Observable<Agency> { return this.http.patch<Agency>(`${api}/agencies/${id}/`, body); }
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  private http = inject(HttpClient);
  stats(): Observable<AdminStats> { return this.http.get<AdminStats>(`${api}/admin/stats/`); }
  users(filter: { search?: string; role?: Role | '' } = {}): Observable<User[]> {
    return this.http.get<User[]>(`${api}/admin/users/`, { params: toParams(filter) });
  }
  createUser(body: { email: string; firstName: string; lastName: string; role: Role }): Observable<User> {
    return this.http.post<User>(`${api}/admin/users/`, body);
  }
  updateUser(id: string, body: Partial<Pick<User, 'role' | 'isActive' | 'agencyId'>>): Observable<User> {
    return this.http.patch<User>(`${api}/admin/users/${id}/`, body);
  }
  auditLogs(): Observable<AuditLog[]> { return this.http.get<AuditLog[]>(`${api}/audit-logs/`); }
  integrations(): Observable<Integration[]> { return this.http.get<Integration[]>(`${api}/integrations/`); }
  createIntegration(body: { agencyId: string; kind: IntegrationKind; endpoint: string }): Observable<Integration> {
    return this.http.post<Integration>(`${api}/integrations/`, body);
  }
  sync(id: string): Observable<SyncLog> { return this.http.post<SyncLog>(`${api}/integrations/${id}/sync/`, {}); }
  syncLogs(id: string): Observable<SyncLog[]> { return this.http.get<SyncLog[]>(`${api}/integrations/${id}/logs/`); }
  resetDemo(): Observable<void> { return this.http.post<void>(`${api}/admin/reset-demo/`, {}); }
}

@Injectable({ providedIn: 'root' })
export class ContactService {
  private http = inject(HttpClient);
  send(body: ContactMessage): Observable<unknown> { return this.http.post(`${api}/contact/`, body); }
}

/** Favourites are a per-browser convenience (not part of the backend contract). */
@Injectable({ providedIn: 'root' })
export class FavoritesService {
  private key = 'domik.favorites';
  readonly ids = signal<Set<string>>(this.read());

  has(id: string): boolean { return this.ids().has(id); }

  toggle(id: string): void {
    const next = new Set(this.ids());
    if (next.has(id)) next.delete(id); else next.add(id);
    this.ids.set(next);
    try { localStorage.setItem(this.key, JSON.stringify([...next])); } catch { /* ignore */ }
  }

  private read(): Set<string> {
    try { return new Set(JSON.parse(localStorage.getItem(this.key) ?? '[]')); } catch { return new Set(); }
  }
}
