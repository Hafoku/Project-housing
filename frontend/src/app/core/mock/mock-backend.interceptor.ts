/* eslint-disable @typescript-eslint/no-explicit-any */
import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, delay, dematerialize, materialize, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminStats, Agency, Chat, Occupancy, Paginated, PropertyMapItem, PropertyPayload, RentalRequest,
  Reservation, ResourceType, Role, User, ViewingRequest,
} from '../models';
import { rangesOverlap, todayIso } from '../utils/dates';
import {
  MockDb, RawProperty, audit, computeProperty, ensureSlots, getDb, hasConflict, isResourceValid, mockEvents,
  notify, notifyRole, nowIso, pickOperatorReply, propertyShort, resetDb, resourceLabel, saveDb, uid, userShort,
} from './mock-db';

interface Ctx {
  req: HttpRequest<any>;
  params: string[];
  query: URLSearchParams;
  body: any;
  me: User | undefined;
  db: MockDb;
}
type Handler = (c: Ctx) => any;

class ApiError {
  constructor(public status: number, public detail: string | Record<string, string[]>) {}
}
const fail = (status: number, detail: ApiError['detail']): never => { throw new ApiError(status, detail); };
const requireAuth = (c: Ctx): User => c.me ?? fail(401, 'Требуется авторизация.');
const requireRole = (c: Ctx, ...roles: Role[]): User => {
  const u = requireAuth(c);
  if (!roles.includes(u.role)) fail(403, 'Недостаточно прав для выполнения действия.');
  return u;
};
const isStaff = (u?: User) => u?.role === 'operator' || u?.role === 'admin';

function paginate<T>(items: T[], q: URLSearchParams): Paginated<T> {
  const page = Math.max(1, Number(q.get('page') ?? 1));
  const size = Math.max(1, Number(q.get('page_size') ?? 12));
  const start = (page - 1) * size;
  return {
    count: items.length,
    next: start + size < items.length ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: items.slice(start, start + size),
  };
}

function findProperty(c: Ctx, id: string): RawProperty {
  return c.db.properties.find(p => p.id === id) ?? fail(404, 'Объект не найден.');
}

function canManageProperty(me: User | undefined, p: RawProperty): boolean {
  if (!me) return false;
  if (me.role === 'admin') return true;
  return me.role === 'agency' && me.agencyId === p.agencyId;
}

function expandViewing(v: ViewingRequest): ViewingRequest { return { ...v, user: userShort(v.userId), property: propertyShort(v.propertyId) }; }
function expandRental(r: RentalRequest): RentalRequest { return { ...r, user: userShort(r.userId), property: propertyShort(r.propertyId) }; }
function expandReservation(r: Reservation): Reservation { return { ...r, user: userShort(r.userId), property: propertyShort(r.propertyId) }; }
function expandOccupancy(o: Occupancy): Occupancy { return { ...o, user: userShort(o.userId), property: propertyShort(o.propertyId) }; }

function expandChat(c: Ctx, raw: MockDb['chats'][number]): Chat {
  const msgs = c.db.messages.filter(m => m.chatId === raw.id);
  return {
    id: raw.id, title: raw.title, operatorId: raw.operatorId, relatedRequest: raw.relatedRequest, updatedAt: raw.updatedAt,
    participants: raw.participantIds.map(id => userShort(id)!).filter(Boolean),
    lastMessage: msgs[msgs.length - 1] ?? null,
    unreadCount: msgs.filter(m => m.senderId !== c.me?.id && !m.readAt).length,
  };
}

function applyPropertyPayload(p: RawProperty, body: Partial<PropertyPayload>): void {
  const keys: (keyof PropertyPayload)[] = ['title', 'description', 'address', 'neighborhood', 'latitude', 'longitude', 'price', 'deposit',
    'propertyType', 'areaM2', 'floor', 'totalFloors', 'furnished', 'utilitiesIncluded', 'amenities', 'images', 'minStayMonths', 'rentalTerms', 'showAgencyContacts'];
  keys.forEach(k => { if (body[k] !== undefined) (p as any)[k] = body[k]; });
  if (body.rooms) {
    p.rooms = body.rooms.map(r => ({
      id: r.id ?? uid(), name: r.name, areaM2: r.areaM2 ?? null, price: r.price ?? null,
      beds: (r.beds?.length ? r.beds : [{ name: 'A' }]).map(b => ({ id: b.id ?? uid(), name: b.name })),
    }));
  }
  p.updatedAt = nowIso();
}

function validateProperty(body: Partial<PropertyPayload>, partial: boolean): void {
  const errors: Record<string, string[]> = {};
  const req = (k: keyof PropertyPayload) => { if (!partial && (body[k] === undefined || body[k] === '')) errors[k] = ['Обязательное поле.']; };
  (['title', 'address', 'neighborhood', 'price', 'propertyType', 'latitude', 'longitude'] as const).forEach(req);
  if (body.price !== undefined && !(Number(body.price) > 0)) errors['price'] = ['Цена должна быть больше нуля.'];
  if (body.latitude !== undefined && (body.latitude < 38.0 || body.latitude > 38.35)) errors['latitude'] = ['Координаты вне Мессины.'];
  if (body.rooms && body.rooms.length === 0) errors['rooms'] = ['Добавьте хотя бы одну комнату.'];
  if (Object.keys(errors).length) fail(400, errors);
}

/* ======================= ROUTES ======================= */
const routes: [string, RegExp, Handler][] = [
  /* ---- auth ---- */
  ['POST', /^\/auth\/google\/$/, c => {
    const credential: string = c.body?.credential ?? '';
    let user: User | undefined;
    if (credential.startsWith('demo:')) {
      const role = credential.slice(5) as Role;
      const preferred: Record<Role, string> = { student: 'alina.seitova@studenti.unime.it', operator: 'marco.rossi@domik.it', admin: 'admin@domik.it', agency: 'giulia@casapeloro.it' };
      user = c.db.users.find(u => u.email === preferred[role]);
    } else {
      fail(400, 'Mock-режим: используйте демо-вход.');
    }
    if (!user || !user.isActive) fail(403, 'Аккаунт заблокирован.');
    audit(user!.id, 'auth.login', user!.email);
    return { access: `mock.${user!.id}`, user };
  }],
  ['POST', /^\/auth\/logout\/$/, () => ({})],

  /* ---- users ---- */
  ['GET', /^\/users\/me\/$/, c => requireAuth(c)],
  ['PATCH', /^\/users\/me\/$/, c => {
    const me = requireAuth(c);
    const errors: Record<string, string[]> = {};
    if (c.body.firstName !== undefined && !String(c.body.firstName).trim()) errors['firstName'] = ['Обязательное поле.'];
    if (c.body.phone && !/^\+?[0-9 ()-]{7,20}$/.test(c.body.phone)) errors['phone'] = ['Некорректный номер телефона.'];
    if (Object.keys(errors).length) fail(400, errors);
    (['firstName', 'lastName', 'phone', 'university', 'nationality'] as const).forEach(k => { if (c.body[k] !== undefined) (me as any)[k] = c.body[k]; });
    return me;
  }],
  ['GET', /^\/users\/me\/export\/$/, c => {
    const me = requireAuth(c);
    return {
      profile: me,
      viewings: c.db.viewings.filter(v => v.userId === me.id),
      rentals: c.db.rentals.filter(r => r.userId === me.id),
      reservations: c.db.reservations.filter(r => r.userId === me.id),
      messages: c.db.messages.filter(m => m.senderId === me.id),
      exportedAt: nowIso(),
    };
  }],
  ['DELETE', /^\/users\/me\/$/, c => {
    const me = requireAuth(c);
    // GDPR: anonymise instead of hard delete to keep booking history consistent
    Object.assign(me, { firstName: 'Удалённый', lastName: 'пользователь', email: `deleted-${me.id.slice(0, 8)}@anon`, phone: '', university: '', isActive: false });
    audit(me.id, 'user.anonymized', me.id);
    return null;
  }],
  ['GET', /^\/operators\/$/, c => { requireRole(c, 'operator', 'admin'); return c.db.users.filter(u => u.role === 'operator' && u.isActive).map(u => userShort(u.id)); }],

  /* ---- reference ---- */
  ['GET', /^\/neighborhoods\/$/, c => c.db.neighborhoods],

  /* ---- properties ---- */
  ['GET', /^\/properties\/map\/$/, c => {
    const q = c.query;
    const raw = c.db.properties.filter(p => p.status === 'active' || p.status === 'unavailable' || p.status === 'archived');
    const list = filterProperties(raw.map(p => computeProperty(p)), q, true);
    return list.map((p): PropertyMapItem => ({
      id: p.id, title: p.title, latitude: p.latitude, longitude: p.longitude, price: p.price, propertyType: p.propertyType,
      neighborhood: p.neighborhood, availableRooms: p.availableRooms, totalRooms: p.totalRooms, availableBeds: p.availableBeds,
      totalBeds: p.totalBeds, availability: p.availability, image: p.images[0] ?? '',
    }));
  }],
  ['GET', /^\/properties\/$/, c => {
    const q = c.query;
    let raw = c.db.properties;
    if (q.get('mine') === 'true') {
      const me = requireRole(c, 'agency', 'admin');
      raw = me.role === 'admin' ? raw : raw.filter(p => p.agencyId === me.agencyId);
    } else if (q.get('status')) {
      requireRole(c, 'admin', 'operator');
      raw = raw.filter(p => p.status === q.get('status'));
    } else {
      raw = raw.filter(p => p.status === 'active');
    }
    const from = q.get('available_from') || todayIso();
    const to = q.get('available_to') || from;
    const list = filterProperties(raw.map(p => computeProperty(p, from, to)), q, q.get('mine') === 'true' || !!q.get('status'));
    return paginate(list, q);
  }],
  ['GET', /^\/properties\/([\w-]+)\/availability\/$/, c => {
    const p = findProperty(c, c.params[0]);
    ensureSlots(p.id);
    const from = c.query.get('from') || todayIso();
    const to = c.query.get('to') || from;
    const computed = computeProperty(p, from, to);
    const slots = c.db.slots
      .filter(s => s.propertyId === p.id && s.date >= todayIso())
      .map(s => ({ ...s, isAvailable: s.booked < s.capacity }))
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
    return { from, to, availableRooms: computed.availableRooms, availableBeds: computed.availableBeds, rooms: computed.rooms, slots };
  }],
  ['GET', /^\/properties\/([\w-]+)\/$/, c => {
    const p = findProperty(c, c.params[0]);
    const publicStatus = ['active', 'unavailable', 'archived'].includes(p.status);
    if (!publicStatus && !canManageProperty(c.me, p) && !isStaff(c.me)) fail(404, 'Объект не найден.');
    return computeProperty(p);
  }],
  ['POST', /^\/properties\/$/, c => {
    const me = requireRole(c, 'agency', 'admin');
    const body = c.body as PropertyPayload;
    validateProperty(body, false);
    let agencyId = me.agencyId ?? body.agencyId;
    if (me.role === 'agency') {
      const ag = c.db.agencies.find(a => a.id === me.agencyId);
      if (!ag || ag.status !== 'approved') fail(403, 'Агентство ещё не прошло проверку.');
      if (ag!.mode !== 'managed') fail(403, 'Агентство в режиме «Только контакты» не может размещать объявления.');
    }
    agencyId = agencyId ?? c.db.agencies[0].id;
    const p: RawProperty = {
      id: uid(), city: 'Messina', status: me.role === 'admin' ? 'active' : 'pending_moderation', agencyId,
      createdAt: nowIso(), updatedAt: nowIso(), externalId: null, rooms: [], images: [], amenities: [],
    } as unknown as RawProperty;
    applyPropertyPayload(p, body);
    c.db.properties.unshift(p);
    audit(me.id, 'property.created', p.title);
    if (p.status === 'pending_moderation') notifyRole('admin', 'Объявление на модерации', p.title, 'warning', '/admin');
    return computeProperty(p);
  }],
  ['PATCH', /^\/properties\/([\w-]+)\/beds\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const p = findProperty(c, c.params[0]);
    if (!canManageProperty(me, p) && !isStaff(me)) fail(403, 'Можно изменять только собственные объекты.');
    const bedId = c.params[1];
    if (!p.rooms.some(r => r.beds.some(b => b.id === bedId))) fail(404, 'Место не найдено.');
    const set = new Set(c.db.manualOccupied);
    if (c.body.isOccupied) set.add(bedId); else set.delete(bedId);
    c.db.manualOccupied = [...set];
    audit(me.id, c.body.isOccupied ? 'availability.bed_blocked' : 'availability.bed_released', p.title);
    return computeProperty(p);
  }],
  ['PATCH', /^\/properties\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const p = findProperty(c, c.params[0]);
    if (!canManageProperty(me, p)) fail(403, 'Можно изменять только собственные объекты.');
    validateProperty(c.body, true);
    if (c.body.status) {
      const allowedForAgency = ['archived', 'unavailable', 'pending_moderation'];
      if (me.role !== 'admin' && !allowedForAgency.includes(c.body.status)) fail(403, 'Публикация возможна только после модерации.');
      if (me.role !== 'admin' && c.body.status === 'pending_moderation' && p.status === 'active') fail(400, 'Объект уже опубликован.');
      p.status = c.body.status;
    }
    applyPropertyPayload(p, c.body);
    audit(me.id, c.body.status ? `property.${c.body.status}` : 'property.updated', p.title);
    return computeProperty(p);
  }],
  ['POST', /^\/properties\/([\w-]+)\/moderate\/$/, c => {
    const me = requireRole(c, 'admin');
    const p = findProperty(c, c.params[0]);
    const approve = c.body.decision === 'approve';
    p.status = approve ? 'active' : 'rejected';
    p.updatedAt = nowIso();
    audit(me.id, approve ? 'property.approved' : 'property.rejected', p.title);
    c.db.users.filter(u => u.role === 'agency' && u.agencyId === p.agencyId)
      .forEach(u => notify(u.id, approve ? 'Объявление опубликовано' : 'Объявление отклонено', approve ? p.title : `${p.title}: ${c.body.reason || 'не соответствует правилам'}`, approve ? 'success' : 'warning', '/agency'));
    return computeProperty(p);
  }],

  /* ---- viewing slots ---- */
  ['GET', /^\/viewing-slots\/$/, c => {
    requireRole(c, 'operator', 'admin');
    const pid = c.query.get('property');
    if (pid) ensureSlots(pid);
    const date = c.query.get('date');
    return c.db.slots.filter(s => (!pid || s.propertyId === pid) && (!date || s.date === date)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }],
  ['POST', /^\/viewing-slots\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const { propertyId, date, startTime, endTime, capacity } = c.body;
    if (!propertyId || !date || !startTime || !endTime) fail(400, 'Заполните все поля слота.');
    if (endTime <= startTime) fail(400, { endTime: ['Время окончания должно быть позже начала.'] });
    if (date < todayIso()) fail(400, { date: ['Дата в прошлом.'] });
    ensureSlots(propertyId);
    const overlap = c.db.slots.some(s => s.propertyId === propertyId && s.date === date && s.startTime < endTime && startTime < s.endTime);
    if (overlap) fail(409, 'Слот пересекается с существующим.');
    const slot = { id: uid(), propertyId, date, startTime, endTime, capacity: Math.max(1, Number(capacity) || 1), booked: 0, isAvailable: true };
    c.db.slots.push(slot);
    audit(me.id, 'slot.created', `${date} ${startTime}`);
    return slot;
  }],
  ['DELETE', /^\/viewing-slots\/([\w-]+)\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const s = c.db.slots.find(x => x.id === c.params[0]) ?? fail(404, 'Слот не найден.');
    if (s.booked > 0) fail(409, 'На слот уже есть запись — сначала отмените её.');
    c.db.slots = c.db.slots.filter(x => x.id !== s.id);
    audit(me.id, 'slot.deleted', `${s.date} ${s.startTime}`);
    return null;
  }],

  /* ---- viewings ---- */
  ['GET', /^\/viewings\/$/, c => {
    const me = requireAuth(c);
    const list = isStaff(me) ? c.db.viewings : c.db.viewings.filter(v => v.userId === me.id);
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(expandViewing);
  }],
  ['POST', /^\/viewings\/$/, c => {
    const me = requireAuth(c);
    const p = findProperty(c, c.body.propertyId);
    if (p.status !== 'active') fail(400, 'Объект недоступен для просмотра.');
    const slot = c.db.slots.find(s => s.id === c.body.slotId && s.propertyId === p.id) ?? fail(400, { slotId: ['Выберите доступное время.'] });
    if (slot!.booked >= slot!.capacity) fail(409, 'Это время уже занято. Выберите другой слот.');
    if (c.db.viewings.some(v => v.userId === me.id && v.propertyId === p.id && (v.status === 'pending' || v.status === 'confirmed'))) {
      fail(409, 'У вас уже есть активная запись на просмотр этого объекта.');
    }
    slot!.booked += 1;
    const v: ViewingRequest = {
      id: uid(), userId: me.id, propertyId: p.id, slotId: slot!.id, preferredDate: slot!.date, preferredTime: slot!.startTime,
      status: 'pending', operatorId: null, phone: c.body.phone, comment: c.body.comment ?? '', createdAt: nowIso(),
    };
    c.db.viewings.unshift(v);
    notifyRole('operator', 'Новая запись на просмотр', `${p.title} · ${v.preferredDate} ${v.preferredTime}`, 'info', '/operator');
    audit(me.id, 'viewing.created', p.title);
    return expandViewing(v);
  }],
  ['PATCH', /^\/viewings\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const v = c.db.viewings.find(x => x.id === c.params[0]) ?? fail(404, 'Заявка не найдена.');
    const status = c.body.status as ViewingRequest['status'];
    if (!isStaff(me)) {
      if (v!.userId !== me.id) fail(403, 'Нет доступа к заявке.');
      if (status !== 'cancelled') fail(403, 'Студент может только отменить заявку.');
    }
    if (['cancelled', 'rejected', 'completed'].includes(v!.status)) fail(400, 'Заявка уже закрыта.');
    if (status === 'cancelled' || status === 'rejected') {
      const slot = c.db.slots.find(s => s.id === v!.slotId);
      if (slot) slot.booked = Math.max(0, slot.booked - 1);
    }
    v!.status = status;
    if (isStaff(me)) v!.operatorId = me.id;
    const p = propertyShort(v!.propertyId);
    if (isStaff(me)) {
      const msg = { confirmed: 'Просмотр подтверждён', rejected: 'Просмотр отклонён', completed: 'Просмотр завершён', cancelled: 'Просмотр отменён', pending: '' }[status];
      notify(v!.userId, msg, `${p?.title} · ${v!.preferredDate} ${v!.preferredTime}`, status === 'confirmed' ? 'success' : 'info', '/bookings');
    }
    audit(me.id, `viewing.${status}`, p?.title ?? '');
    return expandViewing(v!);
  }],

  /* ---- rentals ---- */
  ['GET', /^\/rentals\/$/, c => {
    const me = requireAuth(c);
    const list = isStaff(me) ? c.db.rentals : c.db.rentals.filter(r => r.userId === me.id);
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(expandRental);
  }],
  ['POST', /^\/rentals\/$/, c => {
    const me = requireAuth(c);
    const { propertyId, resourceType, resourceId, startDate, endDate, message } = c.body as { propertyId: string; resourceType: ResourceType; resourceId: string; startDate: string; endDate: string; message?: string };
    const p = findProperty(c, propertyId);
    if (p.status !== 'active') fail(400, 'Объект недоступен для аренды.');
    const errors: Record<string, string[]> = {};
    if (!startDate) errors['startDate'] = ['Укажите дату начала.'];
    if (!endDate) errors['endDate'] = ['Укажите дату окончания.'];
    if (startDate && startDate < todayIso()) errors['startDate'] = ['Дата начала не может быть в прошлом.'];
    if (startDate && endDate && endDate <= startDate) errors['endDate'] = ['Дата окончания должна быть позже даты начала.'];
    const allowed: Record<RawProperty['propertyType'], ResourceType> = { apartment: 'property', room: 'room', shared_room: 'bed' };
    if (resourceType !== allowed[p.propertyType]) errors['resourceType'] = ['Этот тип аренды недоступен для объекта.'];
    if (!isResourceValid(p, resourceType, resourceId)) errors['resourceId'] = ['Выберите комнату или место.'];
    if (Object.keys(errors).length) fail(400, errors);
    // §5.4 — check availability before creating the request
    if (hasConflict(p, resourceType, resourceId, startDate, endDate)) fail(409, 'Выбранный ресурс занят на указанный период.');
    if (c.db.rentals.some(r => r.userId === me.id && rid(r) === resourceId && ['pending', 'under_review'].includes(r.status))) {
      fail(409, 'У вас уже есть активная заявка на этот ресурс.');
    }
    const label = resourceLabel(p, resourceType, resourceId);
    const r: RentalRequest = {
      id: uid(), userId: me.id, propertyId: p.id, resourceType,
      roomId: resourceType === 'room' ? resourceId : resourceType === 'bed' ? p.rooms.find(rm => rm.beds.some(b => b.id === resourceId))?.id : null,
      bedId: resourceType === 'bed' ? resourceId : null,
      resourceLabel: label, startDate, endDate, status: 'pending', operatorId: null, message: message ?? '', chatId: null, createdAt: nowIso(),
    };
    // chat bound to the request (§7)
    const chatId = uid();
    c.db.chats.unshift({ id: chatId, title: p.title, participantIds: [me.id], operatorId: null, relatedRequest: { type: 'rental', id: r.id, label: `Заявка на аренду · ${label}` }, updatedAt: nowIso() });
    if (message) c.db.messages.push({ id: uid(), chatId, senderId: me.id, text: message, sentAt: nowIso(), readAt: null });
    r.chatId = chatId;
    c.db.rentals.unshift(r);
    notifyRole('operator', 'Новая заявка на аренду', `${p.title} · ${label}`, 'info', '/operator');
    audit(me.id, 'rental.created', `${p.title} · ${label}`);
    return expandRental(r);
  }],
  ['PATCH', /^\/rentals\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const r = c.db.rentals.find(x => x.id === c.params[0]) ?? fail(404, 'Заявка не найдена.');
    const status = c.body.status as RentalRequest['status'];
    if (!isStaff(me)) {
      if (r!.userId !== me.id) fail(403, 'Нет доступа к заявке.');
      if (status !== 'cancelled') fail(403, 'Студент может только отменить заявку.');
    }
    if (['approved', 'rejected', 'cancelled'].includes(r!.status)) fail(400, 'Заявка уже закрыта.');
    const p = findProperty(c, r!.propertyId);
    if (status === 'approved') {
      // §5.4 — re-check right before confirmation (in Django: transaction.atomic + select_for_update)
      if (hasConflict(p, r!.resourceType, rid(r!), r!.startDate, r!.endDate)) {
        fail(409, 'Невозможно подтвердить: ресурс уже забронирован на пересекающиеся даты.');
      }
      const res: Reservation = {
        id: uid(), rentalRequestId: r!.id, userId: r!.userId, propertyId: p.id, resourceType: r!.resourceType,
        resourceId: rid(r!), resourceLabel: r!.resourceLabel, startDate: r!.startDate, endDate: r!.endDate,
        status: 'confirmed', createdAt: nowIso(),
      };
      c.db.reservations.unshift(res);
      // auto-reject other open requests that now conflict
      c.db.rentals.filter(o => o.id !== r!.id && o.propertyId === p.id && ['pending', 'under_review'].includes(o.status)
        && hasConflict(p, o.resourceType, rid(o), o.startDate, o.endDate))
        .forEach(o => { o.status = 'rejected'; notify(o.userId, 'Заявка отклонена', `${p.title} · ${o.resourceLabel}: ресурс уже забронирован.`, 'warning', '/bookings'); });
    }
    r!.status = status;
    if (isStaff(me)) {
      r!.operatorId = me.id;
      const chat = c.db.chats.find(ch => ch.id === r!.chatId);
      if (chat && !chat.participantIds.includes(me.id)) { chat.participantIds.push(me.id); chat.operatorId = chat.operatorId ?? me.id; }
      const title = { approved: 'Аренда одобрена', rejected: 'Заявка отклонена', under_review: 'Заявка на рассмотрении', cancelled: 'Заявка отменена', pending: '' }[status];
      notify(r!.userId, title, `${p.title} · ${r!.resourceLabel}`, status === 'approved' ? 'success' : 'info', '/bookings');
    }
    audit(me.id, `rental.${status}`, `${p.title} · ${r!.resourceLabel}`);
    return expandRental(r!);
  }],

  /* ---- reservations ---- */
  ['GET', /^\/reservations\/$/, c => {
    const me = requireAuth(c);
    const list = isStaff(me) ? c.db.reservations : c.db.reservations.filter(r => r.userId === me.id);
    return list.map(expandReservation);
  }],
  ['POST', /^\/reservations\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const { propertyId, resourceType, resourceId, startDate, endDate, userId } = c.body;
    const p = findProperty(c, propertyId);
    if (!isResourceValid(p, resourceType, resourceId)) fail(400, 'Некорректный ресурс.');
    if (hasConflict(p, resourceType, resourceId, startDate, endDate)) fail(409, 'Ресурс уже забронирован на эти даты.');
    const res: Reservation = { id: uid(), userId, propertyId, resourceType, resourceId, resourceLabel: resourceLabel(p, resourceType, resourceId), startDate, endDate, status: 'confirmed', createdAt: nowIso() };
    c.db.reservations.unshift(res);
    audit(me.id, 'reservation.created', p.title);
    return expandReservation(res);
  }],
  ['PATCH', /^\/reservations\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const r = c.db.reservations.find(x => x.id === c.params[0]) ?? fail(404, 'Резервация не найдена.');
    const status = c.body.status as Reservation['status'];
    if (!isStaff(me) && (r!.userId !== me.id || status !== 'cancelled')) fail(403, 'Недостаточно прав.');
    if (status === 'confirmed' && r!.status !== 'confirmed') {
      const p = findProperty(c, r!.propertyId);
      if (hasConflict(p, r!.resourceType, r!.resourceId, r!.startDate, r!.endDate, r!.id)) fail(409, 'Ресурс уже забронирован на эти даты.');
    }
    r!.status = status;
    if (status === 'cancelled') {
      // release the resource automatically (§5.4)
      c.db.occupancies.filter(o => o.reservationId === r!.id && o.status !== 'completed').forEach(o => (o.status = 'cancelled'));
      notify(r!.userId, 'Резервация отменена', `${propertyShort(r!.propertyId)?.title} · ${r!.resourceLabel}`, 'warning', '/bookings');
    }
    audit(me.id, `reservation.${status}`, r!.resourceLabel);
    return expandReservation(r!);
  }],

  /* ---- occupancies ---- */
  ['GET', /^\/occupancies\/$/, c => {
    const me = requireAuth(c);
    const list = isStaff(me) ? c.db.occupancies : c.db.occupancies.filter(o => o.userId === me.id);
    return list.map(expandOccupancy).sort((a, b) => b.startDate.localeCompare(a.startDate));
  }],
  ['POST', /^\/occupancies\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const res = c.db.reservations.find(r => r.id === c.body.reservationId) ?? fail(404, 'Резервация не найдена.');
    if (res!.status !== 'confirmed') fail(400, 'Заселение возможно только по подтверждённой резервации.');
    if (c.db.occupancies.some(o => o.reservationId === res!.id && o.status !== 'cancelled')) fail(409, 'Заселение уже зарегистрировано.');
    const o: Occupancy = {
      id: uid(), reservationId: res!.id, userId: res!.userId, propertyId: res!.propertyId, resourceType: res!.resourceType,
      resourceId: res!.resourceId, resourceLabel: res!.resourceLabel, startDate: res!.startDate, endDate: res!.endDate,
      status: res!.startDate <= todayIso() ? 'active' : 'scheduled',
    };
    c.db.occupancies.unshift(o);
    notify(o.userId, 'Заселение зарегистрировано', `${propertyShort(o.propertyId)?.title} · с ${o.startDate}`, 'success', '/bookings');
    audit(me.id, 'occupancy.created', o.resourceLabel);
    return expandOccupancy(o);
  }],
  ['PATCH', /^\/occupancies\/([\w-]+)\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const o = c.db.occupancies.find(x => x.id === c.params[0]) ?? fail(404, 'Заселение не найдено.');
    o!.status = c.body.status;
    if (o!.status === 'completed' && o!.endDate > todayIso()) o!.endDate = todayIso();
    audit(me.id, `occupancy.${o!.status}`, o!.resourceLabel);
    return expandOccupancy(o!);
  }],

  /* ---- chat ---- */
  ['GET', /^\/chats\/$/, c => {
    const me = requireAuth(c);
    const list = c.db.chats.filter(ch => ch.participantIds.includes(me.id) || (isStaff(me) && (!ch.operatorId || me.role === 'admin' || ch.operatorId === me.id)));
    return list.map(ch => expandChat(c, ch)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }],
  ['POST', /^\/chats\/$/, c => {
    const me = requireAuth(c);
    const p = c.body.propertyId ? findProperty(c, c.body.propertyId) : null;
    const existing = p && c.db.chats.find(ch => ch.participantIds.includes(me.id) && ch.title === p.title && !ch.relatedRequest);
    if (existing) return expandChat(c, existing);
    const ch = { id: uid(), title: p?.title ?? (c.body.subject || 'Вопрос в поддержку'), participantIds: [me.id], operatorId: null, relatedRequest: null, updatedAt: nowIso() };
    c.db.chats.unshift(ch);
    notifyRole('operator', 'Новый диалог', ch.title, 'info', '/chat/' + ch.id);
    return expandChat(c, ch);
  }],
  ['PATCH', /^\/chats\/([\w-]+)\/$/, c => {
    const me = requireRole(c, 'operator', 'admin');
    const ch = c.db.chats.find(x => x.id === c.params[0]) ?? fail(404, 'Диалог не найден.');
    const op = c.db.users.find(u => u.id === c.body.operatorId && u.role === 'operator') ?? fail(400, 'Оператор не найден.');
    ch!.operatorId = op!.id;
    if (!ch!.participantIds.includes(op!.id)) ch!.participantIds.push(op!.id);
    if (op!.id !== me.id) notify(op!.id, 'Вам передан диалог', ch!.title, 'info', '/chat/' + ch!.id);
    audit(me.id, 'chat.transferred', `${ch!.title} → ${op!.email}`);
    return expandChat(c, ch!);
  }],
  ['GET', /^\/chats\/([\w-]+)\/messages\/$/, c => {
    const me = requireAuth(c);
    const ch = c.db.chats.find(x => x.id === c.params[0]) ?? fail(404, 'Диалог не найден.');
    if (!ch!.participantIds.includes(me.id) && !isStaff(me)) fail(403, 'Нет доступа к диалогу.');
    const msgs = c.db.messages.filter(m => m.chatId === ch!.id);
    msgs.filter(m => m.senderId !== me.id && !m.readAt).forEach(m => (m.readAt = nowIso()));
    return msgs;
  }],
  ['POST', /^\/chats\/([\w-]+)\/messages\/$/, c => {
    const me = requireAuth(c);
    const ch = c.db.chats.find(x => x.id === c.params[0]) ?? fail(404, 'Диалог не найден.');
    if (!ch!.participantIds.includes(me.id) && !isStaff(me)) fail(403, 'Нет доступа к диалогу.');
    const text = String(c.body.text ?? '').trim();
    if (!text) fail(400, { text: ['Сообщение не может быть пустым.'] });
    if (text.length > 2000) fail(400, { text: ['Максимум 2000 символов.'] });
    if (!ch!.participantIds.includes(me.id)) ch!.participantIds.push(me.id);
    if (isStaff(me) && !ch!.operatorId) ch!.operatorId = me.id;
    const m = { id: uid(), chatId: ch!.id, senderId: me.id, text, sentAt: nowIso(), readAt: null };
    c.db.messages.push(m);
    ch!.updatedAt = m.sentAt;
    // notify the other side
    ch!.participantIds.filter(id => id !== me.id).forEach(id => notify(id, 'Новое сообщение', text.slice(0, 80), 'info', '/chat/' + ch!.id));
    // simulate an operator answering through the WebSocket
    if (me.role === 'student') {
      const opId = ch!.operatorId ?? c.db.users.find(u => u.role === 'operator')!.id;
      setTimeout(() => {
        const d = getDb();
        const chat = d.chats.find(x => x.id === ch!.id);
        if (!chat) return;
        if (!chat.participantIds.includes(opId)) chat.participantIds.push(opId);
        chat.operatorId = chat.operatorId ?? opId;
        d.messages.filter(x => x.chatId === chat.id && x.senderId === me.id && !x.readAt).forEach(x => (x.readAt = nowIso()));
        const reply = { id: uid(), chatId: chat.id, senderId: opId, text: pickOperatorReply(), sentAt: nowIso(), readAt: null };
        d.messages.push(reply);
        chat.updatedAt = reply.sentAt;
        saveDb();
        mockEvents.next({ type: 'message', message: reply });
      }, 1800);
    }
    return m;
  }],
  ['POST', /^\/chats\/([\w-]+)\/read\/$/, c => {
    const me = requireAuth(c);
    c.db.messages.filter(m => m.chatId === c.params[0] && m.senderId !== me.id && !m.readAt).forEach(m => (m.readAt = nowIso()));
    return null;
  }],

  /* ---- notifications ---- */
  ['GET', /^\/notifications\/$/, c => {
    const me = requireAuth(c);
    return c.db.notifications.filter(n => n.userId === me.id).slice(0, 30).map(({ userId: _u, ...n }) => n);
  }],
  ['POST', /^\/notifications\/read-all\/$/, c => {
    const me = requireAuth(c);
    c.db.notifications.filter(n => n.userId === me.id).forEach(n => (n.isRead = true));
    return null;
  }],
  ['PATCH', /^\/notifications\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const n = c.db.notifications.find(x => x.id === c.params[0] && x.userId === me.id) ?? fail(404, 'Не найдено.');
    n!.isRead = !!c.body.isRead;
    return n;
  }],

  /* ---- agencies ---- */
  ['GET', /^\/agencies\/$/, c => c.db.agencies
    .filter(a => isStaff(c.me) || a.status === 'approved')
    .map(a => ({ ...a, propertiesCount: c.db.properties.filter(p => p.agencyId === a.id && p.status === 'active').length }))],
  ['GET', /^\/agencies\/([\w-]+)\/$/, c => {
    const a = c.db.agencies.find(x => x.id === c.params[0]) ?? fail(404, 'Агентство не найдено.');
    return { ...a, propertiesCount: c.db.properties.filter(p => p.agencyId === a!.id && p.status === 'active').length };
  }],
  ['POST', /^\/agencies\/$/, c => {
    const me = requireAuth(c);
    const errors: Record<string, string[]> = {};
    if (!c.body.name?.trim()) errors['name'] = ['Обязательное поле.'];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.body.email ?? '')) errors['email'] = ['Некорректный email.'];
    if (!/^\+?[0-9 ()-]{7,20}$/.test(c.body.phone ?? '')) errors['phone'] = ['Некорректный телефон.'];
    if (Object.keys(errors).length) fail(400, errors);
    const a: Agency = { id: uid(), name: c.body.name, mode: c.body.mode ?? 'managed', phone: c.body.phone, email: c.body.email, website: c.body.website, officeAddress: c.body.officeAddress, description: c.body.description, verified: false, status: 'pending', propertiesCount: 0, createdAt: nowIso() };
    c.db.agencies.push(a);
    notifyRole('admin', 'Новое агентство', `${a.name} ожидает проверки`, 'warning', '/admin');
    audit(me.id, 'agency.registered', a.name);
    return a;
  }],
  ['PATCH', /^\/agencies\/([\w-]+)\/$/, c => {
    const me = requireAuth(c);
    const a = c.db.agencies.find(x => x.id === c.params[0]) ?? fail(404, 'Агентство не найдено.');
    const isOwner = me.role === 'agency' && me.agencyId === a!.id;
    if (!isOwner && me.role !== 'admin') fail(403, 'Недостаточно прав.');
    const fields = me.role === 'admin' ? ['name', 'phone', 'email', 'website', 'officeAddress', 'description', 'mode', 'status', 'verified'] : ['phone', 'email', 'website', 'officeAddress', 'description'];
    fields.forEach(k => { if (c.body[k] !== undefined) (a as any)[k] = c.body[k]; });
    if (c.body.status === 'approved') a!.verified = true;
    audit(me.id, c.body.status ? `agency.${c.body.status}` : 'agency.updated', a!.name);
    return a;
  }],

  /* ---- admin ---- */
  ['GET', /^\/admin\/stats\/$/, c => {
    requireRole(c, 'admin');
    const computed = c.db.properties.filter(p => p.status === 'active').map(p => computeProperty(p));
    const stats: AdminStats = {
      users: c.db.users.length, students: c.db.users.filter(u => u.role === 'student').length,
      agencies: c.db.agencies.filter(a => a.status === 'approved').length,
      activeProperties: computed.length, pendingModeration: c.db.properties.filter(p => p.status === 'pending_moderation').length,
      freeBeds: computed.reduce((s, p) => s + p.availableBeds, 0), totalBeds: computed.reduce((s, p) => s + p.totalBeds, 0),
      pendingRentals: c.db.rentals.filter(r => r.status === 'pending' || r.status === 'under_review').length,
      pendingViewings: c.db.viewings.filter(v => v.status === 'pending').length,
      activeOccupancies: c.db.occupancies.filter(o => o.status === 'active').length,
    };
    return stats;
  }],
  ['GET', /^\/admin\/users\/$/, c => {
    requireRole(c, 'admin');
    const q = (c.query.get('search') ?? '').toLowerCase();
    const role = c.query.get('role');
    return c.db.users.filter(u => (!role || u.role === role) && (!q || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q)));
  }],
  ['POST', /^\/admin\/users\/$/, c => {
    const me = requireRole(c, 'admin');
    const { email, firstName, lastName, role } = c.body;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email ?? '')) fail(400, { email: ['Некорректный email.'] });
    if (c.db.users.some(u => u.email === email)) fail(409, 'Пользователь с таким email уже существует.');
    const u: User = { id: uid(), email, firstName, lastName, role: role ?? 'operator', isActive: true, dateJoined: nowIso(), agencyId: c.body.agencyId ?? null };
    c.db.users.push(u);
    audit(me.id, 'user.created', `${email} (${u.role})`);
    return u;
  }],
  ['PATCH', /^\/admin\/users\/([\w-]+)\/$/, c => {
    const me = requireRole(c, 'admin');
    const u = c.db.users.find(x => x.id === c.params[0]) ?? fail(404, 'Пользователь не найден.');
    if (u!.id === me.id && (c.body.role && c.body.role !== 'admin' || c.body.isActive === false)) fail(400, 'Нельзя понизить или заблокировать самого себя.');
    if (c.body.role) u!.role = c.body.role;
    if (c.body.isActive !== undefined) u!.isActive = c.body.isActive;
    if (c.body.agencyId !== undefined) u!.agencyId = c.body.agencyId;
    audit(me.id, c.body.role ? 'user.role_changed' : 'user.updated', `${u!.email} → ${c.body.role ?? (u!.isActive ? 'active' : 'blocked')}`);
    return u;
  }],
  ['GET', /^\/audit-logs\/$/, c => { requireRole(c, 'admin'); return c.db.auditLogs.slice(0, 100); }],
  ['POST', /^\/admin\/reset-demo\/$/, c => { requireRole(c, 'admin'); resetDb(); return null; }],

  /* ---- integrations (§6.1) ---- */
  ['GET', /^\/integrations\/$/, c => { requireRole(c, 'admin'); return c.db.integrations; }],
  ['POST', /^\/integrations\/$/, c => {
    const me = requireRole(c, 'admin');
    const ag = c.db.agencies.find(a => a.id === c.body.agencyId) ?? fail(400, { agencyId: ['Выберите агентство.'] });
    const it = { id: uid(), agencyId: ag!.id, agencyName: ag!.name, kind: c.body.kind, endpoint: c.body.endpoint, status: 'active' as const, lastSyncAt: null, lastSyncStatus: null };
    c.db.integrations.push(it);
    audit(me.id, 'integration.created', `${ag!.name} (${it.kind})`);
    return it;
  }],
  ['POST', /^\/integrations\/([\w-]+)\/sync\/$/, c => {
    const me = requireRole(c, 'admin');
    const it = c.db.integrations.find(x => x.id === c.params[0]) ?? fail(404, 'Интеграция не найдена.');
    const ok = Math.random() > 0.25;
    const log = {
      id: uid(), integrationId: it!.id, startedAt: nowIso(), finishedAt: nowIso(), status: ok ? 'success' as const : 'failed' as const,
      created: ok ? Math.floor(Math.random() * 2) : 0, updated: ok ? Math.floor(Math.random() * 5) : 0, archived: 0,
      message: ok ? 'Синхронизация завершена' : 'Ошибка источника. Существующие объявления не изменены.',
    };
    c.db.syncLogs.unshift(log);
    it!.lastSyncAt = log.finishedAt; it!.lastSyncStatus = log.status; it!.status = ok ? 'active' : 'error';
    audit(me.id, 'integration.sync', it!.agencyName);
    return log;
  }],
  ['GET', /^\/integrations\/([\w-]+)\/logs\/$/, c => { requireRole(c, 'admin'); return c.db.syncLogs.filter(l => l.integrationId === c.params[0]); }],

  /* ---- contact ---- */
  ['POST', /^\/contact\/$/, c => {
    const { name, email, message, consent } = c.body;
    const errors: Record<string, string[]> = {};
    if (!name?.trim()) errors['name'] = ['Обязательное поле.'];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email ?? '')) errors['email'] = ['Некорректный email.'];
    if (!message || message.trim().length < 10) errors['message'] = ['Минимум 10 символов.'];
    if (!consent) errors['consent'] = ['Необходимо согласие на обработку данных.'];
    if (Object.keys(errors).length) fail(400, errors);
    c.db.contactMessages.push({ ...c.body, createdAt: nowIso() });
    notifyRole('operator', 'Обращение с сайта', `${name}: ${String(c.body.subject || message).slice(0, 60)}`, 'info');
    return { ok: true };
  }],
];

/** Id of the booked resource of a rental request (property / room / bed). */
function rid(r: RentalRequest): string {
  return r.resourceType === 'property' ? r.propertyId : r.resourceType === 'room' ? r.roomId! : r.bedId!;
}

/* ---- property filtering ---- */
function filterProperties<T extends ReturnType<typeof computeProperty>>(list: T[], q: URLSearchParams, keepInactive: boolean): T[] {
  const num = (k: string) => (q.get(k) ? Number(q.get(k)) : null);
  const s = (q.get('search') ?? '').trim().toLowerCase();
  const nb = q.get('neighborhood');
  const type = q.get('property_type');
  const pMin = num('price_min'), pMax = num('price_max'), rMin = num('rooms_min'), bMin = num('beds_min');
  let out = list.filter(p =>
    (keepInactive || p.status === 'active') &&
    (!s || `${p.title} ${p.address} ${p.neighborhood} ${p.description}`.toLowerCase().includes(s)) &&
    (!nb || p.neighborhood === nb) &&
    (!type || p.propertyType === type) &&
    (pMin === null || p.price >= pMin) && (pMax === null || p.price <= pMax) &&
    (rMin === null || p.totalRooms >= rMin) && (bMin === null || p.totalBeds >= bMin) &&
    (q.get('has_free_rooms') !== 'true' || p.availableRooms > 0) &&
    (q.get('has_free_beds') !== 'true' || p.availableBeds > 0) &&
    (q.get('furnished') !== 'true' || p.furnished) &&
    (q.get('utilities_included') !== 'true' || p.utilitiesIncluded) &&
    (!q.get('available_from') || p.availableBeds > 0 || p.status !== 'active'));
  const ord = q.get('ordering');
  if (ord === 'price') out = [...out].sort((a, b) => a.price - b.price);
  else if (ord === '-price') out = [...out].sort((a, b) => b.price - a.price);
  else if (ord === '-available_beds') out = [...out].sort((a, b) => b.availableBeds - a.availableBeds);
  else out = [...out].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out;
}

/* ======================= INTERCEPTOR ======================= */
export const mockBackendInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>> => {
  if (!environment.useMockApi || !req.url.startsWith(environment.apiUrl)) return next(req);

  const db = getDb();
  const url = new URL(req.urlWithParams, 'http://mock');
  const path = url.pathname.slice(environment.apiUrl.length);
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const me = token.startsWith('mock.') ? db.users.find(u => u.id === token.slice(5) && u.isActive) : undefined;

  for (const [method, re, handler] of routes) {
    const m = path.match(re);
    if (req.method !== method || !m) continue;
    try {
      const body = handler({ req, params: m.slice(1), query: url.searchParams, body: req.body ?? {}, me, db });
      saveDb();
      return of(new HttpResponse({ status: req.method === 'POST' ? 201 : 200, body: body === undefined ? null : JSON.parse(JSON.stringify(body)) }))
        .pipe(delay(180 + Math.random() * 220));
    } catch (e) {
      if (e instanceof ApiError) {
        const error = typeof e.detail === 'string' ? { detail: e.detail } : e.detail;
        return throwError(() => new HttpErrorResponse({ status: e.status, error, url: req.url }))
          .pipe(materialize(), delay(200), dematerialize());
      }
      console.error('[mock-backend]', e);
      return throwError(() => new HttpErrorResponse({ status: 500, error: { detail: 'Внутренняя ошибка сервера.' } }));
    }
  }
  return throwError(() => new HttpErrorResponse({ status: 404, error: { detail: `Mock: маршрут ${req.method} ${path} не найден.` } }));
};
