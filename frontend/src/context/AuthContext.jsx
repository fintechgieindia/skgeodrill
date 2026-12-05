import React, { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';
import { hasGlobalDataScope, hasModuleAccess } from '../utils/permissions';

const AuthContext = import.meta.hot?.data?.AuthContext || createContext(null);
if (import.meta.hot) {
  import.meta.hot.data.AuthContext = AuthContext;
}

const DEFAULT_COMPANY = {
  company_name: 'SK Geo Drill',
  short_name: 'SK',
  tagline: 'Vehicle & Export ERP',
  logo_data: null,
  favicon_data: null,
  email: '',
  phone: '',
  website: '',
  gst_number: '',
  address: '',
  city: '',
  state: '',
  country: 'India',
  postal_code: '',
  sidebar_color: '#0F172A',
  sidebar_accent_color: '#2563EB',
  header_color: '#FFFFFF'
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('di_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [company, setCompany] = useState(() => {
    try {
      const saved = localStorage.getItem('di_company');
      return saved ? { ...DEFAULT_COMPANY, ...JSON.parse(saved) } : DEFAULT_COMPANY;
    } catch {
      return DEFAULT_COMPANY;
    }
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

  const updateUser = (nextUser) => {
    setUser(nextUser);
    if (nextUser) {
      localStorage.setItem('di_user', JSON.stringify(nextUser));
    } else {
      localStorage.removeItem('di_user');
    }
  };

  const applyFavicon = (iconHref) => {
    let link = document.getElementById('app-favicon') || document.querySelector('link[rel*="icon"]');
    if (!iconHref) {
      if (link) link.removeAttribute('href');
      return;
    }
    if (!link) {
      link = document.createElement('link');
      link.id = 'app-favicon';
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = iconHref;
  };

  const applyCompany = (nextCompany) => {
    const merged = { ...DEFAULT_COMPANY, ...(nextCompany || {}) };
    setCompany(merged);
    try {
      localStorage.setItem('di_company', JSON.stringify(merged));
    } catch {
      // ignore storage quota errors for large logos
    }
    const brandName = merged.company_name || 'SK Geo Drill';
    const sub = merged.tagline || 'Global Vehicle & Parts Export Management';
    document.title = `${brandName} — ${sub}`;
    applyFavicon(merged.favicon_data || merged.logo_data || '');
    return merged;
  };

  const refreshCompany = async () => {
    try {
      const res = await api.get('/settings/company');
      if (res.data?.company) {
        return applyCompany(res.data.company);
      }
    } catch {
      // keep cached/default company info
    }
    return company;
  };

  useEffect(() => {
    applyFavicon(company?.favicon_data || company?.logo_data || '');
    refreshUser();
    refreshCompany();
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
        updateUser,
        company,
        updateCompany: applyCompany,
        refreshCompany,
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
