import { findUserByEmail, createUser } from "../db/queries";

export interface User {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
}

export async function getUser(
  db: D1Database,
  adminEmails: string,
  request: Request,
): Promise<User> {
  const cfEmail = request.headers.get("Cf-Access-Authenticated-User-Email");

  const isLocalDev = !cfEmail;
  const email = isLocalDev ? "dev@localhost" : cfEmail;

  const adminList = adminEmails
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const isAdmin = isLocalDev || adminList.includes(email.toLowerCase());

  const displayName = email.split("@")[0] ?? email;

  const existing = await findUserByEmail(db, email);

  if (existing) {
    return {
      id: existing.id,
      email: existing.email,
      displayName: existing.display_name,
      isAdmin,
    };
  }

  const id = await createUser(db, email, displayName);

  return { id, email, displayName, isAdmin };
}
