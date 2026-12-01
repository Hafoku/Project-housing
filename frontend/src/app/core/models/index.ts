/* Domain models — mirror the DRF serializers described in the spec (§3, §5, §6, §7, §12). */

export type Role = 'student' | 'agency' | 'operator' | 'admin';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  phone?: string;
  university?: string;
  nationality?: string;
  avatarUrl?: string;
  agencyId?: string | null;
  isActive: boolean;
  dateJoined: string;
}

export interface UserShort {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  nationality?: string;
  role?: Role;
}

export interface AuthResponse {
  access: string;
  user: User;
}

/* ---------- Properties ---------- */

export type PropertyType = 'apartment' | 'room' | 'shared_room';
export type PropertyStatus = 'draft' | 'pending_moderation' | 'active' | 'rejected' | 'archived' | 'unavailable';
/** Computed from real occupancy — never set by hand (spec §4). */
export type AvailabilityLevel = 'available' | 'limited' | 'full' | 'inactive';

export interface Bed {
  id: string;
  roomId: string;
  name: string;
  isOccupied: boolean;
}

export interface Room {
  id: string;
  propertyId: string;
  name: string;
  areaM2?: number | null;
  price?: number | null;
  beds: Bed[];
  isOccupied: boolean;
  availableBeds: number;
}

export type AgencyMode = 'managed' | 'contact_only';

export interface AgencySummary {
  id: string;
  name: string;
  mode: AgencyMode;
  phone?: string;
  email?: string;
  website?: string;
  officeAddress?: string;
}

export interface Agency extends AgencySummary {
  description?: string;
  verified: boolean;
  status: 'pending' | 'approved' | 'rejected';
  propertiesCount: number;
  createdAt: string;
}

export interface CountryCount {
  country: string;
  count: number;
}

export interface Property {
  id: string;
  title: string;
  description: string;
  address: string;
  city: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  price: number;
  deposit?: number | null;
  propertyType: PropertyType;
  totalRooms: number;
  totalBeds: number;
  availableRooms: number;
  availableBeds: number;
  areaM2: number;
  floor: number;
  totalFloors: number;
  furnished: boolean;
  utilitiesIncluded: boolean;
  amenities: string[];
  images: string[];
  rooms: Room[];
  agency: AgencySummary;
  showAgencyContacts: boolean;
  status: PropertyStatus;
  availability: AvailabilityLevel;
  residentsByCountry: CountryCount[];
  minStayMonths: number;
  rentalTerms?: string;
  externalId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyMapItem {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  price: number;
  propertyType: PropertyType;
  neighborhood: string;
  availableRooms: number;
  totalRooms: number;
  availableBeds: number;
  totalBeds: number;
  availability: AvailabilityLevel;
  image: string;
}

export interface PropertyFilters {
  search?: string;
  neighborhood?: string;
  priceMin?: number | null;
  priceMax?: number | null;
  propertyType?: PropertyType | '';
  roomsMin?: number | null;
  bedsMin?: number | null;
  hasFreeRooms?: boolean;
  hasFreeBeds?: boolean;
  furnished?: boolean;
  utilitiesIncluded?: boolean;
  availableFrom?: string;
  availableTo?: string;
  ordering?: string;
  page?: number;
  pageSize?: number;
}

export interface PropertyPayload {
  title: string;
  description: string;
  address: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  price: number;
  deposit?: number | null;
  propertyType: PropertyType;
  areaM2: number;
  floor: number;
  totalFloors: number;
  furnished: boolean;
  utilitiesIncluded: boolean;
  amenities: string[];
  images: string[];
  minStayMonths: number;
  rentalTerms?: string;
  showAgencyContacts: boolean;
  rooms: { id?: string; name: string; areaM2?: number | null; price?: number | null; beds: { id?: string; name: string }[] }[];
  agencyId?: string;
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Neighborhood {
  id: string;
  name: string;
  city: string;
}

export interface PropertyShort {
  id: string;
  title: string;
  image: string;
  price: number;
  address: string;
}

/* ---------- Bookings (§5) ---------- */

export type ResourceType = 'property' | 'room' | 'bed';

export interface ViewingSlot {
  id: string;
  propertyId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;
  capacity: number;
  booked: number;
  isAvailable: boolean;
}

export type ViewingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'completed';

export interface ViewingRequest {
  id: string;
  userId: string;
  user?: UserShort;
  propertyId: string;
  property?: PropertyShort;
  slotId: string;
  preferredDate: string;
  preferredTime: string;
  status: ViewingStatus;
  operatorId?: string | null;
  phone?: string;
  comment?: string;
  createdAt: string;
}

export type RentalStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'cancelled';

export interface RentalRequest {
  id: string;
  userId: string;
  user?: UserShort;
  propertyId: string;
  property?: PropertyShort;
  resourceType: ResourceType;
  roomId?: string | null;
  bedId?: string | null;
  resourceLabel: string;
  startDate: string;
  endDate: string;
  status: RentalStatus;
  operatorId?: string | null;
  message?: string;
  chatId?: string | null;
  createdAt: string;
}

export type ReservationStatus = 'pending_confirmation' | 'confirmed' | 'cancelled' | 'expired';

export interface Reservation {
  id: string;
  rentalRequestId?: string | null;
  userId: string;
  user?: UserShort;
  propertyId: string;
  property?: PropertyShort;
  resourceType: ResourceType;
  resourceId: string;
  resourceLabel: string;
  startDate: string;
  endDate: string;
  status: ReservationStatus;
  createdAt: string;
}

export type OccupancyStatus = 'scheduled' | 'active' | 'completed' | 'cancelled';

export interface Occupancy {
  id: string;
  reservationId?: string | null;
  userId: string;
  user?: UserShort;
  propertyId: string;
  property?: PropertyShort;
  resourceType: ResourceType;
  resourceId: string;
  resourceLabel: string;
  startDate: string;
  endDate: string;
  status: OccupancyStatus;
}

/* ---------- Chat & notifications (§7) ---------- */

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  sentAt: string;
  readAt?: string | null;
}

export interface Chat {
  id: string;
  title: string;
  participants: UserShort[];
  operatorId?: string | null;
  relatedRequest?: { type: 'viewing' | 'rental'; id: string; label: string } | null;
  lastMessage?: Message | null;
  unreadCount: number;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: 'info' | 'success' | 'warning';
  link?: string;
  isRead: boolean;
  createdAt: string;
}

/* ---------- Admin ---------- */

export interface AuditLog {
  id: string;
  actor: string;
  action: string;
  target: string;
  createdAt: string;
}

export type IntegrationKind = 'rest_api' | 'webhook' | 'csv' | 'json';

export interface Integration {
  id: string;
  agencyId: string;
  agencyName: string;
  kind: IntegrationKind;
  endpoint?: string;
  status: 'active' | 'paused' | 'error';
  lastSyncAt?: string | null;
  lastSyncStatus?: SyncLog['status'] | null;
}

export interface SyncLog {
  id: string;
  integrationId: string;
  startedAt: string;
  finishedAt: string;
  status: 'success' | 'partial' | 'failed';
  created: number;
  updated: number;
  archived: number;
  message: string;
}

export interface AdminStats {
  users: number;
  students: number;
  agencies: number;
  activeProperties: number;
  pendingModeration: number;
  freeBeds: number;
  totalBeds: number;
  pendingRentals: number;
  pendingViewings: number;
  activeOccupancies: number;
}

export interface ContactMessage {
  name: string;
  email: string;
  subject: string;
  message: string;
  consent: boolean;
}
