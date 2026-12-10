
import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";

import { useAuth } from "@/lib/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";

import Login from "@/pages/Login";
import Register from "@/pages/Register";

import { pagesConfig } from "./pages.config";

const { Pages, Layout, mainPage } = pagesConfig;
const sharedPages = ["Products", "POS"];

function PageRoute({ name, Page }) {
  return (
    <ProtectedRoute adminOnly={!sharedPages.includes(name)}>
      <Layout currentPageName={name}>
        <Page />
      </Layout>
    </ProtectedRoute>
  );
}

function App() {
  const { isAuthenticated, isLoadingAuth } = useAuth();

  if (isLoadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading StockFlow...
      </div>
    );
  }

  const MainPage = Pages[mainPage];

  return (
    <Routes>
      {/* Public routes */}
      <Route
        path="/login"
        element={
          isAuthenticated ? <Navigate to="/" replace /> : <Login />
        }
      />

      {/* Admin-only registration */}
      <Route
        path="/register"
        element={
          <ProtectedRoute adminOnly>
            <Layout currentPageName="Register">
              <Register />
            </Layout>
          </ProtectedRoute>
        }
      />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout currentPageName={mainPage}>
              <MainPage />
            </Layout>
          </ProtectedRoute>
        }
      />

      {Object.entries(Pages).map(([name, Page]) => (
        <Route
          key={name}
          path={`/${name}`}
          element={<PageRoute name={name} Page={Page} />}
        />
      ))}

      {/* Unknown routes */}
      <Route
        path="*"
        element={
          <Navigate
            to={isAuthenticated ? "/" : "/login"}
            replace
          />
        }
      />
    </Routes>
  );
}

export default App;
