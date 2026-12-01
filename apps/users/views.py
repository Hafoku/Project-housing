from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, mixins, permissions, viewsets
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.common.exceptions import UUID_LOOKUP, Conflict
from apps.common.permissions import OPERATOR, IsAdminRole, IsStaffRole
from apps.common.services import audit

from .serializers import (
    AdminUserCreateSerializer,
    AdminUserUpdateSerializer,
    AuthResponseSerializer,
    GoogleLoginSerializer,
    MeUpdateSerializer,
    UserSerializer,
    UserShortSerializer,
)
from .services import anonymize_user, login_with_credential

User = get_user_model()


class GoogleLoginView(APIView):
    """Обмен Google ID-токена на access-токен API. В DEMO_MODE принимает `demo:<role>`."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=GoogleLoginSerializer, responses=AuthResponseSerializer)
    def post(self, request):
        serializer = GoogleLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        access, user = login_with_credential(serializer.validated_data["credential"])
        return Response({"access": access, "user": UserSerializer(user).data})


class LogoutView(APIView):
    """Access-токен stateless — клиент просто удаляет его. Эндпоинт оставлен для контракта."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(request=None, responses={200: None})
    def post(self, request):
        if request.user.is_authenticated:
            audit(request.user, "auth.logout", request.user.email)
        return Response({})


class MeView(APIView):
    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data)

    @extend_schema(request=MeUpdateSerializer, responses=UserSerializer)
    def patch(self, request):
        serializer = MeUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)

    @extend_schema(responses={204: None})
    def delete(self, request):
        anonymize_user(request.user)
        return Response(status=204)


class MeExportView(APIView):
    """GDPR — выгрузка всех данных пользователя."""

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        from apps.bookings.models import Occupancy, RentalRequest, Reservation, ViewingRequest
        from apps.bookings.serializers import (
            OccupancySerializer,
            RentalRequestSerializer,
            ReservationSerializer,
            ViewingRequestSerializer,
        )
        from apps.chat.models import Message
        from apps.chat.serializers import MessageSerializer

        me = request.user
        ctx = {"request": request}
        audit(me, "user.exported", me.email)
        return Response(
            {
                "profile": UserSerializer(me).data,
                "viewings": ViewingRequestSerializer(
                    ViewingRequest.objects.for_api().filter(user=me), many=True, context=ctx
                ).data,
                "rentals": RentalRequestSerializer(
                    RentalRequest.objects.for_api().filter(user=me), many=True, context=ctx
                ).data,
                "reservations": ReservationSerializer(
                    Reservation.objects.for_api().filter(user=me), many=True, context=ctx
                ).data,
                "occupancies": OccupancySerializer(
                    Occupancy.objects.for_api().filter(user=me), many=True, context=ctx
                ).data,
                "messages": MessageSerializer(Message.objects.filter(sender=me), many=True).data,
                "exported_at": timezone.now(),
            }
        )


class OperatorListView(generics.ListAPIView):
    permission_classes = [IsStaffRole]
    serializer_class = UserShortSerializer
    pagination_class = None

    def get_queryset(self):
        return User.objects.filter(role=OPERATOR, is_active=True).order_by("first_name")


@extend_schema(parameters=[OpenApiParameter("search", str), OpenApiParameter("role", str, enum=User.Role.values)])
class AdminUserViewSet(
    mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet
):
    lookup_value_regex = UUID_LOOKUP
    permission_classes = [IsAdminRole]
    serializer_class = UserSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        qs = User.objects.order_by("-date_joined")
        if role := self.request.query_params.get("role"):
            qs = qs.filter(role=role)
        if search := self.request.query_params.get("search", "").strip():
            qs = qs.filter(
                Q(first_name__icontains=search) | Q(last_name__icontains=search) | Q(email__icontains=search)
            )
        return qs

    def get_serializer_class(self):
        return {"create": AdminUserCreateSerializer, "partial_update": AdminUserUpdateSerializer}.get(
            self.action, UserSerializer
        )

    @extend_schema(responses=UserSerializer)
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if User.objects.filter(email__iexact=serializer.validated_data["email"]).exists():
            raise Conflict("Пользователь с таким email уже существует.")
        data = {"role": OPERATOR, **serializer.validated_data}
        user = User.objects.create_user(**data)
        audit(request.user, "user.created", f"{user.email} ({user.role})")
        return Response(UserSerializer(user).data, status=201)

    @extend_schema(responses=UserSerializer)
    def partial_update(self, request, *args, **kwargs):
        user = self.get_object()
        serializer = self.get_serializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        data = serializer.validated_data
        action = "user.role_changed" if "role" in data else "user.updated"
        state = data.get("role") or ("active" if user.is_active else "blocked")
        audit(request.user, action, f"{user.email} → {state}")
        return Response(UserSerializer(user).data)
