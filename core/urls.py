from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from apps.agencies.views import AgencyViewSet, IntegrationViewSet
from apps.bookings.views import (
    OccupancyViewSet,
    RentalViewSet,
    ReservationViewSet,
    ViewingSlotViewSet,
    ViewingViewSet,
)
from apps.chat.views import ChatViewSet
from apps.common.uploads import ImageUploadView
from apps.common.views import AdminStatsView, AuditLogListView, ContactView, ResetDemoView
from apps.notifications.views import NotificationViewSet
from apps.properties.views import NeighborhoodListView, PropertyViewSet
from apps.users.views import (
    AdminUserViewSet,
    GoogleLoginView,
    LogoutView,
    MeExportView,
    MeView,
    OperatorListView,
)

router = DefaultRouter()
router.register("properties", PropertyViewSet, basename="property")
router.register("viewing-slots", ViewingSlotViewSet, basename="viewing-slot")
router.register("viewings", ViewingViewSet, basename="viewing")
router.register("rentals", RentalViewSet, basename="rental")
router.register("reservations", ReservationViewSet, basename="reservation")
router.register("occupancies", OccupancyViewSet, basename="occupancy")
router.register("chats", ChatViewSet, basename="chat")
router.register("notifications", NotificationViewSet, basename="notification")
router.register("agencies", AgencyViewSet, basename="agency")
router.register("integrations", IntegrationViewSet, basename="integration")
router.register("admin/users", AdminUserViewSet, basename="admin-user")

api_v1 = [
    path("auth/google/", GoogleLoginView.as_view(), name="auth-google"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("users/me/", MeView.as_view(), name="me"),
    path("users/me/export/", MeExportView.as_view(), name="me-export"),
    path("operators/", OperatorListView.as_view(), name="operators"),
    path("neighborhoods/", NeighborhoodListView.as_view(), name="neighborhoods"),
    path("admin/stats/", AdminStatsView.as_view(), name="admin-stats"),
    path("admin/reset-demo/", ResetDemoView.as_view(), name="admin-reset-demo"),
    path("audit-logs/", AuditLogListView.as_view(), name="audit-logs"),
    path("contact/", ContactView.as_view(), name="contact"),
    path("uploads/images/", ImageUploadView.as_view(), name="upload-image"),
    path("", include(router.urls)),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger"),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
