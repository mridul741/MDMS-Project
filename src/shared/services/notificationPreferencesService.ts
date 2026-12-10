import API from "../../services/http";

/** The signed-in user's notification channel preferences (GET/PUT /api/settings/notifications). */
export interface NotificationPreferences {
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  /** Master switch for meter-alert notifications on every channel. */
  alertNotificationsEnabled: boolean;
}

export const getNotificationPreferences = async () =>
  (await API.get<NotificationPreferences>("/settings/notifications")).data;

/** Saves the given fields; omitted fields keep their current value. */
export const saveNotificationPreferences = async (preferences: Partial<NotificationPreferences>) =>
  (await API.put<NotificationPreferences>("/settings/notifications", preferences)).data;
