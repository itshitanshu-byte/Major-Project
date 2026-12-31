import axios from "axios";

export const API_BASE =
  import.meta.env.VITE_API_BASE ||
  (typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "/api"
    : "https://project1-1backend.onrender.com/api");

const TOKEN_KEY = "evalx_auth_token";
const REFRESH_KEY = "evalx_refresh_token";

export function getAuthToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getRefreshToken() {
  try {
    return sessionStorage.getItem(REFRESH_KEY) || "";
  } catch {
    return "";
  }
}

export function setRefreshToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(REFRESH_KEY, token);
    } else {
      sessionStorage.removeItem(REFRESH_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  setAuthToken("");
  setRefreshToken("");
}

export const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 35000
});

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    if (
      error?.response?.status === 401 &&
      original &&
      !original._retry &&
      !String(original.url || "").includes("/auth/refresh") &&
      !String(original.url || "").includes("/auth/login")
    ) {
      const refreshToken = getRefreshToken();
      if (refreshToken) {
        original._retry = true;
        try {
          const res = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
          if (res.data?.token) {
            setAuthToken(res.data.token);
            if (res.data?.refreshToken) setRefreshToken(res.data.refreshToken);
            original.headers = original.headers || {};
            original.headers.Authorization = `Bearer ${res.data.token}`;
            return apiClient(original);
          }
        } catch {
          clearAuthToken();
        }
      }
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(error, fallback = "An unexpected error occurred.") {
  return (
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
}
