import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { PropertyFilters, PropertyType } from '../../core/models';
import { PropertyService } from '../../core/services/property.service';
import { todayIso } from '../../core/utils/dates';
import { IconComponent } from '../../shared/components/icon.component';

export const EMPTY_FILTERS: Required<Pick<PropertyFilters,
  'search' | 'neighborhood' | 'priceMin' | 'priceMax' | 'propertyType' | 'roomsMin' | 'bedsMin' | 'hasFreeRooms' | 'hasFreeBeds' | 'furnished' | 'utilitiesIncluded' | 'availableFrom' | 'availableTo'>> = {
  search: '', neighborhood: '', priceMin: null, priceMax: null, propertyType: '', roomsMin: null, bedsMin: null,
  hasFreeRooms: false, hasFreeBeds: false, furnished: false, utilitiesIncluded: false, availableFrom: '', availableTo: '',
};

/** Parses URL query params into typed filters. */
export function filtersFromQuery(q: Record<string, string | undefined>): PropertyFilters {
  const num = (v?: string) => (v ? Number(v) : null);
  const bool = (v?: string) => v === 'true';
  return {
    search: q['search'] ?? '', neighborhood: q['neighborhood'] ?? '', priceMin: num(q['priceMin']), priceMax: num(q['priceMax']),
    propertyType: (q['propertyType'] as PropertyType) ?? '', roomsMin: num(q['roomsMin']), bedsMin: num(q['bedsMin']),
    hasFreeRooms: bool(q['hasFreeRooms']), hasFreeBeds: bool(q['hasFreeBeds']), furnished: bool(q['furnished']),
    utilitiesIncluded: bool(q['utilitiesIncluded']), availableFrom: q['availableFrom'] ?? '', availableTo: q['availableTo'] ?? '',
  };
}

/** Filters → query params (drops defaults to keep URLs short). */
export function filtersToQuery(f: PropertyFilters): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(f)) out[k] = v === '' || v === false || v === undefined ? null : (v as string | number | boolean | null);
  return out;
}

@Component({
  selector: 'app-property-filters',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" class="filters" (ngSubmit)="$event.preventDefault()">
      <div class="f-head">
        <h3><app-icon name="filter" [size]="18" /> Фильтры</h3>
        <button type="button" class="link" (click)="reset()">Сбросить</button>
      </div>

      <label class="field">
        <span class="label">Поиск</span>
        <input class="input" formControlName="search" placeholder="Улица, район, название" />
      </label>

      <div class="field">
        <span class="label">Город</span>
        <select class="select" disabled><option>Messina</option></select>
      </div>

      <label class="field">
        <span class="label">Район</span>
        <select class="select" formControlName="neighborhood">
          <option value="">Все районы</option>
          @for (n of neighborhoods(); track n.id) { <option [value]="n.name">{{ n.name }}</option> }
        </select>
      </label>

      <div class="field">
        <span class="label">Стоимость, € / мес</span>
        <div class="pair">
          <input class="input" type="number" min="0" step="50" formControlName="priceMin" placeholder="от" />
          <input class="input" type="number" min="0" step="50" formControlName="priceMax" placeholder="до" />
        </div>
      </div>

      <div class="field">
        <span class="label">Тип жилья</span>
        <div class="chips">
          @for (t of types; track t.value) {
            <button type="button" class="chip" [class.active]="form.value.propertyType === t.value" (click)="form.controls.propertyType.setValue(t.value)">{{ t.label }}</button>
          }
        </div>
      </div>

      <div class="pair">
        <label class="field">
          <span class="label">Комнат от</span>
          <select class="select" formControlName="roomsMin">
            <option [ngValue]="null">Любое</option>
            @for (n of [1, 2, 3, 4, 5]; track n) { <option [ngValue]="n">{{ n }}+</option> }
          </select>
        </label>
        <label class="field">
          <span class="label">Мест от</span>
          <select class="select" formControlName="bedsMin">
            <option [ngValue]="null">Любое</option>
            @for (n of [1, 2, 4, 6]; track n) { <option [ngValue]="n">{{ n }}+</option> }
          </select>
        </label>
      </div>

      <div class="field">
        <span class="label">Доступность на период</span>
        <div class="pair">
          <input class="input" type="date" formControlName="availableFrom" [min]="today" aria-label="С" />
          <input class="input" type="date" formControlName="availableTo" [min]="form.value.availableFrom || today" aria-label="По" />
        </div>
      </div>

      <div class="checks">
        <label class="check"><input type="checkbox" formControlName="hasFreeRooms" /> Есть свободные комнаты</label>
        <label class="check"><input type="checkbox" formControlName="hasFreeBeds" /> Есть свободные места</label>
        <label class="check"><input type="checkbox" formControlName="furnished" /> С мебелью</label>
        <label class="check"><input type="checkbox" formControlName="utilitiesIncluded" /> Коммунальные включены</label>
      </div>
    </form>`,
  styles: [`
    .filters { display: flex; flex-direction: column; gap: 16px; }
    .f-head { display: flex; justify-content: space-between; align-items: center; }
    .f-head h3 { display: flex; align-items: center; gap: 8px; font-size: 17px; }
    .link { border: 0; background: none; color: var(--teal-600); font-weight: 600; cursor: pointer; font-size: 13px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { height: 32px; padding: 0 12px; }
    .checks { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; }
    .input[type=date] { padding: 0 8px; font-size: 13px; }
  `],
})
export class PropertyFiltersComponent implements OnInit {
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private properties = inject(PropertyService);

  readonly initial = input<PropertyFilters>({});
  readonly changed = output<PropertyFilters>();

  protected readonly today = todayIso();
  protected readonly neighborhoods = toSignal(this.properties.neighborhoods(), { initialValue: [] });
  protected readonly types: { value: PropertyType | ''; label: string }[] = [
    { value: '', label: 'Все' }, { value: 'apartment', label: 'Квартира' }, { value: 'room', label: 'Комната' }, { value: 'shared_room', label: 'Место' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    search: [''],
    neighborhood: [''],
    priceMin: this.fb.control<number | null>(null),
    priceMax: this.fb.control<number | null>(null),
    propertyType: this.fb.nonNullable.control<PropertyType | ''>(''),
    roomsMin: this.fb.control<number | null>(null),
    bedsMin: this.fb.control<number | null>(null),
    availableFrom: [''],
    availableTo: [''],
    hasFreeRooms: [false],
    hasFreeBeds: [false],
    furnished: [false],
    utilitiesIncluded: [false],
  });

  ngOnInit(): void {
    this.form.patchValue({ ...EMPTY_FILTERS, ...this.initial() }, { emitEvent: false });
    this.form.valueChanges.pipe(
      debounceTime(350),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(v => {
      // keep "to" after "from"
      if (v.availableFrom && v.availableTo && v.availableTo < v.availableFrom) {
        this.form.controls.availableTo.setValue(v.availableFrom);
        return;
      }
      this.changed.emit(this.form.getRawValue());
    });
  }

  reset(): void {
    this.form.reset(EMPTY_FILTERS);
  }
}
