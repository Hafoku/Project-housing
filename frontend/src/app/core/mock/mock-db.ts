/* eslint-disable @typescript-eslint/no-non-null-assertion */
/**
 * In-browser mock database used while the Django backend is not available
 * (environment.useMockApi = true). It mimics the server-side rules from the spec:
 *  - availability is CALCULATED from confirmed reservations + occupancies (§4, §12);
 *  - overlapping confirmed bookings of the same resource tree are rejected (§5.4);
 *  - pending requests never count as occupancy (Appendix B, p.5).
 * State is persisted in localStorage so the demo survives reloads.
 */
import { Subject } from 'rxjs';
import {
  Agency, AppNotification, AuditLog, AvailabilityLevel, Bed, Chat, CountryCount, Integration, Message,
  Neighborhood, Occupancy, Property, PropertyShort, RentalRequest, Reservation, ResourceType, Room,
  SyncLog, User, UserShort, ViewingRequest, ViewingSlot,
} from '../models';
import { addDays, addMonths, rangesOverlap, todayIso } from '../utils/dates';

export interface RawRoom { id: string; name: string; areaM2?: number | null; price?: number | null; beds: { id: string; name: string }[] }
export type RawProperty = Omit<Property,
  'availableRooms' | 'availableBeds' | 'availability' | 'residentsByCountry' | 'rooms' | 'agency' | 'totalRooms' | 'totalBeds'
> & { agencyId: string; rooms: RawRoom[] };
export interface RawChat { id: string; title: string; participantIds: string[]; operatorId: string | null; relatedRequest: Chat['relatedRequest']; updatedAt: string }
export type RawNotification = AppNotification & { userId: string };

export interface MockDb {
  version: number;
  users: User[];
  agencies: Agency[];
  neighborhoods: Neighborhood[];
  properties: RawProperty[];
  manualOccupied: string[];
  slots: ViewingSlot[];
  slotsInitialized: string[];
  viewings: ViewingRequest[];
  rentals: RentalRequest[];
  reservations: Reservation[];
  occupancies: Occupancy[];
  chats: RawChat[];
  messages: Message[];
  notifications: RawNotification[];
  auditLogs: AuditLog[];
  integrations: Integration[];
  syncLogs: SyncLog[];
  contactMessages: unknown[];
}

const STORAGE_KEY = 'domik-mock-db';
const DB_VERSION = 3;

/** Real-time events (stand-in for Django Channels) */
export type MockEvent =
  | { type: 'message'; message: Message }
  | { type: 'notification'; userId: string };
export const mockEvents = new Subject<MockEvent>();

/* ---------- ids & random ---------- */
let rng = mulberry32(20250317);
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function uid(): string {
  const hex = () => Math.floor(rng() * 16).toString(16);
  const s = (n: number) => Array.from({ length: n }, hex).join('');
  return `${s(8)}-${s(4)}-4${s(3)}-a${s(3)}-${s(12)}`;
}
export function nowIso(): string { return new Date().toISOString(); }
const pick = <T>(arr: T[]) => arr[Math.floor(rng() * arr.length)];

/* ---------- photos ---------- */
const PHOTO_IDS = [
  '1502672260266-1c1ef2d93688', '1522708323590-d24dbb6b0267', '1505691938895-1758d7feb511',
  '1560448204-e02f11c3d0e2', '1493809842364-78817add7ffb', '1484154218962-a197022b5858',
  '1586023492125-27b2c045efd7', '1554995207-c18c203602cb', '1536376072261-38c75010e6c9',
];
const photo = (id: string) => `https://images.unsplash.com/photo-${id}?w=1200&q=70&auto=format&fit=crop`;
function photosFor(i: number, n = 7): string[] {
  return Array.from({ length: n }, (_, k) => photo(PHOTO_IDS[(i * 2 + k) % PHOTO_IDS.length]));
}

/* ---------- seed ---------- */
function seed(): MockDb {
  rng = mulberry32(20250317);
  const today = todayIso();
  const created = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString();

  const user = (firstName: string, lastName: string, email: string, role: User['role'], extra: Partial<User> = {}): User => ({
    id: uid(), firstName, lastName, email, role, isActive: true, dateJoined: created(Math.floor(rng() * 200) + 10), ...extra,
  });

  const demoStudent = user('Алина', 'Сейтова', 'alina.seitova@studenti.unime.it', 'student',
    { phone: '+39 345 112 2334', university: 'Università degli Studi di Messina', nationality: 'KZ' });
  const operator = user('Marco', 'Rossi', 'marco.rossi@domik.it', 'operator', { phone: '+39 090 123 4567' });
  const operator2 = user('Sofia', 'Greco', 'sofia.greco@domik.it', 'operator', { phone: '+39 090 123 4568' });
  const admin = user('Admin', 'Domik', 'admin@domik.it', 'admin');

  const agencies: Agency[] = [
    { id: uid(), name: 'Casa Peloro Immobiliare', mode: 'managed', phone: '+39 090 771 2040', email: 'info@casapeloro.it', website: 'https://casapeloro.it', officeAddress: 'Via Garibaldi, 54, Messina', description: 'Студенческие квартиры в центре и на Riviera.', verified: true, status: 'approved', propertiesCount: 0, createdAt: created(300) },
    { id: uid(), name: 'Stretto Homes', mode: 'managed', phone: '+39 090 662 1188', email: 'hello@strettohomes.it', website: 'https://strettohomes.it', officeAddress: 'Viale San Martino, 120, Messina', verified: true, status: 'approved', propertiesCount: 0, createdAt: created(250) },
    { id: uid(), name: 'Agenzia Faro', mode: 'contact_only', phone: '+39 090 391 0077', email: 'contatti@agenziafaro.it', website: 'https://agenziafaro.it', officeAddress: 'Via Consolare Pompea, 1880, Ganzirri', verified: true, status: 'approved', propertiesCount: 0, createdAt: created(200) },
    { id: uid(), name: 'Messina Rent Point', mode: 'managed', phone: '+39 090 555 0101', email: 'office@rentpoint.me', officeAddress: 'Via Tommaso Cannizzaro, 7, Messina', verified: false, status: 'pending', propertiesCount: 0, createdAt: created(3) },
  ];
  const agencyUser = user('Giulia', 'Bianchi', 'giulia@casapeloro.it', 'agency', { agencyId: agencies[0].id, phone: agencies[0].phone });

  const studentsSeed: [string, string, string][] = [
    ['Luca', 'Ferraro', 'IT'], ['Giorgia', 'Russo', 'IT'], ['Иван', 'Смирнов', 'RU'], ['Мария', 'Кузнецова', 'RU'],
    ['Олена', 'Коваленко', 'UA'], ['Андрій', 'Мельник', 'UA'], ['Айгерим', 'Нурланова', 'KZ'], ['Даурен', 'Ахметов', 'KZ'],
    ['Elif', 'Yılmaz', 'TR'], ['Mehmet', 'Kaya', 'TR'], ['Lena', 'Schmidt', 'DE'], ['Camille', 'Martin', 'FR'],
    ['Lucía', 'García', 'ES'], ['Kasia', 'Nowak', 'PL'], ['Arjun', 'Sharma', 'IN'], ['Li', 'Wei', 'CN'],
    ['Francesco', 'Romano', 'IT'], ['Chiara', 'Colombo', 'IT'], ['Азиз', 'Каримов', 'UZ'], ['Анна', 'Волкова', 'RU'],
    ['Matteo', 'Ricci', 'IT'], ['Yusuf', 'Demir', 'TR'], ['Sara', 'Marino', 'IT'], ['Pablo', 'López', 'ES'],
  ];
  const students = studentsSeed.map(([f, l, c]) =>
    user(f, l, `${l.toLowerCase().replace(/[^a-z]/g, '') || 'student'}${Math.floor(rng() * 90 + 10)}@studenti.unime.it`, 'student',
      { nationality: c, university: 'Università degli Studi di Messina' }));

  const neighborhoods: Neighborhood[] = ['Centro', 'Annunziata', 'Riviera Nord', 'Ganzirri', 'Gazzi', 'Provinciale', 'Giostra', 'Camaro']
    .map(name => ({ id: uid(), name, city: 'Messina' }));

  type Seed = {
    title: string; nb: string; addr: string; lat: number; lng: number; price: number; type: RawProperty['propertyType'];
    rooms: number; beds: number; area: number; floor: number; tf: number; amen: string[]; agency: number;
    status?: RawProperty['status']; desc: string;
  };
  const S: Seed[] = [
    { title: 'Квартира в центре Мессины', nb: 'Centro', addr: 'Via Giuseppe Garibaldi, 112', lat: 38.1912, lng: 15.5531, price: 650, type: 'room', rooms: 4, beds: 1, area: 55, floor: 3, tf: 5, amen: ['ac', 'wifi', 'balcony', 'kitchen', 'washer'], agency: 0, desc: 'Светлая квартира в центре города, рядом с магазинами, транспортом и университетом. Каждая комната с рабочим местом, общая кухня и гостиная.' },
    { title: 'Квартира с видом на море', nb: 'Riviera Nord', addr: 'Viale della Libertà, 340', lat: 38.2108, lng: 15.5668, price: 700, type: 'room', rooms: 4, beds: 1, area: 60, floor: 4, tf: 6, amen: ['ac', 'wifi', 'balcony', 'sea_view', 'elevator'], agency: 0, desc: 'Панорамный вид на Мессинский пролив. Большой балкон, лифт, остановка трамвая в двух минутах.' },
    { title: 'Места рядом с Polo Annunziata', nb: 'Annunziata', addr: 'Viale Annunziata, 21', lat: 38.2218, lng: 15.5568, price: 380, type: 'shared_room', rooms: 2, beds: 2, area: 70, floor: 1, tf: 3, amen: ['wifi', 'kitchen', 'desk', 'heating'], agency: 1, desc: 'Спальные места в двухместных комнатах в 5 минутах пешком от кампуса Annunziata.' },
    { title: 'Студия рядом с университетом', nb: 'Centro', addr: 'Piazza Salvatore Pugliatti, 3', lat: 38.1896, lng: 15.5516, price: 520, type: 'apartment', rooms: 1, beds: 1, area: 32, floor: 2, tf: 4, amen: ['ac', 'wifi', 'kitchen', 'desk'], agency: 1, desc: 'Компактная студия с кухонным уголком прямо напротив главного здания университета.' },
    { title: 'Светлая квартира на Via Cannizzaro', nb: 'Centro', addr: 'Via Tommaso Cannizzaro, 88', lat: 38.1879, lng: 15.5492, price: 590, type: 'room', rooms: 3, beds: 1, area: 48, floor: 2, tf: 5, amen: ['wifi', 'washer', 'kitchen', 'heating'], agency: 0, desc: 'Тихая улица в центре, три просторные комнаты и большая кухня.' },
    { title: 'Квартира для компании друзей', nb: 'Gazzi', addr: 'Via Santa Cecilia, 45', lat: 38.1712, lng: 15.5573, price: 1150, type: 'apartment', rooms: 3, beds: 1, area: 85, floor: 1, tf: 3, amen: ['ac', 'wifi', 'washer', 'kitchen', 'parking'], agency: 2, desc: 'Аренда квартиры целиком: три спальни, гостиная, два санузла. Рядом Policlinico.' },
    { title: 'Места в двухместных комнатах', nb: 'Provinciale', addr: 'Via Catania, 210', lat: 38.1818, lng: 15.5512, price: 290, type: 'shared_room', rooms: 3, beds: 2, area: 90, floor: 3, tf: 4, amen: ['wifi', 'kitchen', 'washer'], agency: 1, desc: 'Бюджетный вариант для студентов: места в двухместных комнатах, общая кухня.' },
    { title: 'Дом у озера Ganzirri', nb: 'Ganzirri', addr: 'Via Lago Grande, 15', lat: 38.2598, lng: 15.6118, price: 480, type: 'room', rooms: 4, beds: 1, area: 95, floor: 0, tf: 2, amen: ['wifi', 'balcony', 'sea_view', 'parking'], agency: 2, desc: 'Тихий район у озера и пляжа, автобус до центра каждые 15 минут.' },
    { title: 'Комнаты рядом с Policlinico', nb: 'Gazzi', addr: 'Via Consolare Valeria, 64', lat: 38.1752, lng: 15.5536, price: 420, type: 'room', rooms: 3, beds: 1, area: 62, floor: 2, tf: 4, amen: ['ac', 'wifi', 'desk'], agency: 0, desc: 'Идеально для студентов медицинского факультета — до Policlinico 7 минут пешком.' },
    { title: 'Апартаменты на Riviera', nb: 'Riviera Nord', addr: 'Via Consolare Pompea, 410', lat: 38.2241, lng: 15.5783, price: 980, type: 'apartment', rooms: 2, beds: 1, area: 70, floor: 5, tf: 6, amen: ['ac', 'wifi', 'sea_view', 'elevator', 'balcony'], agency: 0, desc: 'Двухкомнатные апартаменты с террасой и видом на пролив.' },
    { title: 'Комната в районе Giostra', nb: 'Giostra', addr: 'Via Palermo, 330', lat: 38.2046, lng: 15.5461, price: 360, type: 'room', rooms: 3, beds: 1, area: 58, floor: 1, tf: 3, amen: ['wifi', 'kitchen', 'heating'], agency: 1, desc: 'Недорогие комнаты, рядом супермаркет и остановка автобуса.' },
    { title: 'Хостел-формат для студентов', nb: 'Camaro', addr: 'Via Camaro Superiore, 12', lat: 38.1847, lng: 15.5412, price: 250, type: 'shared_room', rooms: 3, beds: 3, area: 110, floor: 1, tf: 2, amen: ['wifi', 'kitchen', 'washer', 'desk'], agency: 2, desc: 'Трёхместные комнаты, коворкинг-зона и общая кухня.' },
    { title: 'Квартира у Piazza Cairoli', nb: 'Centro', addr: 'Piazza Cairoli, 9', lat: 38.1898, lng: 15.5561, price: 610, type: 'room', rooms: 5, beds: 1, area: 105, floor: 4, tf: 5, amen: ['ac', 'wifi', 'washer', 'kitchen', 'elevator'], agency: 1, desc: 'Пять комнат в самом центре — магазины, кафе и набережная рядом.' },
    { title: 'Уютная мансарда', nb: 'Provinciale', addr: 'Via La Farina, 150', lat: 38.1838, lng: 15.5539, price: 450, type: 'room', rooms: 2, beds: 1, area: 40, floor: 5, tf: 5, amen: ['wifi'], agency: 0, status: 'archived', desc: 'Объявление в архиве.' },
    { title: 'Новая квартира на Viale San Martino', nb: 'Centro', addr: 'Viale San Martino, 205', lat: 38.1858, lng: 15.5527, price: 640, type: 'room', rooms: 3, beds: 1, area: 64, floor: 3, tf: 6, amen: ['ac', 'wifi', 'elevator', 'kitchen'], agency: 0, status: 'pending_moderation', desc: 'Только что отремонтированная квартира, ожидает модерации.' },
  ];

  const properties: RawProperty[] = S.map((s, i) => {
    const id = uid();
    const roomLetter = (k: number) => `K${k + 1}`;
    const rooms: RawRoom[] = Array.from({ length: s.rooms }, (_, k) => ({
      id: uid(), name: roomLetter(k), areaM2: Math.round(s.area / s.rooms) - 2 + Math.floor(rng() * 4),
      price: s.type === 'room' ? s.price + (k % 2 === 0 ? 0 : -30) : null,
      beds: Array.from({ length: s.beds }, (__, b) => ({ id: uid(), name: String.fromCharCode(65 + b) })),
    }));
    return {
      id, title: s.title, description: s.desc, address: `${s.addr}, Messina`, city: 'Messina', neighborhood: s.nb,
      latitude: s.lat, longitude: s.lng, price: s.price, deposit: s.price * 2, propertyType: s.type,
      areaM2: s.area, floor: s.floor, totalFloors: s.tf, furnished: true, utilitiesIncluded: i % 3 !== 0,
      amenities: s.amen, images: photosFor(i), rooms, agencyId: agencies[s.agency].id,
      showAgencyContacts: s.agency !== 1, status: s.status ?? 'active', minStayMonths: s.type === 'apartment' ? 6 : 3,
      rentalTerms: 'Минимальный срок аренды указан в объявлении. Депозит — две месячные оплаты, возвращается при выезде. Коммунальные услуги ' + (i % 3 !== 0 ? 'включены в стоимость.' : 'оплачиваются отдельно (~60 €/мес).'),
      externalId: s.agency === 0 ? `CP-${1000 + i}` : null,
      createdAt: created(120 - i * 6), updatedAt: created(10 - (i % 10)),
    };
  });

  /* Occupancies — who actually lives where (drives availability & residents' countries). */
  const occupancies: Occupancy[] = [];
  let studentIdx = 0;
  const pattern = [0.5, 0.5, 0.75, 0, 0.67, 1, 0.5, 0.25, 1, 0, 0.67, 0.45, 0.6, 0, 0];
  properties.forEach((p, i) => {
    if (p.status !== 'active') return;
    const beds = p.rooms.flatMap(r => r.beds.map(b => ({ r, b })));
    if (p.propertyType === 'apartment') {
      if (pattern[i] >= 1) {
        const st = students[studentIdx++ % students.length];
        occupancies.push({ id: uid(), userId: st.id, propertyId: p.id, resourceType: 'property', resourceId: p.id, resourceLabel: 'Вся квартира', startDate: addMonths(today, -2), endDate: addMonths(today, 8), status: 'active' });
      }
      return;
    }
    const n = Math.round(beds.length * pattern[i]);
    beds.slice(0, n).forEach(({ r, b }, k) => {
      const st = students[studentIdx++ % students.length];
      const isBed = p.propertyType === 'shared_room';
      occupancies.push({
        id: uid(), userId: st.id, propertyId: p.id,
        resourceType: isBed ? 'bed' : 'room', resourceId: isBed ? b.id : r.id,
        resourceLabel: isBed ? `Комната ${r.name}, место ${b.name}` : `Комната ${r.name}`,
        startDate: addMonths(today, -(k % 4) - 1), endDate: addMonths(today, 6 + (k % 3)), status: 'active',
      });
    });
  });

  const p0 = properties[0], p1 = properties[1], p2 = properties[2];
  const viewings: ViewingRequest[] = [
    { id: uid(), userId: demoStudent.id, propertyId: p1.id, slotId: '', preferredDate: addDays(today, 3), preferredTime: '11:00', status: 'confirmed', operatorId: operator.id, phone: demoStudent.phone, comment: 'Хочу посмотреть комнату K2.', createdAt: created(2) },
    { id: uid(), userId: students[2].id, propertyId: p0.id, slotId: '', preferredDate: addDays(today, 2), preferredTime: '15:00', status: 'pending', operatorId: null, comment: '', createdAt: created(1) },
    { id: uid(), userId: students[11].id, propertyId: p2.id, slotId: '', preferredDate: addDays(today, 4), preferredTime: '10:00', status: 'pending', operatorId: null, comment: 'Можно на английском?', createdAt: created(0) },
    { id: uid(), userId: students[4].id, propertyId: p0.id, slotId: '', preferredDate: addDays(today, -5), preferredTime: '12:00', status: 'completed', operatorId: operator.id, createdAt: created(9) },
  ];
  const freeRoom = p0.rooms[2];
  const rentals: RentalRequest[] = [
    { id: uid(), userId: demoStudent.id, propertyId: p0.id, resourceType: 'room', roomId: freeRoom.id, bedId: null, resourceLabel: `Комната ${freeRoom.name}`, startDate: addMonths(today, 1), endDate: addMonths(today, 10), status: 'under_review', operatorId: operator.id, message: 'Учусь на 2 курсе, ищу жильё на учебный год.', chatId: null, createdAt: created(1) },
    { id: uid(), userId: students[6].id, propertyId: p0.id, resourceType: 'room', roomId: freeRoom.id, bedId: null, resourceLabel: `Комната ${freeRoom.name}`, startDate: addMonths(today, 1), endDate: addMonths(today, 7), status: 'pending', operatorId: null, message: '', chatId: null, createdAt: created(0) },
    { id: uid(), userId: students[13].id, propertyId: p2.id, resourceType: 'bed', roomId: p2.rooms[1].id, bedId: p2.rooms[1].beds[1].id, resourceLabel: `Комната ${p2.rooms[1].name}, место B`, startDate: addDays(today, 20), endDate: addMonths(today, 6), status: 'pending', operatorId: null, createdAt: created(0) },
  ];

  const chatId = uid();
  rentals[0].chatId = chatId;
  const chats: RawChat[] = [
    { id: chatId, title: p0.title, participantIds: [demoStudent.id, operator.id], operatorId: operator.id, relatedRequest: { type: 'rental', id: rentals[0].id, label: `Заявка на аренду · Комната ${freeRoom.name}` }, updatedAt: created(0) },
  ];
  const t = (minAgo: number) => new Date(Date.now() - minAgo * 60000).toISOString();
  const messages: Message[] = [
    { id: uid(), chatId, senderId: demoStudent.id, text: 'Здравствуйте! Подала заявку на комнату K3. Можно ли заехать в начале месяца?', sentAt: t(180), readAt: t(170) },
    { id: uid(), chatId, senderId: operator.id, text: 'Buongiorno, Алина! Да, заселение возможно с 1-го числа. Сейчас проверяю документы.', sentAt: t(165), readAt: t(160) },
    { id: uid(), chatId, senderId: operator.id, text: 'Пришлите, пожалуйста, скан паспорта и Codice Fiscale, если он уже есть.', sentAt: t(164), readAt: null },
  ];

  const notifications: RawNotification[] = [
    { id: uid(), userId: demoStudent.id, title: 'Просмотр подтверждён', body: `${p1.title} — ${addDays(today, 3)} в 11:00`, type: 'success', link: '/bookings', isRead: false, createdAt: created(1) },
    { id: uid(), userId: demoStudent.id, title: 'Новое сообщение', body: 'Оператор Marco ответил в чате', type: 'info', link: '/chat', isRead: false, createdAt: t(164) },
    { id: uid(), userId: operator.id, title: 'Новая заявка на аренду', body: `${p0.title} · Комната ${freeRoom.name}`, type: 'info', link: '/operator', isRead: false, createdAt: created(0) },
    { id: uid(), userId: admin.id, title: 'Объявление на модерации', body: properties[14].title, type: 'warning', link: '/admin', isRead: false, createdAt: created(0) },
    { id: uid(), userId: admin.id, title: 'Новое агентство', body: 'Messina Rent Point ожидает проверки', type: 'warning', link: '/admin', isRead: false, createdAt: created(3) },
  ];

  const integrations: Integration[] = [
    { id: uid(), agencyId: agencies[0].id, agencyName: agencies[0].name, kind: 'rest_api', endpoint: 'https://api.casapeloro.it/v2/listings', status: 'active', lastSyncAt: t(55), lastSyncStatus: 'success' },
    { id: uid(), agencyId: agencies[1].id, agencyName: agencies[1].name, kind: 'csv', endpoint: 'sftp://feeds.strettohomes.it/export.csv', status: 'error', lastSyncAt: t(60 * 26), lastSyncStatus: 'failed' },
  ];
  const syncLogs: SyncLog[] = [
    { id: uid(), integrationId: integrations[0].id, startedAt: t(56), finishedAt: t(55), status: 'success', created: 0, updated: 3, archived: 0, message: 'Обновлены цены у 3 объектов' },
    { id: uid(), integrationId: integrations[1].id, startedAt: t(60 * 26 + 1), finishedAt: t(60 * 26), status: 'failed', created: 0, updated: 0, archived: 0, message: 'Источник недоступен (timeout). Существующие данные сохранены.' },
  ];

  const auditLogs: AuditLog[] = [
    { id: uid(), actor: 'admin@domik.it', action: 'agency.approved', target: 'Agenzia Faro', createdAt: created(190) },
    { id: uid(), actor: 'marco.rossi@domik.it', action: 'viewing.confirmed', target: p1.title, createdAt: created(2) },
    { id: uid(), actor: 'giulia@casapeloro.it', action: 'property.created', target: properties[14].title, createdAt: created(0) },
  ];

  return {
    version: DB_VERSION,
    users: [demoStudent, operator, operator2, admin, agencyUser, ...students],
    agencies, neighborhoods, properties, manualOccupied: [], slots: [], slotsInitialized: [],
    viewings, rentals, reservations: [], occupancies, chats, messages, notifications,
    auditLogs, integrations, syncLogs, contactMessages: [],
  };
}

/* ---------- persistence ---------- */
let db: MockDb | null = null;

export function getDb(): MockDb {
  if (db) return db;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.version === DB_VERSION) db = parsed;
    }
  } catch { /* storage unavailable */ }
  if (!db) { db = seed(); saveDb(); }
  rng = Math.random;
  return db;
}

export function saveDb(): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch { /* ignore */ }
}

export function resetDb(): void {
  db = seed();
  rng = Math.random;
  saveDb();
}

/* ---------- lookups ---------- */
export function userShort(id: string | null | undefined): UserShort | undefined {
  const u = getDb().users.find(x => x.id === id);
  return u ? { id: u.id, firstName: u.firstName, lastName: u.lastName, email: u.email, nationality: u.nationality, role: u.role } : undefined;
}

export function propertyShort(id: string): PropertyShort | undefined {
  const p = getDb().properties.find(x => x.id === id);
  return p ? { id: p.id, title: p.title, image: p.images[0] ?? '', price: p.price, address: p.address } : undefined;
}

/* ---------- availability engine ---------- */
interface Booking { resourceId: string; startDate: string; endDate: string; userId: string; source: string }

function activeBookings(d: MockDb, excludeReservationId?: string): Booking[] {
  const res = d.reservations
    .filter(r => r.status === 'confirmed' && r.id !== excludeReservationId)
    .map(r => ({ resourceId: r.resourceId, startDate: r.startDate, endDate: r.endDate, userId: r.userId, source: r.id }));
  const occ = d.occupancies
    .filter(o => (o.status === 'active' || o.status === 'scheduled') && (!excludeReservationId || o.reservationId !== excludeReservationId))
    .map(o => ({ resourceId: o.resourceId, startDate: o.startDate, endDate: o.endDate, userId: o.userId, source: o.id }));
  return [...res, ...occ];
}

/** All ids that conflict with booking `resourceId` (ancestors + itself + descendants). */
function resourceTree(p: RawProperty, type: ResourceType, resourceId: string): { ids: Set<string>; bedIds: string[] } | null {
  if (type === 'property') {
    if (resourceId !== p.id) return null;
    const bedIds = p.rooms.flatMap(r => r.beds.map(b => b.id));
    return { ids: new Set([p.id, ...p.rooms.map(r => r.id), ...bedIds]), bedIds };
  }
  if (type === 'room') {
    const r = p.rooms.find(x => x.id === resourceId);
    if (!r) return null;
    const bedIds = r.beds.map(b => b.id);
    return { ids: new Set([p.id, r.id, ...bedIds]), bedIds };
  }
  for (const r of p.rooms) {
    const b = r.beds.find(x => x.id === resourceId);
    if (b) return { ids: new Set([p.id, r.id, b.id]), bedIds: [b.id] };
  }
  return null;
}

export function resourceLabel(p: RawProperty, type: ResourceType, resourceId: string): string {
  if (type === 'property') return 'Вся квартира';
  for (const r of p.rooms) {
    if (type === 'room' && r.id === resourceId) return `Комната ${r.name}`;
    const b = r.beds.find(x => x.id === resourceId);
    if (type === 'bed' && b) return `Комната ${r.name}, место ${b.name}`;
  }
  return '—';
}

export function isResourceValid(p: RawProperty, type: ResourceType, resourceId: string): boolean {
  return resourceTree(p, type, resourceId) !== null;
}

/** §5.4 — true if the resource (or any parent/child) is booked in [from, to]. */
export function hasConflict(p: RawProperty, type: ResourceType, resourceId: string, from: string, to: string, excludeReservationId?: string): boolean {
  const d = getDb();
  const tree = resourceTree(p, type, resourceId);
  if (!tree) return true;
  if (tree.bedIds.some(id => d.manualOccupied.includes(id))) return true;
  return activeBookings(d, excludeReservationId).some(b => tree.ids.has(b.resourceId) && rangesOverlap(b.startDate, b.endDate, from, to));
}

function isBedBusy(bookings: Booking[], manual: string[], p: RawProperty, r: RawRoom, bedId: string, from: string, to: string): boolean {
  if (manual.includes(bedId)) return true;
  return bookings.some(b => (b.resourceId === p.id || b.resourceId === r.id || b.resourceId === bedId) && rangesOverlap(b.startDate, b.endDate, from, to));
}

export function computeProperty(p: RawProperty, from = todayIso(), to = from): Property {
  const d = getDb();
  const bookings = activeBookings(d);
  const rooms: Room[] = p.rooms.map(r => {
    const beds: Bed[] = r.beds.map(b => ({ id: b.id, roomId: r.id, name: b.name, isOccupied: isBedBusy(bookings, d.manualOccupied, p, r, b.id, from, to) }));
    const free = beds.filter(b => !b.isOccupied).length;
    return { id: r.id, propertyId: p.id, name: r.name, areaM2: r.areaM2, price: r.price, beds, availableBeds: free, isOccupied: free === 0 };
  });
  const totalBeds = rooms.reduce((s, r) => s + r.beds.length, 0);
  const availableBeds = rooms.reduce((s, r) => s + r.availableBeds, 0);
  const roomFree = (r: Room) => (p.propertyType === 'shared_room' ? r.availableBeds > 0 : r.availableBeds === r.beds.length);
  let availableRooms = rooms.filter(roomFree).length;
  if (p.propertyType === 'apartment' && availableBeds < totalBeds) availableRooms = 0;

  let availability: AvailabilityLevel;
  if (p.status !== 'active') availability = 'inactive';
  else if (availableBeds === 0 || (p.propertyType === 'apartment' && availableRooms === 0)) availability = 'full';
  else if (availableBeds / Math.max(totalBeds, 1) < 0.5) availability = 'limited';
  else availability = 'available';

  // Residents' countries (aggregated, no personal data)
  const today = todayIso();
  const ids = new Set([p.id, ...p.rooms.map(r => r.id), ...p.rooms.flatMap(r => r.beds.map(b => b.id))]);
  const counts = new Map<string, number>();
  d.occupancies
    .filter(o => o.status === 'active' && ids.has(o.resourceId) && rangesOverlap(o.startDate, o.endDate, today, today))
    .forEach(o => {
      const c = d.users.find(u => u.id === o.userId)?.nationality;
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    });
  const residentsByCountry: CountryCount[] = [...counts.entries()].map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);

  const ag = d.agencies.find(a => a.id === p.agencyId)!;
  const { agencyId: _a, rooms: _r, ...rest } = p;
  return {
    ...rest,
    rooms,
    totalRooms: rooms.length,
    totalBeds,
    availableRooms,
    availableBeds,
    availability,
    residentsByCountry,
    agency: { id: ag.id, name: ag.name, mode: ag.mode, phone: ag.phone, email: ag.email, website: ag.website, officeAddress: ag.officeAddress },
  };
}

/* ---------- viewing slots (lazy generation) ---------- */
const SLOT_TIMES = ['10:00', '11:00', '12:00', '15:00', '16:00', '17:00'];

export function ensureSlots(propertyId: string): void {
  const d = getDb();
  if (d.slotsInitialized.includes(propertyId)) return;
  const today = todayIso();
  for (let i = 1; i <= 45; i++) {
    const date = addDays(today, i);
    const dow = new Date(date + 'T12:00:00').getDay();
    if (dow === 0) continue;
    const times = dow === 6 ? SLOT_TIMES.slice(0, 3) : SLOT_TIMES;
    times.forEach(time => {
      const [h, m] = time.split(':').map(Number);
      const booked = Math.random() < 0.18 ? 1 : 0;
      d.slots.push({ id: uid(), propertyId, date, startTime: time, endTime: `${String(h).padStart(2, '0')}:${String(m + 30).padStart(2, '0')}`, capacity: 1, booked, isAvailable: booked < 1 });
    });
  }
  d.slotsInitialized.push(propertyId);
  saveDb();
}

/* ---------- side effects ---------- */
export function notify(userId: string, title: string, body: string, type: AppNotification['type'] = 'info', link?: string): void {
  getDb().notifications.unshift({ id: uid(), userId, title, body, type, link, isRead: false, createdAt: nowIso() });
  setTimeout(() => mockEvents.next({ type: 'notification', userId }), 0);
}

export function notifyRole(role: User['role'], title: string, body: string, type: AppNotification['type'] = 'info', link?: string): void {
  getDb().users.filter(u => u.role === role).forEach(u => notify(u.id, title, body, type, link));
}

export function audit(actorId: string | undefined, action: string, target: string): void {
  const actor = getDb().users.find(u => u.id === actorId)?.email ?? 'system';
  getDb().auditLogs.unshift({ id: uid(), actor, action, target, createdAt: nowIso() });
}

export function pickOperatorReply(): string {
  return pick([
    'Спасибо за сообщение! Проверю информацию и вернусь с ответом в течение часа.',
    'Получил, спасибо. Уточню у агентства и напишу вам.',
    'Отлично, передал данные в работу. Если будут вопросы — пишите сюда.',
    'Grazie! Да, это возможно. Давайте согласуем детали.',
  ]);
}
