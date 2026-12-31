export const SESSION_KEY = "sb-lab-auth-token";
export const SUPABASE_URL = "https://backend.invalid";
export const SUPABASE_PUBLIC_KEY = "synthetic-test-key";


export function readSharedSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (!session?.access_token || !Number.isFinite(session.expires_at) || session.expires_at * 1000 <= Date.now()) return null;
    return session;
  } catch { return null; }
}

export async function authenticatedUserId(session = readSharedSession()) {
  if (!session) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user?.id === "string" ? user.id : null;
}
