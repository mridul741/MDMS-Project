import API from "../../../services/http";
import type { EnterpriseSettings } from "../types/enterpriseSettings";

export const getEnterpriseSettings = () =>
  API.get<EnterpriseSettings>("/enterpriseSettings");

export const updateEnterpriseSettings = (input: {
  dataRetentionDays: number;
  autoLogoutMinutes: number;
  auditLogRetentionDays: number;
  timeZone: string;
  defaultLanguage: string;
  currency: string;
  dateFormat?: string;
  defaultEmailNotifications: boolean;
  defaultSmsNotifications: boolean;
}) => API.put("/settings/enterprise", input);