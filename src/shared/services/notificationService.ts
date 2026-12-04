import API from "../../services/http";
import type { AuthUser } from "../../features/auth/types/auth";

export interface AppNotification {
  id: string;
  userId: string;
  role?: string;
  zoneId: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
}

interface BackendNotificationItem {
  id: number | string;
  category?: string;
  type?: string;
  title: string;
  message: string;
  isRead?: boolean;
  read?: boolean;
  timestamp?: string;
  createdAt?: string;
}

export const NOTIFICATIONS_UPDATED_EVENT = "mdms:notifications-updated";

export function notifyNotificationsUpdated(): void {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
}

export async function getNotificationsForUser(
  user: Pick<AuthUser, "id" | "role" | "zoneId">,
): Promise<AppNotification[]> {
  const response = await API.get<
    AppNotification[] | { items?: BackendNotificationItem[] }
  >("/notifications", {
    params: { userId: user.id },
  });

  const rawItems = Array.isArray(response.data)
    ? response.data
    : response.data?.items ?? [];

  return rawItems.map((item) => ({
    id: String(item.id),
    userId: user.id,
    zoneId: user.zoneId ?? "",
    title: item.title,
    message: item.message,
    type:
      ("type" in item ? item.type : undefined) ??
      ("category" in item ? item.category : undefined) ??
      "System",
    read:
      ("read" in item ? item.read : undefined) ??
      ("isRead" in item ? item.isRead : undefined) ??
      false,
    createdAt:
      ("createdAt" in item ? item.createdAt : undefined) ??
      ("timestamp" in item ? item.timestamp : undefined) ??
      new Date().toISOString(),
  }));
}

export async function markNotificationAsRead(
  notificationId: string,
): Promise<AppNotification> {
  const response = await API.patch<AppNotification>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
  );
  return response.data;
}

export async function markAllNotificationsAsRead(
  notificationIds: string[],
): Promise<void> {
  if (notificationIds.length === 0) return;
  await API.post("/notifications/read-all");
}
