import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEFAULT_ROLE_PERMISSIONS, hasModulePermission } from '../utils/calculations';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const loadContextData = useCallback(async (userId) => {
    if (!supabase || !userId) {
      setProfile(null);
      return;
    }

    try {
      const [profRes, setRes, prodRes] = await Promise.all([
        supabase.from('users').select('*').eq('id', userId).maybeSingle(),
        supabase.from('factory_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('products').select('*').order('name'),
      ]);

      if (profRes.error) throw profRes.error;
      setProfile(profRes.data);

      if (!setRes.error && setRes.data) {
        setSettings(setRes.data);
      }
      if (!prodRes.error && prodRes.data) {
        setProducts(prodRes.data);
      }
    } catch (err) {
      setAuthError(err.message || 'Failed to load user profile and factory settings.');
    }
  }, []);

  const refreshGlobals = useCallback(async () => {
    if (!supabase || !session?.user?.id) return;
    await loadContextData(session.user.id);
  }, [loadContextData, session?.user?.id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
        setLoading(false);
        return;
      }
      setSession(data.session);
      if (data.session?.user?.id) {
        await loadContextData(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      if (newSession?.user?.id) {
        await loadContextData(newSession.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadContextData]);

  const signIn = async (email, password) => {
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const signUp = async ({ email, password, fullName, phone }) => {
    setAuthError(null);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          phone,
        },
      },
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  };

  const hasAccess = useCallback(
    (moduleKey) => {
      const role = profile?.role;
      const customPerms = settings?.role_permissions || DEFAULT_ROLE_PERMISSIONS;
      return hasModulePermission(role, moduleKey, customPerms);
    },
    [profile?.role, settings?.role_permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        profile,
        settings,
        products,
        loading,
        authError,
        isConfigured: isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
        refreshGlobals,
        hasAccess,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
