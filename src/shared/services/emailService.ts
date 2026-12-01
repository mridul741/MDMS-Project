import API from "../../services/http";

export type MailType = "credentials" | "reset";

export interface MailRecord {
  id: string;
  to: string;
  subject: string;
  body: string;
  link?: string;
  type: MailType;
  createdAt: string;
}

export async function dispatchMail(
  input: Omit<MailRecord, "id" | "createdAt">,
): Promise<MailRecord> {
  const record: MailRecord = {
    id: `MAIL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    ...input,
    createdAt: new Date().toISOString(),
  };

  const response = await API.post<MailRecord>("/mails", record);
  return response.data;
}

export function sendCredentialsEmail(params: {
  to: string;
  name: string;
  password: string;
  roleLabel: string;
}): Promise<MailRecord> {
  return dispatchMail({
    to: params.to,
    subject: "Your MDMS Account Credentials",
    body:
      `Hello ${params.name},\n\n` +
      `Your ${params.roleLabel} account has been created in MDMS.\n` +
      `Login Email: ${params.to}\n` +
      `Temporary Password: ${params.password}\n\n` +
      `Please sign in and change your password from your profile settings.`,
    link: "/login",
    type: "credentials",
  });
}

export function sendPasswordResetEmail(params: {
  to: string;
  name: string;
  resetPath: string;
}): Promise<MailRecord> {
  return dispatchMail({
    to: params.to,
    subject: "MDMS Password Reset Request",
    body:
      `Hello ${params.name},\n\n` +
      `We received a request to reset your MDMS password. ` +
      `This link is valid for 30 minutes and can be used only once:\n` +
      `${params.resetPath}`,
    link: params.resetPath,
    type: "reset",
  });
}

export async function getMails(): Promise<MailRecord[]> {
  const response = await API.get<MailRecord[]>("/mails", {
    params: { _sort: "-createdAt" },
  });
  return response.data;
}
