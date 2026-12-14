from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from catalogue.views import ProductListCreateView
from orders.views import HealthCheckView

urlpatterns = [
    path("admin/", admin.site.urls),
    re_path(r"^api/health/?$", HealthCheckView.as_view(), name="health-check"),
    path("api/auth/", include("accounts.urls")),
    path("api/products/", include("catalogue.urls")),
    re_path(r"^api/products$", ProductListCreateView.as_view()),
    path("api/", include("orders.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    re_path(r"^uploads/(?P<path>.*)$", serve, {"document_root": str(settings.UPLOAD_DIR)}),
    re_path(r"^sample-orders/(?P<path>.*)$", serve, {"document_root": str(settings.SAMPLE_ORDERS_DIR)}),
]
