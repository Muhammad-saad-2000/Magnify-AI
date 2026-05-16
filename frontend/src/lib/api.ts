export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

const TOKEN_STORAGE_KEY = "magnify-auth-token";

export type AuthUser = {
  id: string;
  email: string;
};

export type AuthResponse = {
  access_token: string;
  token_type: string;
  user: AuthUser;
};

export function getAuthToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearAuthToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function authHeaders(headers: Record<string, string> = {}) {
  const token = getAuthToken();
  return {
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function apiFetch(input: string, init: RequestInit = {}) {
  const res = await fetch(input, {
    ...init,
    headers: authHeaders(init.headers as Record<string, string> | undefined),
  });
  if (res.status === 401 && typeof window !== "undefined") {
    clearAuthToken();
    window.dispatchEvent(new Event("magnify:auth-expired"));
  }
  return res;
}

export async function register(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await apiFetch(`${API_URL}/auth/me`);
  if (!res.ok) throw new Error("Failed to fetch current user");
  return res.json();
}

export async function fetchTemplates(kind: string) {
  const res = await apiFetch(`${API_URL}/templates?kind=${kind}`);
  if (!res.ok) throw new Error("Failed to fetch templates");
  return res.json();
}

export async function createTemplate(data: Record<string, unknown>) {
  const res = await apiFetch(`${API_URL}/templates`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to create template");
  return res.json();
}

export async function updateTemplate(id: string, data: Record<string, unknown>) {
  const res = await apiFetch(`${API_URL}/templates/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update template");
  return res.json();
}

export async function deleteTemplate(id: string) {
  const res = await apiFetch(`${API_URL}/templates/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete template");
  return res.json();
}

export async function generateAI(template: string, kind: string): Promise<{ evaluation_rubrics: string[]; excerpts: string[] }> {
  const res = await apiFetch(`${API_URL}/templates/generate-ai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ template, kind }),
  });
  if (!res.ok) throw new Error("Failed to generate AI content");
  return res.json();
}

export async function fetchSettings() {
  const res = await apiFetch(`${API_URL}/settings`);
  if (!res.ok) throw new Error("Failed to fetch settings");
  return res.json();
}

export async function updateSettings(data: Record<string, unknown>) {
  const res = await apiFetch(`${API_URL}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update settings");
  return res.json();
}

export async function getContent(id: string) {
  const res = await apiFetch(`${API_URL}/content/${id}`);
  if (!res.ok) throw new Error("Failed to fetch content");
  return res.json();
}

export async function fetchLibrary(page: number = 1, limit: number = 10) {
  const res = await apiFetch(`${API_URL}/content?page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error("Failed to fetch library");
  return res.json();
}

export async function togglePin(id: string) {
  const res = await apiFetch(`${API_URL}/content/${id}/pin`, { method: "PATCH" });
  if (!res.ok) throw new Error("Failed to toggle pin");
  return res.json();
}

export async function deleteContentEntry(id: string) {
  const res = await apiFetch(`${API_URL}/content/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete content");
  return res.json();
}

export async function copyContentEntry(id: string) {
  const res = await apiFetch(`${API_URL}/content/${id}/copy`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to copy content");
  return res.json();
}

export async function downloadContentEntry(id: string) {
  const res = await apiFetch(`${API_URL}/content/${id}/download`);
  if (!res.ok) throw new Error("Failed to download content");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `magnify_content_${id}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
