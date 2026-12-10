
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";

import { apiRequest } from "@/api/neonClient";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(null);

  // Check existing login session
  const checkUserAuth = useCallback(async () => {
    const token = localStorage.getItem("stockflow_token");

    if (!token) {
      setUser(null);
      setIsLoadingAuth(false);
      return null;
    }

    try {
      const result = await apiRequest("/api/auth/me");

      setUser(result.user);
      setAuthError(null);

      return result.user;
    } catch (error) {
      localStorage.removeItem("stockflow_token");
      setUser(null);

      setAuthError({
        type: "auth_required",
        message: error.message,
      });

      return null;
    } finally {
      setIsLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    checkUserAuth();
  }, [checkUserAuth]);

  // Handle expired or invalid sessions
  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);

      setAuthError({
        type: "auth_required",
        message: "Your session has expired. Please log in again.",
      });
    };

    window.addEventListener(
      "stockflow:unauthorized",
      handleUnauthorized
    );

    return () => {
      window.removeEventListener(
        "stockflow:unauthorized",
        handleUnauthorized
      );
    };
  }, []);

  // Login
  const login = async (email, password) => {
    const result = await apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });

    localStorage.setItem("stockflow_token", result.token);

    setUser(result.user);
    setAuthError(null);

    return result.user;
  };

  // Admin creates another user
  const register = async (name, email, password, role = "user") => {
    const result = await apiRequest("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name,
        email,
        password,
        role,
      }),
    });

    // Registration does not replace the current admin session.
    return result.user;
  };

  // Logout
  const logout = () => {
    localStorage.removeItem("stockflow_token");
    setUser(null);
    setAuthError(null);
  };

  const navigateToLogin = () => {
    window.location.href = "/login";
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoadingAuth,
        isLoadingPublicSettings: false,
        authError,
        authChecked: !isLoadingAuth,
        checkUserAuth,
        login,
        register,
        logout,
        navigateToLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error(
      "useAuth must be used within AuthProvider"
    );
  }

  return value;
}
