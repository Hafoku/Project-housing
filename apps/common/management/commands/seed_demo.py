"""Демо-данные для разработки фронта (аналог mock-db.ts). Запуск: manage.py seed_demo [--reset]."""

from datetime import time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.agencies.models import Agency, Integration
from apps.bookings.models import Occupancy, RentalRequest, Reservation, ViewingRequest, ViewingSlot
from apps.chat.models import Chat, Message
from apps.common.models import AuditLog, ContactMessage
from apps.notifications.models import Notification
from apps.properties.models import Property
from apps.properties.services import save_rooms

User = get_user_model()

PHOTO_IDS = [
    "1502672260266-1c1ef2d93688",
    "1522708323590-d24dbb6b0267",
    "1505691938895-1758d7feb511",
    "1560448204-e02f11c3d0e2",
    "1493809842364-78817add7ffb",
    "1484154218962-a197022b5858",
    "1586023492125-27b2c045efd7",
    "1554995207-c18c203602cb",
    "1536376072261-38c75010e6c9",
]

AGENCIES = [
    dict(
        name="Casa Peloro Immobiliare",
        mode="managed",
        phone="+39 090 771 2040",
        email="info@casapeloro.it",
        website="https://casapeloro.it",
        office_address="Via Garibaldi, 54, Messina",
        description="Студенческие квартиры в центре и на Riviera.",
        status="approved",
    ),
    dict(
        name="Stretto Homes",
        mode="managed",
        phone="+39 090 662 1188",
        email="hello@strettohomes.it",
        website="https://strettohomes.it",
        office_address="Viale San Martino, 120, Messina",
        status="approved",
    ),
    dict(
        name="Agenzia Faro",
        mode="contact_only",
        phone="+39 090 391 0077",
        email="contatti@agenziafaro.it",
        website="https://agenziafaro.it",
        office_address="Via Consolare Pompea, 1880, Ganzirri",
        status="approved",
    ),
    dict(
        name="Messina Rent Point",
        mode="managed",
        phone="+39 090 555 0101",
        email="office@rentpoint.me",
        office_address="Via Tommaso Cannizzaro, 7, Messina",
        status="pending",
    ),
]

# title, район, адрес, lat, lng, цена, тип, комнат, мест в комнате, м², этаж, этажей, удобства, агентство, статус, доля занятости
PROPERTIES = [
    (
        "Квартира в центре Мессины",
        "Centro",
        "Via Giuseppe Garibaldi, 112",
        38.1912,
        15.5531,
        650,
        "room",
        4,
        1,
        55,
        3,
        5,
        ["ac", "wifi", "balcony", "kitchen", "washer"],
        0,
        "active",
        0.5,
    ),
    (
        "Квартира с видом на море",
        "Riviera Nord",
        "Viale della Libertà, 340",
        38.2108,
        15.5668,
        700,
        "room",
        4,
        1,
        60,
        4,
        6,
        ["ac", "wifi", "balcony", "sea_view", "elevator"],
        0,
        "active",
        0.5,
    ),
    (
        "Места рядом с Polo Annunziata",
        "Annunziata",
        "Viale Annunziata, 21",
        38.2218,
        15.5568,
        380,
        "shared_room",
        2,
        2,
        70,
        1,
        3,
        ["wifi", "kitchen", "desk", "heating"],
        1,
        "active",
        0.75,
    ),
    (
        "Студия рядом с университетом",
        "Centro",
        "Piazza Salvatore Pugliatti, 3",
        38.1896,
        15.5516,
        520,
        "apartment",
        1,
        1,
        32,
        2,
        4,
        ["ac", "wifi", "kitchen", "desk"],
        1,
        "active",
        0,
    ),
    (
        "Светлая квартира на Via Cannizzaro",
        "Centro",
        "Via Tommaso Cannizzaro, 88",
        38.1879,
        15.5492,
        590,
        "room",
        3,
        1,
        48,
        2,
        5,
        ["wifi", "washer", "kitchen", "heating"],
        0,
        "active",
        0.67,
    ),
    (
        "Квартира для компании друзей",
        "Gazzi",
        "Via Santa Cecilia, 45",
        38.1712,
        15.5573,
        1150,
        "apartment",
        3,
        1,
        85,
        1,
        3,
        ["ac", "wifi", "washer", "kitchen", "parking"],
        2,
        "active",
        1,
    ),
    (
        "Места в двухместных комнатах",
        "Provinciale",
        "Via Catania, 210",
        38.1818,
        15.5512,
        290,
        "shared_room",
        3,
        2,
        90,
        3,
        4,
        ["wifi", "kitchen", "washer"],
        1,
        "active",
        0.5,
    ),
    (
        "Дом у озера Ganzirri",
        "Ganzirri",
        "Via Lago Grande, 15",
        38.2598,
        15.6118,
        480,
        "room",
        4,
        1,
        95,
        0,
        2,
        ["wifi", "balcony", "sea_view", "parking"],
        2,
        "active",
        0.25,
    ),
    (
        "Комнаты рядом с Policlinico",
        "Gazzi",
        "Via Consolare Valeria, 64",
        38.1752,
        15.5536,
        420,
        "room",
        3,
        1,
        62,
        2,
        4,
        ["ac", "wifi", "desk"],
        0,
        "active",
        1,
    ),
    (
        "Хостел-формат для студентов",
        "Camaro",
        "Via Camaro Superiore, 12",
        38.1847,
        15.5412,
        250,
        "shared_room",
        3,
        3,
        110,
        1,
        2,
        ["wifi", "kitchen", "washer", "desk"],
        2,
        "active",
        0.45,
    ),
    (
        "Уютная мансарда",
        "Provinciale",
        "Via La Farina, 150",
        38.1838,
        15.5539,
        450,
        "room",
        2,
        1,
        40,
        5,
        5,
        ["wifi"],
        0,
        "archived",
        0,
    ),
    (
        "Новая квартира на Viale San Martino",
        "Centro",
        "Viale San Martino, 205",
        38.1858,
        15.5527,
        640,
        "room",
        3,
        1,
        64,
        3,
        6,
        ["ac", "wifi", "elevator", "kitchen"],
        0,
        "pending_moderation",
        0,
    ),
]

STUDENTS = [
    ("Айгерим", "Нурланова", "KZ"),
    ("Luca", "Ferraro", "IT"),
    ("Amina", "Benali", "MA"),
    ("Jonas", "Weber", "DE"),
    ("Мария", "Иванова", "UA"),
    ("Chen", "Wei", "CN"),
    ("Ana", "Popescu", "RO"),
    ("Diego", "Martínez", "ES"),
    ("Тимур", "Ахметов", "KZ"),
    ("Priya", "Sharma", "IN"),
    ("Elif", "Yılmaz", "TR"),
    ("Marta", "Nowak", "PL"),
]


class Command(BaseCommand):
    help = "Заполняет базу демо-данными (Мессина). --reset удаляет предметные данные и создаёт заново."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Удалить существующие данные перед заполнением")
        parser.add_argument("--keep-user", default=None, help="id пользователя, которого не удалять при --reset")

    @transaction.atomic
    def handle(self, *args, reset=False, keep_user=None, **options):
        if reset:
            self._wipe(keep_user)
        elif Property.objects.exists():
            self.stdout.write(self.style.WARNING("Данные уже есть — пропускаю (используйте --reset)."))
            return
        today = timezone.localdate()
        now = timezone.now()

        def mk_user(email, first, last, role, days_ago, **extra):
            user, _ = User.objects.update_or_create(
                email=email, defaults=dict(first_name=first, last_name=last, role=role, is_active=True, **extra)
            )
            User.objects.filter(pk=user.pk).update(date_joined=now - timedelta(days=days_ago))
            return user

        uni = "Università degli Studi di Messina"
        # Демо-вход берёт самого раннего пользователя роли — делаем демо-аккаунты «старше» остальных.
        alina = mk_user(
            "alina.seitova@studenti.unime.it",
            "Алина",
            "Сейтова",
            "student",
            900,
            phone="+39 345 112 2334",
            university=uni,
            nationality="KZ",
        )
        marco = mk_user("marco.rossi@domik.it", "Marco", "Rossi", "operator", 900, phone="+39 090 123 4567")
        mk_user("sofia.greco@domik.it", "Sofia", "Greco", "operator", 800, phone="+39 090 123 4568")
        admin = mk_user("admin@domik.it", "Admin", "Domik", "admin", 900)

        agencies = [Agency.objects.create(verified=a["status"] == "approved", **a) for a in AGENCIES]
        giulia = mk_user(
            "giulia@casapeloro.it", "Giulia", "Bianchi", "agency", 900, agency=agencies[0], phone=agencies[0].phone
        )

        students = [
            mk_user(
                f"{last.lower().encode('ascii', 'ignore').decode() or 'student'}{i}@studenti.unime.it",
                first,
                last,
                "student",
                30 + i * 5,
                nationality=c,
                university=uni,
            )
            for i, (first, last, c) in enumerate(STUDENTS)
        ]

        props = []
        for i, (
            title,
            nb,
            addr,
            lat,
            lng,
            price,
            ptype,
            n_rooms,
            n_beds,
            area,
            floor,
            tf,
            amen,
            ag,
            status,
            occ,
        ) in enumerate(PROPERTIES):
            p = Property.objects.create(
                agency=agencies[ag],
                title=title,
                neighborhood=nb,
                address=f"{addr}, Messina",
                latitude=lat,
                longitude=lng,
                price=Decimal(price),
                deposit=Decimal(price * 2),
                property_type=ptype,
                area_m2=area,
                floor=floor,
                total_floors=tf,
                furnished=True,
                utilities_included=i % 3 != 0,
                amenities=amen,
                images=[
                    f"https://images.unsplash.com/photo-{PHOTO_IDS[(i * 2 + k) % len(PHOTO_IDS)]}?w=1200&q=70&auto=format&fit=crop"
                    for k in range(6)
                ],
                status=status,
                min_stay_months=6 if ptype == "apartment" else 3,
                show_agency_contacts=ag != 1,
                description=f"{title}. Район {nb}, рядом транспорт и магазины. Подходит студентам UniME.",
                rental_terms="Депозит — две месячные оплаты, возвращается при выезде. "
                + ("Коммунальные услуги включены." if i % 3 != 0 else "Коммунальные услуги ~60 €/мес отдельно."),
                external_id=f"CP-{1000 + i}" if ag == 0 else None,
            )
            save_rooms(
                p,
                [
                    {
                        "name": f"K{k + 1}",
                        "area_m2": round(area / n_rooms),
                        "price": Decimal(price - (30 if k % 2 else 0)) if ptype == "room" else None,
                        "beds": [{"name": chr(65 + b)} for b in range(n_beds)],
                    }
                    for k in range(n_rooms)
                ],
            )
            props.append((p, occ))

        # Кто где живёт — от этого считаются занятость и «страны жильцов».
        pool = iter(students * 4)
        for p, share in props:
            if p.status != "active" or share == 0:
                continue
            p.refresh_from_db()
            rooms = list(p.rooms.prefetch_related("beds"))
            if p.property_type == "apartment":
                Occupancy.objects.create(
                    user=next(pool),
                    property=p,
                    resource_type="property",
                    resource_label="Вся квартира",
                    start_date=today - timedelta(days=60),
                    end_date=today + timedelta(days=240),
                    status="active",
                )
                continue
            beds = [(r, b) for r in rooms for b in r.beds.all()]
            for k, (r, b) in enumerate(beds[: round(len(beds) * share)]):
                is_bed = p.property_type == "shared_room"
                Occupancy.objects.create(
                    user=next(pool),
                    property=p,
                    resource_type="bed" if is_bed else "room",
                    room=r,
                    bed=b if is_bed else None,
                    resource_label=f"Комната {r.name}, место {b.name}" if is_bed else f"Комната {r.name}",
                    start_date=today - timedelta(days=30 * (k % 4 + 1)),
                    end_date=today + timedelta(days=30 * (6 + k % 3)),
                    status="active",
                )

        # Слоты просмотров на 3 недели вперёд.
        for p, _ in props:
            if p.status != "active":
                continue
            for d in range(1, 22):
                day = today + timedelta(days=d)
                if day.weekday() == 6:
                    continue
                hours = [10, 11] if day.weekday() == 5 else [10, 11, 15, 16, 17]
                ViewingSlot.objects.bulk_create(
                    ViewingSlot(property=p, date=day, start_time=time(h), end_time=time(h, 30)) for h in hours
                )

        p0, p1, p2 = props[0][0], props[1][0], props[2][0]
        slot = ViewingSlot.objects.filter(property=p1, date__gte=today + timedelta(days=3)).first()
        ViewingRequest.objects.create(
            user=alina,
            property=p1,
            slot=slot,
            preferred_date=slot.date,
            preferred_time=slot.start_time,
            status="confirmed",
            operator=marco,
            phone=alina.phone,
            comment="Хочу посмотреть комнату K2.",
        )
        slot2 = ViewingSlot.objects.filter(property=p0, date__gte=today + timedelta(days=2)).first()
        ViewingRequest.objects.create(
            user=students[2], property=p0, slot=slot2, preferred_date=slot2.date, preferred_time=slot2.start_time
        )

        free_room = p0.rooms.order_by("position")[3]
        chat = Chat.objects.create(
            title=p0.title,
            property=p0,
            operator=marco,
            related_type="rental",
            related_label=f"Заявка на аренду · Комната {free_room.name}",
        )
        chat.participants.add(alina, marco)
        rental = RentalRequest.objects.create(
            user=alina,
            property=p0,
            resource_type="room",
            room=free_room,
            resource_label=f"Комната {free_room.name}",
            start_date=today + timedelta(days=30),
            end_date=today + timedelta(days=300),
            status="under_review",
            operator=marco,
            message="Учусь на 2 курсе, ищу жильё на учебный год.",
            chat=chat,
        )
        chat.related_id = rental.pk
        chat.save()
        RentalRequest.objects.create(
            user=students[6],
            property=p0,
            resource_type="room",
            room=free_room,
            resource_label=f"Комната {free_room.name}",
            start_date=today + timedelta(days=30),
            end_date=today + timedelta(days=210),
        )
        room_b = p2.rooms.order_by("position")[1]
        bed_b = room_b.beds.order_by("position")[1]
        RentalRequest.objects.create(
            user=students[11],
            property=p2,
            resource_type="bed",
            room=room_b,
            bed=bed_b,
            resource_label=f"Комната {room_b.name}, место {bed_b.name}",
            start_date=today + timedelta(days=20),
            end_date=today + timedelta(days=180),
        )
        Message.objects.create(
            chat=chat,
            sender=alina,
            text=f"Здравствуйте! Подала заявку на комнату {free_room.name}. Можно ли заехать в начале месяца?",
            read_at=now,
        )
        Message.objects.create(
            chat=chat,
            sender=marco,
            text="Buongiorno, Алина! Да, заселение возможно с 1-го числа. Сейчас проверяю документы.",
            read_at=now,
        )
        Message.objects.create(
            chat=chat, sender=marco, text="Пришлите, пожалуйста, скан паспорта и Codice Fiscale, если он уже есть."
        )

        Notification.objects.bulk_create(
            [
                Notification(
                    user=alina,
                    title="Просмотр подтверждён",
                    body=f"{p1.title} — {slot.date} в {slot.start_time:%H:%M}",
                    type="success",
                    link="/bookings",
                ),
                Notification(
                    user=alina, title="Новое сообщение", body="Оператор Marco ответил в чате", link=f"/chat/{chat.pk}"
                ),
                Notification(
                    user=marco,
                    title="Новая заявка на аренду",
                    body=f"{p0.title} · Комната {free_room.name}",
                    link="/operator",
                ),
                Notification(
                    user=admin, title="Объявление на модерации", body=props[-1][0].title, type="warning", link="/admin"
                ),
                Notification(
                    user=admin,
                    title="Новое агентство",
                    body="Messina Rent Point ожидает проверки",
                    type="warning",
                    link="/admin",
                ),
            ]
        )
        Integration.objects.create(
            agency=agencies[0], kind="json", endpoint="https://example.com/casapeloro/listings.json", status="paused"
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Готово: {User.objects.count()} пользователей, {Agency.objects.count()} агентств, {Property.objects.count()} объектов, "
                f"{Occupancy.objects.count()} заселений, {ViewingSlot.objects.count()} слотов. "
                f"Демо-вход: credential `demo:student|operator|agency|admin` (агентство: {giulia.email})."
            )
        )

    def _wipe(self, keep_user):
        for model in (
            Notification,
            Message,
            Chat,
            Occupancy,
            Reservation,
            RentalRequest,
            ViewingRequest,
            ViewingSlot,
            Integration,
            AuditLog,
            ContactMessage,
        ):
            model.objects.all().delete()
        Property.objects.all().delete()
        User.objects.filter(is_superuser=False).exclude(pk=keep_user).delete()
        User.objects.update(agency=None)
        Agency.objects.all().delete()
