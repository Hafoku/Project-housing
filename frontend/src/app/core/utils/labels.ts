import {
  AvailabilityLevel, OccupancyStatus, PropertyStatus, PropertyType, RentalStatus,
  ReservationStatus, ResourceType, Role, ViewingStatus,
} from '../models';

export type BadgeTone = 'green' | 'orange' | 'red' | 'grey' | 'blue' | 'teal';

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  apartment: 'Квартира целиком',
  room: 'Комнаты',
  shared_room: 'Места в комнате',
};

export const RESOURCE_LABEL: Record<ResourceType, string> = {
  property: 'Вся квартира',
  room: 'Комната',
  bed: 'Спальное место',
};

export const ROLE_LABEL: Record<Role, string> = {
  student: 'Студент',
  agency: 'Агентство',
  operator: 'Оператор',
  admin: 'Администратор',
};

export const AVAILABILITY: Record<AvailabilityLevel, { label: string; tone: BadgeTone; color: string }> = {
  available: { label: 'Есть свободные', tone: 'green', color: 'var(--green)' },
  limited: { label: 'Мало мест', tone: 'orange', color: 'var(--orange)' },
  full: { label: 'Всё занято', tone: 'red', color: 'var(--red)' },
  inactive: { label: 'Недоступно', tone: 'grey', color: 'var(--grey)' },
};

type AnyStatus = ViewingStatus | RentalStatus | ReservationStatus | OccupancyStatus | PropertyStatus;

export const STATUS: Record<AnyStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Ожидает', tone: 'orange' },
  confirmed: { label: 'Подтверждено', tone: 'green' },
  rejected: { label: 'Отклонено', tone: 'red' },
  cancelled: { label: 'Отменено', tone: 'grey' },
  completed: { label: 'Завершено', tone: 'blue' },
  under_review: { label: 'На рассмотрении', tone: 'blue' },
  approved: { label: 'Одобрено', tone: 'green' },
  pending_confirmation: { label: 'Ждёт подтверждения', tone: 'orange' },
  expired: { label: 'Истекло', tone: 'grey' },
  scheduled: { label: 'Запланировано', tone: 'blue' },
  active: { label: 'Активно', tone: 'green' },
  draft: { label: 'Черновик', tone: 'grey' },
  pending_moderation: { label: 'На модерации', tone: 'orange' },
  archived: { label: 'В архиве', tone: 'grey' },
  unavailable: { label: 'Временно недоступно', tone: 'grey' },
};

export const AMENITIES: Record<string, { label: string; icon: string }> = {
  ac: { label: 'Кондиционер', icon: 'wind' },
  wifi: { label: 'Wi‑Fi', icon: 'wifi' },
  balcony: { label: 'Балкон', icon: 'sun' },
  washer: { label: 'Стиральная машина', icon: 'shirt' },
  kitchen: { label: 'Кухня', icon: 'utensils' },
  elevator: { label: 'Лифт', icon: 'layers' },
  heating: { label: 'Отопление', icon: 'flame' },
  sea_view: { label: 'Вид на море', icon: 'waves' },
  desk: { label: 'Рабочее место', icon: 'briefcase' },
  parking: { label: 'Парковка', icon: 'car' },
};

export const COUNTRY_NAME: Record<string, string> = {
  IT: 'Италия', RU: 'Россия', UA: 'Украина', KZ: 'Казахстан', TR: 'Турция', DE: 'Германия',
  FR: 'Франция', ES: 'Испания', PL: 'Польша', IN: 'Индия', CN: 'Китай', UZ: 'Узбекистан',
};

export function pluralRu(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}
