
import apiClient from "./apiClient";

const authApi = {
  // Register a new account
  register: async (userData) => {
    return await apiClient.post("/auth/register", userData);
  },

  // Login existing account
  login: async (credentials) => {
    return await apiClient.post("/auth/login", credentials);
  },

  // Get logged-in user's profile
  getProfile: async () => {
    return await apiClient.get("/auth/me");
  },

  // Clear local authentication
  logout: () => {
    localStorage.removeItem("aspira_token");
    localStorage.removeItem("aspira_user");
  },
};

export default authApi;
