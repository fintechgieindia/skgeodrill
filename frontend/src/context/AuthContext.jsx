import React, { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';
import { hasGlobalDataScope, hasModuleAccess } from '../utils/permissions';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('di_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);
  const [badges, setBadges] = useState({
    lowStock: 0,
    pendingRequests: 0,
    inTransit: 0,
    pendingPOs: 0
  });

  const refreshUser = async () => {
    const token = localStorage.getItem('di_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      localStorage.setItem('di_user', JSON.stringify(res.data.user));
    } catch {
      localStorage.removeItem('di_token');
      localStorage.removeItem('di_user');
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const refreshBadges = async () => {
    if (!localStorage.getItem('di_token')) return;
    try {
      const res = await api.get('/dashboard/overview');
      const k = res.data.kpis || {};
      setBadges({
        lowStock: Number(k.low_stock_alerts_count || 0),
        pendingRequests: Number(k.pending_requests_count || 0),
        inTransit: Number(k.in_transit_shipments_count || 0),
        pendingPOs: Number(k.pending_pos_count || 0)
      });
    } catch {
      // ignore badge fetch errors
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  useEffect(() => {
    if (user) {
      refreshBadges();
    }
  }, [user?.id]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('di_token', res.data.token);
    localStorage.setItem('di_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('di_token');
    localStorage.removeItem('di_user');
    setUser(null);
  };

  const isOwner = user?.role_code === 'owner';
  const isGlobalScope = hasGlobalDataScope(user);
  const isIndiaManager = !isOwner && isGlobalScope;
  const isWarehouseManager = !!user && !isOwner && !isGlobalScope;
  const hasModule = (modKey) => hasModuleAccess(user, modKey);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        badges,
        refreshBadges,
        refreshUser,
        login,
        logout,
        isOwner,
        isIndiaManager,
        isWarehouseManager,
        isGlobalScope,
        hasModule
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
