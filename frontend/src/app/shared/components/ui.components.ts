import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvailabilityLevel, CountryCount, Room } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';
import { AVAILABILITY, STATUS } from '../../core/utils/labels';
import { FlagComponent } from './flag.component';
import { IconComponent } from './icon.component';

/* ---------------- Logo ---------------- */
@Component({
  selector: 'app-logo',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/" class="logo" [class.compact]="compact()" aria-label="DOMIK — на главную">
      <svg [attr.width]="compact() ? 34 : 46" [attr.height]="compact() ? 34 : 46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <path d="M8 40V21L24 8l16 13v19H30V29H18v11z" stroke="var(--teal)" stroke-width="4.5" stroke-linejoin="round" />
      </svg>
      <span class="text">
        <span class="name">DOMIK <span class="crm">CRM</span></span>
        @if (!compact()) { <span class="subtitle">Аренда недвижимости в Италии</span> }
      </span>
    </a>`,
  styles: [`
    .logo { display: inline-flex; align-items: center; gap: 12px; color: var(--navy); }
    .text { display: flex; flex-direction: column; line-height: 1.05; }
    .name { font-weight: 800; font-size: 26px; letter-spacing: -.02em; color: var(--navy); }
    .crm { color: var(--navy); }
    .subtitle { white-space: nowrap; font-size: 13px; color: var(--text-2); font-weight: 500; margin-top: 4px; }
    .compact .name { font-size: 19px; }
  `],
})
export class LogoComponent {
  readonly compact = input(false);
}

/* ---------------- Status badge ---------------- */
@Component({
  selector: 'app-status-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="'badge badge-' + meta().tone">{{ meta().label }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<string>();
  protected readonly meta = computed(() => STATUS[this.status() as keyof typeof STATUS] ?? { label: this.status(), tone: 'grey' });
}

/* ---------------- Availability badge (§4 colour system) ---------------- */
@Component({
  selector: 'app-availability-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span [class]="'badge badge-' + meta().tone" [class.solid]="solid()">{{ meta().label }}</span>`,
  styles: [`.solid { background: rgba(255,255,255,.95); box-shadow: var(--shadow-sm); }`],
})
export class AvailabilityBadgeComponent {
  readonly level = input.required<AvailabilityLevel>();
  readonly solid = input(false);
  protected readonly meta = computed(() => AVAILABILITY[this.level()]);
}

/* ---------------- Occupancy strip: K1…Kn ---------------- */
@Component({
  selector: 'app-occupancy-strip',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <span class="label">Заполненность:</span>
      <span class="value">{{ occupied() }} из {{ total() }} {{ unit() }}</span>
    </div>
    <div class="strip" [class.big]="big()">
      @for (r of rooms(); track r.id) {
        <div class="room" [class]="'room ' + state(r)" [title]="tooltip(r)">
          <app-icon name="person" [size]="big() ? 24 : 20" />
          <span class="name">{{ r.name }}</span>
          <span class="st">{{ stateLabel(r) }}</span>
        </div>
      }
    </div>`,
  styles: [`
    .head { display: flex; gap: 8px; font-size: 13px; margin-bottom: 8px; }
    .label { font-weight: 600; color: var(--navy); }
    .value { color: var(--text-2); font-weight: 600; }
    .strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 6px; }
    .room { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 6px 2px; border-radius: 10px; }
    .big .room { background: var(--surface-2); padding: 10px 4px; }
    .name { font-weight: 700; font-size: 12px; color: var(--navy); }
    .st { font-size: 11px; color: var(--muted); white-space: nowrap; }
    .free app-icon, .free .st { color: var(--blue); }
    .partial app-icon, .partial .st { color: var(--orange); }
    .busy app-icon { color: #b3bcc4; }
  `],
})
export class OccupancyStripComponent {
  readonly rooms = input.required<Room[]>();
  readonly byBeds = input(false);
  readonly big = input(false);

  protected readonly total = computed(() => (this.byBeds() ? this.rooms().reduce((s, r) => s + r.beds.length, 0) : this.rooms().length));
  protected readonly occupied = computed(() => this.byBeds()
    ? this.rooms().reduce((s, r) => s + (r.beds.length - r.availableBeds), 0)
    : this.rooms().filter(r => r.availableBeds < r.beds.length).length);
  protected readonly unit = computed(() => (this.byBeds() ? 'мест занято' : 'занято'));

  state(r: Room): string {
    if (r.availableBeds === 0) return 'busy';
    return r.availableBeds < r.beds.length ? 'partial' : 'free';
  }
  stateLabel(r: Room): string {
    if (r.availableBeds === 0) return 'Занята';
    if (r.availableBeds < r.beds.length) return `${r.availableBeds}/${r.beds.length} своб.`;
    return 'Свободна';
  }
  tooltip(r: Room): string {
    return `Комната ${r.name}: ${r.availableBeds} из ${r.beds.length} мест свободно`;
  }
}

/* ---------------- Residents' flags ---------------- */
@Component({
  selector: 'app-residents',
  standalone: true,
  imports: [FlagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length) {
      <div class="flags">
        @for (c of visible(); track c.country) {
          <span class="flag"><app-flag [code]="c.country" [w]="28" /></span>
        }
        @if (rest() > 0) { <span class="more">+{{ rest() }}</span> }
      </div>
    }`,
  styles: [`
    .flags { display: flex; align-items: center; gap: 8px; }
    .flag { padding: 4px 6px; border-radius: 8px; background: var(--teal-50); line-height: 0; }
    .more { font-size: 12px; font-weight: 700; color: var(--navy); background: var(--surface-2); border: 1px solid var(--border); padding: 3px 8px; border-radius: 8px; }
  `],
})
export class ResidentsComponent {
  readonly items = input.required<CountryCount[]>();
  readonly max = input(3);
  protected readonly visible = computed(() => this.items().slice(0, this.max()));
  protected readonly rest = computed(() => Math.max(0, this.items().length - this.max()));
}

/* ---------------- Empty state ---------------- */
@Component({
  selector: 'app-empty',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-box">
      <div class="ic"><app-icon [name]="icon()" [size]="28" /></div>
      <h3>{{ title() }}</h3>
      @if (text()) { <p>{{ text() }}</p> }
      <ng-content />
    </div>`,
  styles: [`
    .empty-box { text-align: center; padding: 48px 24px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .ic { width: 64px; height: 64px; border-radius: 50%; background: var(--teal-50); color: var(--teal-600); display: grid; place-items: center; margin-bottom: 4px; }
    p { color: var(--muted); max-width: 420px; }
  `],
})
export class EmptyStateComponent {
  readonly icon = input('search');
  readonly title = input.required<string>();
  readonly text = input('');
}

/* ---------------- Toasts ---------------- */
@Component({
  selector: 'app-toasts',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toasts" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="'toast ' + t.kind">
          <app-icon [name]="t.kind === 'success' ? 'check' : t.kind === 'error' ? 'alert' : 'info'" [size]="18" />
          <span>{{ t.text }}</span>
          <button class="close" (click)="toast.dismiss(t.id)" aria-label="Закрыть"><app-icon name="x" [size]="16" /></button>
        </div>
      }
    </div>`,
  styles: [`
    .toasts { position: fixed; right: 24px; bottom: 24px; z-index: 3000; display: flex; flex-direction: column; gap: 10px; max-width: 380px; }
    .toast { display: flex; align-items: flex-start; gap: 10px; padding: 14px 14px 14px 16px; border-radius: 14px; background: var(--navy); color: #fff; box-shadow: var(--shadow-lg); font-size: 14px; animation: in .2s ease-out; }
    .toast.success app-icon:first-child { color: var(--teal); }
    .toast.error { background: #7a1f24; }
    .toast span { flex: 1; }
    .close { border: 0; background: transparent; color: rgba(255,255,255,.7); cursor: pointer; padding: 0; }
    @keyframes in { from { transform: translateY(10px); opacity: 0; } }
  `],
})
export class ToastsComponent {
  protected toast = inject(ToastService);
}
