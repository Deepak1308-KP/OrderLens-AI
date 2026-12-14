from django.urls import include, path, re_path
from orders import views

ai_urlpatterns = [
    re_path(r"^samples/?$", views.SampleOrderListView.as_view(), name="ai-samples"),
    re_path(r"^process-order/?$", views.ProcessOrderView.as_view(), name="ai-process-order"),
    re_path(r"^jobs/(?P<job_id>\d+)/?$", views.AIJobDetailView.as_view(), name="ai-job-detail"),
]

orders_urlpatterns = [
    re_path(r"^$", views.OrderListCreateView.as_view(), name="orders-list-create"),
    re_path(r"^(?P<order_id>\d+)/?$", views.OrderDetailView.as_view(), name="orders-detail"),
    re_path(r"^(?P<order_id>\d+)/status/?$", views.OrderStatusUpdateView.as_view(), name="orders-status"),
]

dashboard_urlpatterns = [
    re_path(r"^stats/?$", views.DashboardStatsView.as_view(), name="dashboard-stats"),
    re_path(r"^recent-orders/?$", views.DashboardRecentOrdersView.as_view(), name="dashboard-recent"),
    re_path(r"^notifications/?$", views.NotificationListView.as_view(), name="dashboard-notifications"),
    re_path(r"^notifications/(?P<notification_id>\d+)/read/?$", views.NotificationReadView.as_view(), name="dashboard-notif-read"),
    re_path(r"^notifications/read-all/?$", views.NotificationReadAllView.as_view(), name="dashboard-notif-read-all"),
]

urlpatterns = [
    path("ai/", include(ai_urlpatterns)),
    path("orders/", include(orders_urlpatterns)),
    path("orders", views.OrderListCreateView.as_view()),
    path("dashboard/", include(dashboard_urlpatterns)),
]
