import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Occupancy, OccupancyStatus, RentalRequest, RentalStatus, Reservation, ReservationStatus, ResourceType,
  ViewingRequest, ViewingSlot, ViewingStatus,
} from '../models';
import { toParams } from './property.service';

export interface CreateViewing { propertyId: string; slotId: string; phone: string; comment?: string }
export interface CreateRental { propertyId: string; resourceType: ResourceType; resourceId: string; startDate: string; endDate: string; message?: string }
export interface CreateSlot { propertyId: string; date: string; startTime: string; endTime: string; capacity: number }

@Injectable({ providedIn: 'root' })
export class BookingService {
  private http = inject(HttpClient);
  private api = environment.apiUrl;

  /* Viewing requests */
  viewings(): Observable<ViewingRequest[]> { return this.http.get<ViewingRequest[]>(`${this.api}/viewings/`); }
  createViewing(body: CreateViewing): Observable<ViewingRequest> { return this.http.post<ViewingRequest>(`${this.api}/viewings/`, body); }
  setViewingStatus(id: string, status: ViewingStatus): Observable<ViewingRequest> {
    return this.http.patch<ViewingRequest>(`${this.api}/viewings/${id}/`, { status });
  }

  /* Rental requests */
  rentals(): Observable<RentalRequest[]> { return this.http.get<RentalRequest[]>(`${this.api}/rentals/`); }
  createRental(body: CreateRental): Observable<RentalRequest> { return this.http.post<RentalRequest>(`${this.api}/rentals/`, body); }
  setRentalStatus(id: string, status: RentalStatus): Observable<RentalRequest> {
    return this.http.patch<RentalRequest>(`${this.api}/rentals/${id}/`, { status });
  }

  /* Reservations */
  reservations(): Observable<Reservation[]> { return this.http.get<Reservation[]>(`${this.api}/reservations/`); }
  setReservationStatus(id: string, status: ReservationStatus): Observable<Reservation> {
    return this.http.patch<Reservation>(`${this.api}/reservations/${id}/`, { status });
  }

  /* Occupancies */
  occupancies(): Observable<Occupancy[]> { return this.http.get<Occupancy[]>(`${this.api}/occupancies/`); }
  createOccupancy(reservationId: string): Observable<Occupancy> { return this.http.post<Occupancy>(`${this.api}/occupancies/`, { reservationId }); }
  setOccupancyStatus(id: string, status: OccupancyStatus): Observable<Occupancy> {
    return this.http.patch<Occupancy>(`${this.api}/occupancies/${id}/`, { status });
  }

  /* Viewing slots (operator) */
  slots(propertyId: string, date?: string): Observable<ViewingSlot[]> {
    return this.http.get<ViewingSlot[]>(`${this.api}/viewing-slots/`, { params: toParams({ property: propertyId, date }) });
  }
  createSlot(body: CreateSlot): Observable<ViewingSlot> { return this.http.post<ViewingSlot>(`${this.api}/viewing-slots/`, body); }
  deleteSlot(id: string): Observable<void> { return this.http.delete<void>(`${this.api}/viewing-slots/${id}/`); }
}
