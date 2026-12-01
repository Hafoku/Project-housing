import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/components/icon.component';
import { FAQ_ITEMS, FaqItem } from './faq.data';

@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [FormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container page narrow">
      <div class="page-head">
        <div><h1>Частые вопросы</h1><p>Не нашли ответ? <a routerLink="/contact">Напишите нам</a></p></div>
      </div>
      <div class="toolbar">
        <label class="search"><app-icon name="search" /><input [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Поиск по вопросам" /></label>
        <div class="row-wrap">
          @for (g of groups; track g) {
            <button class="chip" [class.active]="group() === g" (click)="group.set(group() === g ? null : g)">{{ g }}</button>
          }
        </div>
      </div>
      <div class="stack" style="gap: 10px">
        @for (f of items(); track f.q) {
          <div class="card item" [class.open]="open() === f.q">
            <button (click)="open.set(open() === f.q ? null : f.q)" [attr.aria-expanded]="open() === f.q">
              <span><span class="g">{{ f.group }}</span>{{ f.q }}</span><app-icon name="chevron-down" />
            </button>
            @if (open() === f.q) { <p>{{ f.a }}</p> }
          </div>
        } @empty {
          <p class="muted">Ничего не найдено.</p>
        }
      </div>
    </div>`,
  styles: [`
    .narrow { max-width: 900px; }
    .toolbar { display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
    .search { display: flex; align-items: center; gap: 10px; background: #fff; border: 1px solid var(--border-strong); border-radius: 12px; padding: 0 14px; height: 48px; color: var(--muted); }
    .search input { border: 0; outline: 0; flex: 1; font: inherit; }
    .item button { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 18px 20px; border: 0; background: none; font: inherit; font-weight: 600; color: var(--navy); cursor: pointer; text-align: left; }
    .item app-icon { transition: transform .2s; color: var(--muted); }
    .item.open app-icon { transform: rotate(180deg); }
    .item p { padding: 0 20px 18px; color: var(--text-2); }
    .g { font-size: 11px; font-weight: 700; color: var(--teal-700); background: var(--teal-50); padding: 2px 8px; border-radius: 6px; margin-right: 10px; }
  `],
})
export class FaqComponent {
  protected readonly groups: FaqItem['group'][] = ['Аренда', 'Бронирование', 'Документы', 'Аккаунт'];
  protected readonly q = signal('');
  protected readonly group = signal<FaqItem['group'] | null>(null);
  protected readonly open = signal<string | null>(FAQ_ITEMS[0].q);
  protected readonly items = computed(() => {
    const q = this.q().toLowerCase().trim();
    return FAQ_ITEMS.filter(f => (!this.group() || f.group === this.group()) && (!q || (f.q + f.a).toLowerCase().includes(q)));
  });
}
