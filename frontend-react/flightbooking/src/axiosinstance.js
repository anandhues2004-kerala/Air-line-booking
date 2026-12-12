import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1";

const STORAGE_KEYS = {
  access: "skybook_access_token",
  refresh: "skybook_refresh_token",
  user: "skybook_current_user",
};

function loadInitialTokens() {
  try {
    return {
      access: localStorage.getItem(STORAGE_KEYS.access) || "",
      refresh: localStorage.getItem(STORAGE_KEYS.refresh) || "",
      user: JSON.parse(localStorage.getItem(STORAGE_KEYS.user) || "null"),
    };
  } catch {
    return { access: "", refresh: "", user: null };
  }
}

const initial = loadInitialTokens();
let accessToken = initial.access;
let refreshToken = initial.refresh;
let currentUser = initial.user;

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

export function getAccessToken() {
  return accessToken;
}

export function getRefreshToken() {
  return refreshToken;
}

export function getStoredUser() {
  return currentUser;
}

export function setAuthTokens({
  access,
  refresh,
  username,
  user_id,
  is_staff,
}) {
  if (access) {
    accessToken = access;
    localStorage.setItem(STORAGE_KEYS.access, access);
  }
  if (refresh) {
    refreshToken = refresh;
    localStorage.setItem(STORAGE_KEYS.refresh, refresh);
  }

  if (access || username !== undefined || is_staff !== undefined) {
    currentUser = {
      username: username ?? currentUser?.username ?? "",
      user_id: user_id ?? currentUser?.user_id ?? null,
      is_staff:
        is_staff !== undefined
          ? Boolean(is_staff)
          : Boolean(currentUser?.is_staff),
    };
    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(currentUser));
  }
}

export function clearAuthTokens() {
  accessToken = "";
  refreshToken = "";
  currentUser = null;
  localStorage.removeItem(STORAGE_KEYS.access);
  localStorage.removeItem(STORAGE_KEYS.refresh);
  localStorage.removeItem(STORAGE_KEYS.user);
}

axiosInstance.interceptors.request.use(
  (config) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue = [];

function processQueue(error, token = null) {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
}

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/auth/login/") &&
      !originalRequest.url?.includes("/auth/refresh/")
    ) {
      if (!refreshToken) {
        clearAuthTokens();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((newToken) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return axiosInstance(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const res = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
          refresh: refreshToken,
        });
        accessToken = res.data.access;
        localStorage.setItem(STORAGE_KEYS.access, accessToken);
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        processQueue(null, accessToken);
        return axiosInstance(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearAuthTokens();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
