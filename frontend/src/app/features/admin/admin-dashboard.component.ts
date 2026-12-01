import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { AdminStats, Agency, AuditLog, Integration, IntegrationKind, Property, Role, SyncLog, User } from '../../core/models';
import { AdminService, AgencyService } from '../../core/services/account.services';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { PROPERTY_TYPE_LABEL, ROLE_LABEL } from '../../core/utils/labels';
import { EMAIL_PATTERN } from '../../core/utils/validators';
import { IconComponent } from '../../shared/components/icon.component';
import { EmptyStateComponent } from '../../shared/components/ui.components';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { AgoPipe, EurPipe } from '../../shared/pipes/format.pipes';

type Tab = 'moderation' | 'users' | 'agencies' | 'integrations' | 'audit';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, IconComponent, EmptyStateComponent, ImgFallbackDirective, EurPipe, AgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-dashboard.component.html',
  styles: [`
    .bar { height: 8px; border-radius: 4px; background: var(--teal-50); overflow: hidden; margin-top: 10px; }
    .bar i { display: block; height: 100%; background: var(--teal); border-radius: 4px; }
    .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
    .toolbar .input { max-width: 320px; }
    .toolbar .select { width: 200px; }
    .inline-select { height: 34px; font-size: 13px; width: 160px; }
    .mod-card { display: grid; grid-template-columns: 180px 1fr auto; gap: 18px; padding: 14px; align-items: center; }
    .mod-card img { width: 180px; height: 120px; object-fit: cover; border-radius: 12px; }
    .mod-card .info { display: flex; flex-direction: column; gap: 4px; }
    .mod-card .acts { display: flex; flex-direction: column; gap: 8px; }
    .create { display: grid; grid-template-columns: 1fr 1fr 1fr 160px auto; gap: 10px; align-items: end; padding: 16px; margin-bottom: 14px; }
    .create .field > span { font-size: 12px; font-weight: 600; color: var(--text-2); }
    .int-grid { display: grid; grid-template-columns: 1fr 380px; gap: 20px; align-items: start; }
    .log { padding: 10px 0; border-bottom: 1px solid var(--border); font-size: 13px; display: flex; flex-direction: column; gap: 2px; }
    .log:last-child { border-bottom: 0; }
    code { background: var(--surface-2); padding: 2px 6px; border-radius: 6px; font-size: 12px; }
    @media (max-width: 1000px) { .int-grid, .create { grid-template-columns: 1fr; } .mod-card { grid-template-columns: 1fr; } }
  `],
})
export class AdminDashboardComponent {
  private auth = inject(AuthService);
  private admin = inject(AdminService);
  private agenciesApi = inject(AgencyService);
  private properties = inject(PropertyService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected readonly mock = environment.useMockApi;
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly typeLabel = PROPERTY_TYPE_LABEL;
  protected readonly roles = Object.keys(ROLE_LABEL) as Role[];
  protected readonly tab = signal<Tab>('moderation');

  protected readonly stats = signal<AdminStats | null>(null);
  protected readonly pending = signal<Property[]>([]);
  protected readonly users = signal<User[]>([]);
  protected readonly agencies = signal<Agency[]>([]);
  protected readonly integrations = signal<Integration[]>([]);
  protected readonly logs = signal<AuditLog[]>([]);
  protected readonly syncLogs = signal<SyncLog[]>([]);
  protected readonly selectedIntegration = signal<string | null>(null);

  protected userSearch = '';
  protected userRole: Role | '' = '';

  protected readonly occupancyPct = computed(() => {
    const s = this.stats();
    return s && s.totalBeds ? Math.round(((s.totalBeds - s.freeBeds) / s.totalBeds) * 100) : 0;
  });
  protected readonly approvedAgencies = computed(() => this.agencies().filter(a => a.status === 'approved'));

  protected readonly userForm = this.fb.nonNullable.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    role: this.fb.nonNullable.control<Role>('operator'),
  });

  protected readonly integrationForm = this.fb.nonNullable.group({
    agencyId: ['', Validators.required],
    kind: this.fb.nonNullable.control<IntegrationKind>('rest_api'),
    endpoint: ['', [Validators.required, Validators.pattern(/^(https?|sftp):\/\/\S+$/)]],
  });

  constructor() {
    this.loadAll();
  }

  loadAll(): void {
    this.admin.stats().subscribe(s => this.stats.set(s));
    this.properties.byStatus('pending_moderation').subscribe(r => this.pending.set(r.results));
    this.loadUsers();
    this.agenciesApi.list().subscribe(a => this.agencies.set(a));
    this.admin.integrations().subscribe(i => this.integrations.set(i));
    this.admin.auditLogs().subscribe(l => this.logs.set(l));
  }

  loadUsers(): void {
    this.admin.users({ search: this.userSearch, role: this.userRole }).subscribe(u => this.users.set(u));
  }

  /* moderation */
  moderate(p: Property, decision: 'approve' | 'reject'): void {
    const reason = decision === 'reject' ? prompt('Причина отклонения:', 'Недостаточно фотографий') ?? undefined : undefined;
    if (decision === 'reject' && reason === undefined) return;
    this.properties.moderate(p.id, decision, reason).subscribe({
      next: () => {
        this.pending.update(l => l.filter(x => x.id !== p.id));
        this.toast.success(decision === 'approve' ? 'Объявление опубликовано' : 'Объявление отклонено');
        this.admin.stats().subscribe(s => this.stats.set(s));
        this.admin.auditLogs().subscribe(l => this.logs.set(l));
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  /* users */
  changeRole(u: User, role: Role): void {
    if (!confirm(`Назначить ${u.email} роль «${ROLE_LABEL[role]}»?`)) { this.loadUsers(); return; }
    this.admin.updateUser(u.id, { role }).subscribe({
      next: upd => { this.users.update(l => l.map(x => (x.id === upd.id ? upd : x))); this.toast.success('Роль изменена'); },
      error: e => { this.toast.error(apiErrorMessage(e)); this.loadUsers(); },
    });
  }

  toggleActive(u: User): void {
    this.admin.updateUser(u.id, { isActive: !u.isActive }).subscribe({
      next: upd => { this.users.update(l => l.map(x => (x.id === upd.id ? upd : x))); this.toast.success(upd.isActive ? 'Пользователь разблокирован' : 'Пользователь заблокирован'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  createUser(): void {
    this.userForm.markAllAsTouched();
    if (this.userForm.invalid) return;
    this.admin.createUser(this.userForm.getRawValue()).subscribe({
      next: u => { this.users.update(l => [u, ...l]); this.userForm.reset({ role: 'operator' }); this.toast.success('Аккаунт создан'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  /* agencies */
  setAgencyStatus(a: Agency, status: Agency['status']): void {
    this.agenciesApi.update(a.id, { status }).subscribe({
      next: upd => { this.agencies.update(l => l.map(x => (x.id === upd.id ? { ...x, ...upd } : x))); this.toast.success('Статус агентства обновлён'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  setAgencyMode(a: Agency, mode: Agency['mode']): void {
    this.agenciesApi.update(a.id, { mode }).subscribe({
      next: upd => { this.agencies.update(l => l.map(x => (x.id === upd.id ? { ...x, ...upd } : x))); this.toast.success('Режим изменён'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  /* integrations */
  selectIntegration(id: string): void {
    this.selectedIntegration.set(id);
    this.admin.syncLogs(id).subscribe(l => this.syncLogs.set(l));
  }

  sync(it: Integration): void {
    this.admin.sync(it.id).subscribe({
      next: log => {
        this.admin.integrations().subscribe(i => this.integrations.set(i));
        this.selectIntegration(it.id);
        if (log.status === 'success') this.toast.success(`Синхронизация: обновлено ${log.updated}, создано ${log.created}`);
        else this.toast.error(log.message);
      },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  createIntegration(): void {
    this.integrationForm.markAllAsTouched();
    if (this.integrationForm.invalid) return;
    this.admin.createIntegration(this.integrationForm.getRawValue()).subscribe({
      next: it => { this.integrations.update(l => [...l, it]); this.integrationForm.reset({ kind: 'rest_api', agencyId: '', endpoint: '' }); this.toast.success('Интеграция добавлена'); },
      error: e => this.toast.error(apiErrorMessage(e)),
    });
  }

  resetDemo(): void {
    if (!confirm('Сбросить все демо-данные к исходному состоянию?')) return;
    this.admin.resetDemo().subscribe(() => {
      this.toast.success('Демо-данные сброшены. Войдите снова.');
      this.auth.clear();
      location.href = '/login';
    });
  }
}
