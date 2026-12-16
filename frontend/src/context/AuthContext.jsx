
import React, {
  createContext,
  useState,
} from "react";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("aspira_user")
      ) || null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem("aspira_token") || null;
  });

  // Get a consistent unique account identifier
  const userId =
    user?.id ||
    user?._id ||
    user?.email?.trim().toLowerCase() ||
    null;

  // Login
  const login = (userData, newToken) => {

    if (!userData) {
      throw new Error("User information is missing.");
    }

    // Clear previous account session
    localStorage.removeItem("aspira_user");
    localStorage.removeItem("aspira_token");

    const normalizedUser = {
      ...userData,
      email: userData.email
        ? userData.email.trim().toLowerCase()
        : userData.email,
    };

    localStorage.setItem(
      "aspira_user",
      JSON.stringify(normalizedUser)
    );

    if (newToken) {
      localStorage.setItem("aspira_token", newToken);
    }

    setUser(normalizedUser);
    setToken(newToken || null);
  };

  // Logout
  const logout = () => {

    localStorage.removeItem("aspira_user");
    localStorage.removeItem("aspira_token");

    setUser(null);
    setToken(null);
  };

  // Update user information
  const updateUser = (updatedData) => {

    if (!user) return;

    const updatedUser = {
      ...user,
      ...updatedData,
    };

    if (updatedUser.email) {
      updatedUser.email =
        updatedUser.email.trim().toLowerCase();
    }

    localStorage.setItem(
      "aspira_user",
      JSON.stringify(updatedUser)
    );

    setUser(updatedUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userId,
        token,
        login,
        logout,
        updateUser,
        isAuthenticated: Boolean(user && token),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthContext;

