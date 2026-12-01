import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Property, PropertyMapItem } from '../../core/models';
import { PropertyService } from '../../core/services/property.service';
import { CoastArtComponent } from '../../shared/components/coast-art.component';
import { IconComponent } from '../../shared/components/icon.component';
import { PropertyCardComponent } from '../../shared/components/property-card.component';
import { PropertyMapComponent } from '../../shared/components/property-map.component';
import { FAQ_ITEMS } from '../info/faq.data';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [FormsModule, RouterLink, IconComponent, PropertyCardComponent, PropertyMapComponent, CoastArtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private properties = inject(PropertyService);
  private router = inject(Router);

  protected readonly neighborhoods = toSignal(this.properties.neighborhoods(), { initialValue: [] });
  protected readonly featured = signal<Property[] | null>(null);
  protected readonly mapItems = signal<PropertyMapItem[]>([]);
  protected readonly total = signal(0);
  protected readonly faq = FAQ_ITEMS.slice(0, 4);
  protected readonly openFaq = signal<number | null>(0);

  protected search = '';
  protected neighborhood = '';
  protected maxPrice: number | null = null;

  protected readonly services = [
    { icon: 'home', title: 'Аренда жилья', text: 'Квартиры, комнаты и отдельные места с проверенной доступностью', link: '/properties' },
    { icon: 'truck', title: 'Помощь при переезде', text: 'Трансфер, перевозка вещей и заселение', link: '/services', badge: 'Новое' },
    { icon: 'file-text', title: 'Оформление документов', text: 'Codice Fiscale, Permesso di Soggiorno, Residenza и др.', link: '/services' },
    { icon: 'headset', title: 'Консультация и поддержка', text: 'Ответим на вопросы и поможем с адаптацией', link: '/contact' },
  ];

  protected readonly steps = [
    { icon: 'search', title: 'Найдите жильё', text: 'Фильтры по цене, району и свободным местам, объекты на карте.' },
    { icon: 'calendar', title: 'Запишитесь на просмотр', text: 'Выберите удобную дату и время из свободных слотов.' },
    { icon: 'file-text', title: 'Отправьте заявку', text: 'Квартира целиком, комната или одно спальное место.' },
    { icon: 'check-check', title: 'Заселяйтесь', text: 'Оператор подтвердит бронь и поможет с заселением.' },
  ];

  constructor() {
    this.properties.list({ pageSize: 6, hasFreeBeds: true, ordering: '-available_beds' }).subscribe({
      next: res => { this.featured.set(res.results); },
      error: () => this.featured.set([]),
    });
    this.properties.list({ pageSize: 1 }).subscribe(res => this.total.set(res.count));
    this.properties.map().subscribe(items => this.mapItems.set(items));
  }

  submit(): void {
    this.router.navigate(['/properties'], {
      queryParams: {
        search: this.search.trim() || null,
        neighborhood: this.neighborhood || null,
        priceMax: this.maxPrice || null,
      },
    });
  }
}
