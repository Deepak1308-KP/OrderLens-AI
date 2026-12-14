from django.urls import re_path
from catalogue import views

urlpatterns = [
    re_path(r"^$", views.ProductListCreateView.as_view(), name="product-list-create"),
    re_path(r"^(?P<product_id>\d+)/?$", views.ProductDetailView.as_view(), name="product-detail"),
]
