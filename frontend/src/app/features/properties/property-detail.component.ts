import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/interceptors/http.interceptors';
import { Property, PropertyMapItem } from '../../core/models';
import { FavoritesService } from '../../core/services/account.services';
import { ChatService } from '../../core/services/chat.service';
import { PropertyService } from '../../core/services/property.service';
import { ToastService } from '../../core/services/toast.service';
import { AMENITIES, COUNTRY_NAME, PROPERTY_TYPE_LABEL, pluralRu } from '../../core/utils/labels';
import { FlagComponent } from '../../shared/components/flag.component';
import { IconComponent } from '../../shared/components/icon.component';
import { PropertyMapComponent } from '../../shared/components/property-map.component';
import { AvailabilityBadgeComponent, EmptyStateComponent, OccupancyStripComponent, StatusBadgeComponent } from '../../shared/components/ui.components';
import { ImgFallbackDirective } from '../../shared/directives/img-fallback.directive';
import { EurPipe, PluralPipe } from '../../shared/pipes/format.pipes';

@Component({
  selector: 'app-property-detail',
  standalone: true,
  imports: [RouterLink, IconComponent, FlagComponent, PropertyMapComponent, AvailabilityBadgeComponent, OccupancyStripComponent,
    StatusBadgeComponent, EmptyStateComponent, ImgFallbackDirective, EurPipe, PluralPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './property-detail.component.html',
  styleUrl: './property-detail.component.scss',
})
export class PropertyDetailComponent {
  private properties = inject(PropertyService);
  private chats = inject(ChatService);
  private router = inject(Router);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected favorites = inject(FavoritesService);

  /** Route param (withComponentInputBinding) */
  readonly id = input.required<string>();

  protected readonly property = signal<Property | null>(null);
  protected readonly notFound = signal(false);
  protected readonly imageIndex = signal(0);
  protected readonly startingChat = signal(false);

  protected readonly amenities: Partial<typeof AMENITIES> = AMENITIES;
  protected readonly countryName: Partial<typeof COUNTRY_NAME> = COUNTRY_NAME;

  protected readonly typeLabel = computed(() => (this.property() ? PROPERTY_TYPE_LABEL[this.property()!.propertyType] : ''));
  protected readonly isFav = computed(() => this.favorites.ids().has(this.id()));
  protected readonly bookable = computed(() => {
    const p = this.property();
    return !!p && p.status === 'active' && p.availability !== 'full';
  });
  protected readonly canView = computed(() => this.property()?.status === 'active');
  protected readonly showContacts = computed(() => {
    const p = this.property();
    return !!p && (p.showAgencyContacts || p.agency.mode === 'contact_only');
  });
  protected readonly mapItem = computed<PropertyMapItem[]>(() => {
    const p = this.property();
    if (!p) return [];
    return [{
      id: p.id, title: p.title, latitude: p.latitude, longitude: p.longitude, price: p.price, propertyType: p.propertyType,
      neighborhood: p.neighborhood, availableRooms: p.availableRooms, totalRooms: p.totalRooms, availableBeds: p.availableBeds,
      totalBeds: p.totalBeds, availability: p.availability, image: p.images[0] ?? '',
    }];
  });
  protected readonly freeLabel = computed(() => {
    const p = this.property();
    if (!p) return '';
    if (p.propertyType === 'apartment') return p.availableRooms > 0 ? 'Квартира свободна' : 'Квартира занята';
    if (p.propertyType === 'shared_room') return `${p.availableBeds} из ${p.totalBeds} мест свободно`;
    return `${p.availableRooms} из ${p.totalRooms} комнат свободно`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.property.set(null);
      this.notFound.set(false);
      this.imageIndex.set(0);
      this.properties.get(id).subscribe({
        next: p => this.property.set(p),
        error: (e: HttpErrorResponse) => {
          if (e.status === 404) this.notFound.set(true);
          else this.toast.error(apiErrorMessage(e));
        },
      });
    });
  }

  roomsWord(n: number): string { return pluralRu(n, ['комната', 'комнаты', 'комнат']); }
  bedsWord(n: number): string { return pluralRu(n, ['спальное место', 'спальных места', 'спальных мест']); }

  step(delta: number): void {
    const n = this.property()?.images.length ?? 0;
    if (n) this.imageIndex.update(i => (i + delta + n) % n);
  }

  share(): void {
    const url = location.href;
    if (navigator.share) {
      navigator.share({ title: this.property()?.title, url }).catch(() => void 0);
    } else {
      navigator.clipboard?.writeText(url).then(() => this.toast.success('Ссылка скопирована'), () => this.toast.info(url));
    }
  }

  contactOperator(): void {
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.startingChat.set(true);
    this.chats.create({ propertyId: this.id() }).subscribe({
      next: c => this.router.navigate(['/chat', c.id]),
      error: e => { this.startingChat.set(false); this.toast.error(apiErrorMessage(e)); },
    });
  }
}
