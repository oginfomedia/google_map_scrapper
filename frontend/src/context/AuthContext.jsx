import { createContext, useContext, useEffect, useState } from 'react';
import * as authApi from '../api/authApi';
import { AUTH_UNAUTHORIZED_EVENT } from '../api/client';

const AuthContext = createContext(null);

export const isTestingMode = Boolean(
  import.meta.env.DEV &&
    (import.meta.env.VITE_TESTING_MODE === 'true' ||
      (typeof __APP_TESTING_MODE__ !== 'undefined' && __APP_TESTING_MODE__))
);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testingBypassEnabled, setTestingBypassEnabled] = useState(isTestingMode);
  const [sessionMessage, setSessionMessage] = useState('');

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('maplead_token');

    if (!token && !isTestingMode) {
      setUser(null);
      setLoading(false);
    } else {
      authApi
        .fetchProfile()
        .then((profile) => {
          if (!active) return;
          setUser(profile);
          setSessionMessage('');
        })
        .catch((err) => {
          if (!active) return;
          localStorage.removeItem('maplead_token');
          setUser(null);
          if (err?.response?.status === 401) {
            setTestingBypassEnabled(false);
            if (token) {
              setSessionMessage(
                err?.response?.data?.error?.message ||
                  'Your session has expired. Please sign in again.'
              );
            }
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    function handleUnauthorized(event) {
      if (!active) return;
      localStorage.removeItem('maplead_token');
      setTestingBypassEnabled(false);
      setUser(null);
      setLoading(false);
      if (event?.detail?.hadToken || event?.detail?.code === 'TOKEN_EXPIRED') {
        setSessionMessage(
          event?.detail?.message || 'Your session has expired. Please sign in again.'
        );
      }
    }

    function handleStorageChange(event) {
      if (!active || event.key !== 'maplead_token') return;
      if (!event.newValue) {
        setUser(null);
      }
    }

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      active = false;
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  async function login(credentials) {
    const data = await authApi.loginUser(credentials);
    localStorage.setItem('maplead_token', data.token);
    setSessionMessage('');
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    const data = await authApi.registerUser(payload);
    localStorage.setItem('maplead_token', data.token);
    setSessionMessage('');
    setUser(data.user);
    return data.user;
  }

  async function updateProfile(payload) {
    const updatedUser = await authApi.updateProfile(payload);
    setUser(updatedUser);
    return updatedUser;
  }

  function logout() {
    localStorage.removeItem('maplead_token');
    setSessionMessage('');
    setTestingBypassEnabled(false);
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isTestingMode: testingBypassEnabled,
        sessionMessage,
        clearSessionMessage: () => setSessionMessage(''),
        login,
        register,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
