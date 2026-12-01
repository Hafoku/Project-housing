import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../core/interceptors/http.interceptors';
import { PropertyPayload, PropertyType } from '../../core/models';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { AMENITIES, STATUS } from '../../core/utils/labels';
import { IconComponent } from '../../shared/components/icon.component';
import { PropertyMapComponent } from '../../shared/components/property-map.component';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';

type BedGroup = FormGroup<{ id: FormControl<string | null>; name: FormControl<string> }>;

@Component({
  selector: 'app-property-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, PropertyMapComponent, ImgFallbackDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './property-form.component.html',
  styleUrl: './property-form.component.scss',
})
export class PropertyFormComponent {
  private fb = inject(FormBuilder);
  private properties = inject(PropertyService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /** route param — undefined for "new" */
  readonly id = input<string | undefined>(undefined);
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly neighborhoods = toSignal(this.properties.neighborhoods(), { initialValue: [] });
  protected readonly amenityList = Object.entries(AMENITIES).map(([key, v]) => ({ key, ...v }));
  protected readonly saving = signal(false);
  protected readonly loaded = signal(false);
  protected readonly status = signal<string | null>(null);
  protected readonly statusLabel = computed(() => { const s = this.status(); return s ? (STATUS as Record<string, { label: string }>)[s]?.label ?? s : ''; });
  protected readonly uploading = signal(false);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly coords = signal<[number, number] | null>(null);
  protected newImage = '';

  protected readonly types: { value: PropertyType; label: string; hint: string }[] = [
    { value: 'apartment', label: 'Квартира целиком', hint: 'Сдаётся одним договором' },
    { value: 'room', label: 'Отдельные комнаты', hint: 'Каждая комната бронируется отдельно' },
    { value: 'shared_room', label: 'Спальные места', hint: 'Несколько мест в комнате' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(120)]],
    description: ['', [Validators.required, Validators.minLength(20)]],
    propertyType: this.fb.nonNullable.control<PropertyType>('room'),
    neighborhood: ['', Validators.required],
    address: ['', Validators.required],
    latitude: this.fb.control<number | null>(null, Validators.required),
    longitude: this.fb.control<number | null>(null, Validators.required),
    price: this.fb.control<number | null>(null, [Validators.required, Validators.min(50), Validators.max(10000)]),
    deposit: this.fb.control<number | null>(null, Validators.min(0)),
    areaM2: this.fb.control<number | null>(null, [Validators.required, Validators.min(8)]),
    floor: this.fb.nonNullable.control(1, [Validators.required, Validators.min(0)]),
    totalFloors: this.fb.nonNullable.control(4, [Validators.required, Validators.min(1)]),
    minStayMonths: this.fb.nonNullable.control(3, [Validators.required, Validators.min(1), Validators.max(24)]),
    furnished: [true],
    utilitiesIncluded: [false],
    showAgencyContacts: [true],
    amenities: this.fb.nonNullable.control<string[]>([]),
    images: this.fb.nonNullable.control<string[]>([]),
    rentalTerms: [''],
    rooms: this.fb.array<FormGroup>([], Validators.minLength(1)),
  }, { validators: g => (Number(g.get('floor')?.value) > Number(g.get('totalFloors')?.value) ? { floorTooHigh: true } : null) });

  constructor() {
    effect(() => {
      const id = this.id();
      if (!id) {
        this.addRoom();
        this.loaded.set(true);
        return;
      }
      this.properties.get(id).subscribe({
        next: p => {
          this.form.patchValue({
            title: p.title, description: p.description, propertyType: p.propertyType, neighborhood: p.neighborhood, address: p.address.replace(/, Messina$/, ''),
            latitude: p.latitude, longitude: p.longitude, price: p.price, deposit: p.deposit ?? null, areaM2: p.areaM2, floor: p.floor,
            totalFloors: p.totalFloors, minStayMonths: p.minStayMonths, furnished: p.furnished, utilitiesIncluded: p.utilitiesIncluded,
            showAgencyContacts: p.showAgencyContacts, amenities: p.amenities, images: p.images, rentalTerms: p.rentalTerms ?? '',
          });
          this.rooms.clear();
          p.rooms.forEach(r => this.rooms.push(this.roomGroup(r.id, r.name, r.areaM2 ?? null, r.price ?? null, r.beds.map(b => ({ id: b.id, name: b.name })))));
          this.coords.set([p.latitude, p.longitude]);
          this.status.set(p.status);
          this.loaded.set(true);
        },
        error: e => this.toast.error(apiErrorMessage(e)),
      });
    });
  }

  /* ---------- rooms & beds ---------- */
  get rooms(): FormArray<FormGroup> {
    return this.form.controls.rooms;
  }

  beds(i: number): FormArray<BedGroup> {
    return this.rooms.at(i).get('beds') as FormArray<BedGroup>;
  }

  private roomGroup(id: string | null, name: string, areaM2: number | null, price: number | null, beds: { id: string | null; name: string }[]): FormGroup {
    return this.fb.group({
      id: this.fb.control<string | null>(id),
      name: this.fb.nonNullable.control(name, Validators.required),
      areaM2: this.fb.control<number | null>(areaM2, Validators.min(4)),
      price: this.fb.control<number | null>(price, Validators.min(0)),
      beds: this.fb.array<BedGroup>(beds.map(b => this.bedGroup(b.id, b.name)), Validators.minLength(1)),
    });
  }

  private bedGroup(id: string | null, name: string): BedGroup {
    return this.fb.group({ id: this.fb.control<string | null>(id), name: this.fb.nonNullable.control(name, Validators.required) });
  }

  addRoom(): void {
    this.rooms.push(this.roomGroup(null, `K${this.rooms.length + 1}`, null, null, [{ id: null, name: 'A' }]));
    this.form.markAsDirty();
  }

  removeRoom(i: number): void {
    if (this.rooms.length > 1) this.rooms.removeAt(i);
  }

  addBed(i: number): void {
    const arr = this.beds(i);
    arr.push(this.bedGroup(null, String.fromCharCode(65 + arr.length)));
  }

  removeBed(i: number): void {
    const arr = this.beds(i);
    if (arr.length > 1) arr.removeAt(arr.length - 1);
  }

  /* ---------- amenities & images ---------- */
  hasAmenity(key: string): boolean {
    return this.form.controls.amenities.value.includes(key);
  }

  toggleAmenity(key: string): void {
    const c = this.form.controls.amenities;
    c.setValue(this.hasAmenity(key) ? c.value.filter(a => a !== key) : [...c.value, key]);
    c.markAsDirty();
  }

  addImage(): void {
    const url = this.newImage.trim();
    if (!/^https?:\/\/\S+$/.test(url)) {
      this.toast.error('Укажите корректный URL изображения (https://…)');
      return;
    }
    this.form.controls.images.setValue([...this.form.controls.images.value, url]);
    this.newImage = '';
  }

  uploadFiles(input: HTMLInputElement): void {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    this.uploading.set(true);
    forkJoin(files.map(f => this.properties.uploadImage(f))).pipe(finalize(() => this.uploading.set(false))).subscribe({
      next: res => {
        this.form.controls.images.setValue([...this.form.controls.images.value, ...res.map(r => r.url)]);
        this.form.controls.images.markAsDirty();
        this.toast.success(files.length > 1 ? `Загружено фото: ${files.length}` : 'Фото загружено');
      },
      error: e => this.toast.error(apiErrorMessage(e, 'Не удалось загрузить фото')),
    });
  }

  removeImage(i: number): void {
    this.form.controls.images.setValue(this.form.controls.images.value.filter((_, k) => k !== i));
  }

  makeCover(i: number): void {
    const imgs = [...this.form.controls.images.value];
    const [img] = imgs.splice(i, 1);
    this.form.controls.images.setValue([img, ...imgs]);
  }

  onPick(ll: [number, number]): void {
    this.form.patchValue({ latitude: ll[0], longitude: ll[1] });
    this.coords.set(ll);
    this.form.markAsDirty();
  }

  /* ---------- errors ---------- */
  err(key: string): string | null {
    if (this.serverErrors()[key]) return this.serverErrors()[key];
    const c = this.form.get(key);
    if (!c || !c.touched || c.valid) return null;
    if (c.hasError('required')) return 'Обязательное поле';
    if (c.hasError('minlength')) return `Минимум ${c.getError('minlength').requiredLength} символов`;
    if (c.hasError('min')) return `Минимум ${c.getError('min').min}`;
    if (c.hasError('max')) return `Максимум ${c.getError('max').max}`;
    return 'Некорректное значение';
  }

  /* ---------- submit ---------- */
  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.toast.error('Проверьте поля формы');
      return;
    }
    const v = this.form.getRawValue();
    const payload: PropertyPayload = {
      ...v,
      address: v.address.trim(),
      latitude: v.latitude!, longitude: v.longitude!, price: v.price!, areaM2: v.areaM2!,
      rooms: (v.rooms as { id: string | null; name: string; areaM2: number | null; price: number | null; beds: { id: string | null; name: string }[] }[])
        .map(r => ({ id: r.id ?? undefined, name: r.name, areaM2: r.areaM2, price: v.propertyType === 'room' ? r.price : null, beds: r.beds.map(b => ({ id: b.id ?? undefined, name: b.name })) })),
    };
    this.saving.set(true);
    this.serverErrors.set({});
    const req = this.id() ? this.properties.update(this.id()!, payload) : this.properties.create(payload);
    req.subscribe({
      next: p => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.toast.success(p.status === 'pending_moderation' ? 'Объявление отправлено на модерацию' : 'Объявление сохранено');
        this.router.navigate(['/agency']);
      },
      error: e => {
        this.saving.set(false);
        this.serverErrors.set(apiFieldErrors(e));
        this.toast.error(apiErrorMessage(e));
      },
    });
  }
}
