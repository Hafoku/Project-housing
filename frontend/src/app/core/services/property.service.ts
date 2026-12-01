import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Neighborhood, Paginated, Property, PropertyFilters, PropertyMapItem, PropertyPayload, PropertyStatus, Room, ViewingSlot,
} from '../models';

export interface PropertyAvailability {
  from: string;
  to: string;
  availableRooms: number;
  availableBeds: number;
  rooms: Room[];
  slots: ViewingSlot[];
}

/** camelCase filters → DRF snake_case query params, skipping empty values. */
export function toParams(obj: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p = p.set(k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), String(v));
  }
  return p;
}

@Injectable({ providedIn: 'root' })
export class PropertyService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/properties`;
  private neighborhoods$?: Observable<Neighborhood[]>;

  list(filters: PropertyFilters = {}): Observable<Paginated<Property>> {
    return this.http.get<Paginated<Property>>(`${this.url}/`, { params: toParams(filters) });
  }

  mine(): Observable<Paginated<Property>> {
    return this.http.get<Paginated<Property>>(`${this.url}/`, { params: { mine: 'true', page_size: '100' } });
  }

  byStatus(status: PropertyStatus): Observable<Paginated<Property>> {
    return this.http.get<Paginated<Property>>(`${this.url}/`, { params: { status, page_size: '100' } });
  }

  map(filters: PropertyFilters = {}): Observable<PropertyMapItem[]> {
    const { page: _p, pageSize: _s, ...rest } = filters;
    return this.http.get<PropertyMapItem[]>(`${this.url}/map/`, { params: toParams(rest) });
  }

  get(id: string): Observable<Property> {
    return this.http.get<Property>(`${this.url}/${id}/`);
  }

  availability(id: string, from?: string, to?: string): Observable<PropertyAvailability> {
    return this.http.get<PropertyAvailability>(`${this.url}/${id}/availability/`, { params: toParams({ from, to }) });
  }

  create(payload: PropertyPayload): Observable<Property> {
    return this.http.post<Property>(`${this.url}/`, payload);
  }

  update(id: string, payload: Partial<PropertyPayload> & { status?: PropertyStatus }): Observable<Property> {
    return this.http.patch<Property>(`${this.url}/${id}/`, payload);
  }

  setBedOccupied(propertyId: string, bedId: string, isOccupied: boolean): Observable<Property> {
    return this.http.patch<Property>(`${this.url}/${propertyId}/beds/${bedId}/`, { isOccupied });
  }

  /** Загрузка фото объекта → URL (/media/...), который кладётся в images[]. */
  uploadImage(file: File): Observable<{ url: string }> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<{ url: string }>(`${environment.apiUrl}/uploads/images/`, body);
  }

  moderate(id: string, decision: 'approve' | 'reject', reason?: string): Observable<Property> {
    return this.http.post<Property>(`${this.url}/${id}/moderate/`, { decision, reason });
  }

  neighborhoods(): Observable<Neighborhood[]> {
    this.neighborhoods$ ??= this.http.get<Neighborhood[]>(`${environment.apiUrl}/neighborhoods/`).pipe(shareReplay(1));
    return this.neighborhoods$;
  }
}
