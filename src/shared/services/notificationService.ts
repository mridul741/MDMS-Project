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

export const NOTIFICATIONS_UPDATED_EVENT = "mdms:notifications-updated";

export function notifyNotificationsUpdated(): void {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
}

export async function getNotificationsForUser(
  user: Pick<AuthUser, "id" | "role" | "zoneId">,
): Promise<AppNotification[]> {
  const response = await API.get<AppNotification[]>("/notifications", {
    params: {
      userId: user.id,
      _sort: "-createdAt",
    },
  });
  return response.data;
}

export async function markNotificationAsRead(
  notificationId: string,
): Promise<AppNotification> {
  const response = await API.patch<AppNotification>(
    `/notifications/${encodeURIComponent(notificationId)}`,
    { read: true },
  );
  return response.data;
}

export async function markAllNotificationsAsRead(
  notificationIds: string[],
): Promise<void> {
  await Promise.all(notificationIds.map((id) => markNotificationAsRead(id)));
}
