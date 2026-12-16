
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
      localStorage.removeItem("aspira_user");
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem("aspira_token") || null;
  });

  const userId =
    user?.id ||
    user?._id ||
    user?.user_id ||
    user?.email?.trim().toLowerCase() ||
    null;

  const login = (userData, newToken) => {
    if (!userData || typeof userData !== "object") {
      throw new Error("Valid user information is required.");
    }

    if (typeof newToken !== "string" || !newToken.trim()) {
      throw new Error("Authentication token is missing.");
    }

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

    localStorage.setItem("aspira_token", newToken);

    setUser(normalizedUser);
    setToken(newToken);
  };

  const logout = () => {
    localStorage.removeItem("aspira_user");
    localStorage.removeItem("aspira_token");

    setUser(null);
    setToken(null);
  };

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
