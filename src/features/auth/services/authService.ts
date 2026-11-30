import type { AuthRole, AuthUser } from "../types/auth";

interface DemoAccount extends AuthUser {
  password: string;
}

interface ResetToken {
  email: string;
  expiresAt: number;
}

const ACCOUNT_STORAGE_KEY = "mdms-demo-accounts";
const SESSION_STORAGE_KEY = "mdms-auth-user";
const RESET_TOKEN_STORAGE_KEY = "mdms-password-reset-tokens";
const RESET_TOKEN_LIFETIME_MS = 15 * 60 * 1000;

const demoAccounts: DemoAccount[] = [
  {
    email: "user@mdms.com",
    password: "user123",
    role: "end-user",
    name: "Aarav Kumar",
    customerId: "EU001",
  },
  {
    email: "zone@mdms.com",
    password: "zone123",
    role: "zone",
    name: "Zone Administrator",
  },
  {
    email: "enterprise@mdms.com",
    password: "enterprise123",
    role: "enterprise",
    name: "Enterprise Administrator",
  },
];

const isAuthRole = (value: unknown): value is AuthRole =>
  value === "end-user" || value === "zone" || value === "enterprise";

const isDemoAccount = (value: unknown): value is DemoAccount => {
  if (!value || typeof value !== "object") return false;
  const account = value as Record<string, unknown>;
  return (
    typeof account.email === "string" &&
    typeof account.password === "string" &&
    typeof account.name === "string" &&
    isAuthRole(account.role)
  );
};

const toAuthUser = ({ email, name, role, customerId }: DemoAccount): AuthUser => {
  const defaultAccount = demoAccounts.find(
    (account) => account.email === email && account.role === role,
  );
  const linkedCustomerId = customerId ?? defaultAccount?.customerId;
  return {
    email,
    name: defaultAccount?.name ?? name,
    role,
    ...(linkedCustomerId ? { customerId: linkedCustomerId } : {}),
  };
};

function readAccounts(): DemoAccount[] {
  const serialized = localStorage.getItem(ACCOUNT_STORAGE_KEY);
  if (!serialized) return demoAccounts.map((account) => ({ ...account }));

  const value: unknown = JSON.parse(serialized);
  if (!Array.isArray(value) || !value.every(isDemoAccount)) {
    throw new Error("Saved demo account data is invalid.");
  }
  return value;
}

function readResetTokens(): Record<string, ResetToken> {
  const serialized = sessionStorage.getItem(RESET_TOKEN_STORAGE_KEY);
  if (!serialized) return {};

  try {
    const value: unknown = JSON.parse(serialized);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};

    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, ResetToken] => {
          const token = entry[1];
          return (
            typeof token === "object" &&
            token !== null &&
            typeof (token as ResetToken).email === "string" &&
            typeof (token as ResetToken).expiresAt === "number"
          );
        },
      ),
    );
  } catch {
    sessionStorage.removeItem(RESET_TOKEN_STORAGE_KEY);
    return {};
  }
}

export function authenticate(email: string, password: string): AuthUser | null {
  const account = readAccounts().find(
    (candidate) =>
      candidate.email.toLowerCase() === email.trim().toLowerCase() &&
      candidate.password === password,
  );
  return account ? toAuthUser(account) : null;
}

export function getDemoUserForRole(role: AuthRole): AuthUser | null {
  const account = readAccounts().find((candidate) => candidate.role === role);
  return account ? toAuthUser(account) : null;
}

export function getStoredUser(): AuthUser | null {
  const serialized = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!serialized) return null;

  try {
    const value: unknown = JSON.parse(serialized);
    if (
      !value ||
      typeof value !== "object" ||
      typeof (value as AuthUser).email !== "string" ||
      typeof (value as AuthUser).name !== "string" ||
      !isAuthRole((value as AuthUser).role)
    ) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    const savedUser = value as AuthUser;
    const account = readAccounts().find(
      (candidate) =>
        candidate.email === savedUser.email && candidate.role === savedUser.role,
    );
    if (!account) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return toAuthUser(account);
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function storeUser(user: AuthUser): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
}

export function clearStoredUser(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

export function createPasswordResetToken(email: string): string | null {
  const account = readAccounts().find(
    (candidate) => candidate.email.toLowerCase() === email.trim().toLowerCase(),
  );
  if (!account) return null;

  const tokens = readResetTokens();
  const token = crypto.randomUUID();
  tokens[token] = {
    email: account.email,
    expiresAt: Date.now() + RESET_TOKEN_LIFETIME_MS,
  };
  sessionStorage.setItem(RESET_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  return token;
}

export function resetPassword(token: string, password: string): boolean {
  if (password.length < 8) return false;

  const tokens = readResetTokens();
  const reset = tokens[token];
  if (!reset || reset.expiresAt <= Date.now()) {
    delete tokens[token];
    sessionStorage.setItem(RESET_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
    return false;
  }

  const accounts = readAccounts();
  const accountIndex = accounts.findIndex(
    (account) => account.email === reset.email,
  );
  if (accountIndex < 0) return false;

  accounts[accountIndex] = { ...accounts[accountIndex], password };
  localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(accounts));
  delete tokens[token];
  sessionStorage.setItem(RESET_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  return true;
}

export function changeDemoPassword(
  email: string,
  currentPassword: string,
  newPassword: string,
): boolean {
  if (newPassword.length < 8) return false;

  const accounts = readAccounts();
  const accountIndex = accounts.findIndex(
    (account) =>
      account.email.toLowerCase() === email.trim().toLowerCase() &&
      account.password === currentPassword,
  );
  if (accountIndex < 0) return false;

  accounts[accountIndex] = { ...accounts[accountIndex], password: newPassword };
  localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(accounts));
  return true;
}
