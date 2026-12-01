import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { monthTitle, toIsoDate, todayIso } from '../../core/utils/dates';
import { IconComponent } from './icon.component';

interface Cell { iso: string; day: number; inMonth: boolean; enabled: boolean; marked: boolean }

/** Month calendar (design: "Запись на просмотр"). Enabled days come from `availableDates`. */
@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cal">
      <div class="nav">
        <button type="button" class="icon-btn" (click)="shift(-1)" [disabled]="!canPrev()" aria-label="Предыдущий месяц"><app-icon name="chevron-left" /></button>
        <span class="title">{{ title() }}</span>
        <button type="button" class="icon-btn" (click)="shift(1)" aria-label="Следующий месяц"><app-icon name="chevron-right" /></button>
      </div>
      <div class="grid head">
        @for (d of weekdays; track d) { <span>{{ d }}</span> }
      </div>
      <div class="grid">
        @for (c of cells(); track c.iso) {
          <button type="button" class="day" [class.out]="!c.inMonth" [class.sel]="c.iso === selected()" [class.marked]="c.marked"
                  [disabled]="!c.enabled" (click)="selected.set(c.iso)" [attr.aria-label]="c.iso" [attr.aria-pressed]="c.iso === selected()">
            {{ c.day }}
          </button>
        }
      </div>
    </div>`,
  styles: [`
    .nav { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .title { font-weight: 700; color: var(--navy); font-size: 16px; }
    .grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .head span { text-align: center; font-size: 12px; font-weight: 600; color: var(--muted); padding: 6px 0; }
    .day { height: 42px; border: 0; background: transparent; border-radius: 50%; font: inherit; font-size: 14px; font-weight: 600; color: var(--navy); cursor: pointer; position: relative; aspect-ratio: 1; margin: 0 auto; width: 42px; }
    .day:hover:not(:disabled) { background: var(--teal-50); }
    .day:disabled { color: #c3ccd3; cursor: default; font-weight: 500; }
    .day.out { visibility: hidden; }
    .day.marked::after { content: ''; position: absolute; bottom: 5px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--teal); }
    .day.sel { background: var(--teal-600); color: #fff; }
    .day.sel::after { background: #fff; }
    .icon-btn:disabled { opacity: .3; cursor: default; }
  `],
})
export class CalendarComponent {
  readonly selected = model<string | null>(null);
  /** If provided, only these dates are selectable. */
  readonly availableDates = input<Set<string> | null>(null);
  readonly minDate = input<string>(todayIso());

  protected readonly weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  private readonly view = signal(this.initialView());

  protected readonly title = computed(() => monthTitle(this.view().y, this.view().m));
  protected readonly canPrev = computed(() => {
    const min = this.minDate();
    const { y, m } = this.view();
    return `${y}-${String(m + 1).padStart(2, '0')}` > min.slice(0, 7);
  });

  protected readonly cells = computed<Cell[]>(() => {
    const { y, m } = this.view();
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7; // Monday-first
    const days = new Date(y, m + 1, 0).getDate();
    const avail = this.availableDates();
    const min = this.minDate();
    const out: Cell[] = [];
    for (let i = 0; i < offset; i++) out.push({ iso: `pad-${y}-${m}-${i}`, day: 0, inMonth: false, enabled: false, marked: false });
    for (let d = 1; d <= days; d++) {
      const iso = toIsoDate(new Date(y, m, d));
      const ok = iso >= min && (!avail || avail.has(iso));
      out.push({ iso, day: d, inMonth: true, enabled: ok, marked: !!avail && ok });
    }
    return out;
  });

  shift(delta: number): void {
    this.view.update(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  private initialView() {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  }
}
