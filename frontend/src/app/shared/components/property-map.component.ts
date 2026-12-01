import {
  ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, afterNextRender, effect, inject, input, output, viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import * as L from 'leaflet';
import { environment } from '../../../environments/environment';
import { PropertyMapItem } from '../../core/models';
import { AVAILABILITY } from '../../core/utils/labels';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Interactive city map (OpenStreetMap + Leaflet, spec §4):
 * price markers coloured by computed availability, clustering, popup cards.
 * With `pickMode` it is used as a location picker in the property form.
 */
@Component({
  selector: 'app-property-map',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #host class="map" [style.height]="height()"></div>
    @if (showLegend()) {
      <div class="legend">
        @for (l of legend; track l.label) {
          <span><i [style.background]="l.color"></i>{{ l.label }}</span>
        }
      </div>
    }`,
  styles: [`
    :host { display: block; position: relative; border-radius: var(--radius); overflow: hidden; }
    .map { width: 100%; background: #e6eef2; }
    .legend { position: absolute; left: 12px; bottom: 12px; z-index: 500; background: rgba(255,255,255,.95); border-radius: 12px; padding: 8px 12px; display: flex; gap: 14px; font-size: 12px; font-weight: 600; color: var(--text-2); box-shadow: var(--shadow); }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend i { width: 10px; height: 10px; border-radius: 50%; }
  `],
})
export class PropertyMapComponent implements OnDestroy {
  private zone = inject(NgZone);
  private router = inject(Router);
  private hostEl = viewChild.required<ElementRef<HTMLDivElement>>('host');

  readonly items = input<PropertyMapItem[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly height = input('520px');
  readonly showLegend = input(true);
  readonly cluster = input(true);
  readonly fitBounds = input(true);
  /** Location picker mode */
  readonly pickMode = input(false);
  readonly picked = input<[number, number] | null>(null);
  readonly pick = output<[number, number]>();
  readonly markerHover = output<string | null>();

  protected readonly legend = (['available', 'limited', 'full', 'inactive'] as const).map(k => ({ label: AVAILABILITY[k].label, color: AVAILABILITY[k].color }));

  private map?: L.Map;
  private layer?: L.LayerGroup;
  private pickMarker?: L.Marker;
  private markers = new Map<string, L.Marker>();
  private ready = false;

  constructor() {
    afterNextRender(() => this.zone.runOutsideAngular(() => this.init()));

    effect(() => {
      const items = this.items();
      if (this.ready) this.zone.runOutsideAngular(() => this.render(items));
    });
    effect(() => {
      const id = this.selectedId();
      if (this.ready) this.highlight(id);
    });
    effect(() => {
      const p = this.picked();
      if (this.ready && this.pickMode()) this.setPickMarker(p);
    });
  }

  private async init(): Promise<void> {
    const el = this.hostEl().nativeElement;
    this.map = L.map(el, { zoomControl: true, scrollWheelZoom: true, attributionControl: true })
      .setView(this.picked() ?? environment.map.center, environment.map.zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(this.map);

    if (this.pickMode()) {
      this.map.on('click', (e: L.LeafletMouseEvent) => {
        const ll: [number, number] = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)];
        this.setPickMarker(ll);
        this.zone.run(() => this.pick.emit(ll));
      });
      this.ready = true;
      this.setPickMarker(this.picked());
      return;
    }

    this.layer = await this.createLayer();
    this.layer.addTo(this.map);
    this.map.on('popupopen', (e: L.PopupEvent) => {
      const btn = e.popup.getElement()?.querySelector<HTMLButtonElement>('[data-open]');
      btn?.addEventListener('click', () => this.zone.run(() => this.router.navigate(['/properties', btn.dataset['open']])));
    });
    this.ready = true;
    this.render(this.items());
    this.highlight(this.selectedId());
    // the container may change size after first layout (sticky panes etc.)
    setTimeout(() => this.map?.invalidateSize(), 200);
  }

  private async createLayer(): Promise<L.LayerGroup> {
    if (!this.cluster()) return L.layerGroup();
    try {
      await import('leaflet.markercluster');
      const globalL = (window as unknown as { L: typeof L & { markerClusterGroup?: (o: object) => L.LayerGroup } }).L;
      if (globalL?.markerClusterGroup) {
        return globalL.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 45,
          iconCreateFunction: (c: { getChildCount(): number }) => L.divIcon({
            html: `<div class="marker-cluster-custom" style="width:42px;height:42px">${c.getChildCount()}</div>`,
            className: '', iconSize: [42, 42],
          }),
        });
      }
    } catch { /* fall back to plain layer */ }
    return L.layerGroup();
  }

  private render(items: PropertyMapItem[]): void {
    if (!this.map || !this.layer) return;
    this.layer.clearLayers();
    this.markers.clear();
    for (const it of items) {
      const color = AVAILABILITY[it.availability].color;
      const icon = L.divIcon({
        className: '',
        html: `<div class="price-marker" style="--mk:${color}">€${it.price}</div>`,
        iconSize: [0, 0],
      });
      const m = L.marker([it.latitude, it.longitude], { icon, title: it.title, riseOnHover: true });
      m.bindPopup(this.popupHtml(it), { closeButton: true, offset: [0, -8], maxWidth: 260, minWidth: 260 });
      m.on('mouseover', () => this.zone.run(() => this.markerHover.emit(it.id)));
      m.on('mouseout', () => this.zone.run(() => this.markerHover.emit(null)));
      m.addTo(this.layer);
      this.markers.set(it.id, m);
    }
    if (this.fitBounds() && items.length > 1) {
      this.map.fitBounds(L.latLngBounds(items.map(i => [i.latitude, i.longitude] as [number, number])), { padding: [40, 40], maxZoom: 15 });
    } else if (items.length === 1) {
      this.map.setView([items[0].latitude, items[0].longitude], 15);
    }
  }

  private highlight(id: string | null): void {
    this.markers.forEach((m, key) => {
      const el = m.getElement()?.querySelector('.price-marker');
      el?.classList.toggle('selected', key === id);
      if (key === id) m.setZIndexOffset(1000); else m.setZIndexOffset(0);
    });
  }

  private setPickMarker(p: [number, number] | null): void {
    if (!this.map) return;
    if (!p) { this.pickMarker?.remove(); this.pickMarker = undefined; return; }
    const icon = L.divIcon({ className: '', html: '<div class="price-marker" style="--mk:var(--teal-600)">Здесь</div>', iconSize: [0, 0] });
    if (!this.pickMarker) this.pickMarker = L.marker(p, { icon }).addTo(this.map);
    else this.pickMarker.setLatLng(p);
  }

  private popupHtml(it: PropertyMapItem): string {
    const a = AVAILABILITY[it.availability];
    const avail = it.propertyType === 'shared_room'
      ? `${it.availableBeds} из ${it.totalBeds} мест свободно`
      : `${it.availableRooms} из ${it.totalRooms} комнат свободно`;
    return `<div class="map-popup">
      <img src="${esc(it.image)}" alt="" onerror="this.style.display='none'">
      <div class="body">
        <div class="price">€ ${it.price} <span style="font-weight:500;font-size:13px;color:var(--muted)">/ мес</span></div>
        <div class="title">${esc(it.title)}</div>
        <div class="meta"><span style="color:${a.color};font-weight:700">●</span> ${avail} · ${esc(it.neighborhood)}</div>
        <button class="btn btn-primary btn-sm" data-open="${esc(it.id)}">Открыть объявление</button>
      </div></div>`;
  }

  /** Allows parents to fly to a property. */
  focus(id: string): void {
    const m = this.markers.get(id);
    if (m && this.map) this.map.setView(m.getLatLng(), Math.max(this.map.getZoom(), 15));
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }
}
