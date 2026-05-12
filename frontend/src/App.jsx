import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import DashboardLayout from './components/DashboardLayout';
import FloatingChatbot from './components/FloatingChatbot';
import LandingPage from './pages/LandingPage';
import AuthCallback from './pages/AuthCallback';
import Dashboard from './pages/Dashboard';
import Sales from './pages/Sales';
import Inventory from './pages/Inventory';
import LoginNew from './pages/LoginNew';
import RegisterNew from './pages/RegisterNew';
import ResetPassword from './pages/ResetPassword';
import ProfileSettings from './pages/ProfileSettings';
import MedicineInventory from './pages/MedicineInventory';

// Protected Route Component
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated } = useAuth();

  return isAuthenticated ? children : <Navigate to="/login" />;
};

// Public Route Component (redirect if already logged in)
const PublicRoute = ({ children }) => {
  const { isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to="/dashboard" />;
  }

  return children;
};

/**
 * Main App Component
 * Handles routing and layout for the MediTrack application
 * Medical Store Management System
 */
function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <div className="App">
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 5000,
                style: {
                  background: '#363636',
                  color: '#fff',
                },
                success: {
                  duration: 5000,
                  iconTheme: {
                    primary: '#10B981',
                    secondary: '#fff',
                  },
                },
                error: {
                  duration: 5000,
                  iconTheme: {
                    primary: '#EF4444',
                    secondary: '#fff',
                  },
                },
              }}
            />
            <Routes>
              {/* Landing Page */}
              <Route path="/" element={<LandingPage />} />

              {/* Auth Callback for Google OAuth */}
              <Route path="/auth/callback" element={<AuthCallback />} />

              {/* Public routes */}
              <Route path="/login" element={
                <PublicRoute>
                  <LoginNew />
                </PublicRoute>
              } />
              <Route path="/register" element={
                <PublicRoute>
                  <RegisterNew />
                </PublicRoute>
              } />
              <Route path="/reset-password/:token" element={<ResetPassword />} />

              {/* Protected retailer routes with layout */}
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <>
                    <DashboardLayout />
                    <FloatingChatbot />
                  </>
                </ProtectedRoute>
              }>
                <Route index element={<Dashboard />} />
                <Route path="sales" element={<Sales />} />
                <Route path="inventory" element={<Inventory />} />
                <Route path="medicines" element={<MedicineInventory />} />
                <Route path="profile" element={<ProfileSettings />} />
                <Route path="profile-settings" element={<ProfileSettings />} />
              </Route>
            </Routes >
          </div >
        </Router >
      </AuthProvider >
    </ThemeProvider >
  );
}

export default App;
