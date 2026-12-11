import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Session, User } from "@supabase/supabase-js";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isEditor: boolean;
  isAdmin: boolean;
  /** Any workspace role (admin, editor or trainer). Expert portal accounts have none. */
  hasRole: boolean;
  roleLoading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditor, setIsEditor] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasRole, setHasRole] = useState(false);
  const [roleLoading, setRoleLoading] = useState(false);
  const [roleUserId, setRoleUserId] = useState<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
    });
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setUser(s?.user ?? null);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const userId = user?.id;
  useEffect(() => {
    let active = true;
    // Keyed on the user id: returning to the tab re-emits the session with a new user object,
    // and re-reading roles then would blank every open form behind the loading screen.
    if (!userId) {
      setIsEditor(false);
      setIsAdmin(false);
      setHasRole(false);
      setRoleUserId(null);
      setRoleLoading(false);
      return;
    }
    setRoleLoading(true);
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .then(({ data }) => {
        if (!active) return;
        const roles = (data ?? []).map((r: { role: string }) => r.role);
        setIsEditor(roles.includes("admin") || roles.includes("editor"));
        setIsAdmin(roles.includes('admin'));
        setHasRole(roles.length > 0);
        setRoleUserId(userId);
        setRoleLoading(false);
      });
    return () => { active = false; };
  }, [userId]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user, loading, hasRole: hasRole && roleUserId === user?.id, isAdmin: isAdmin && roleUserId === user?.id, isEditor: isEditor && roleUserId === user?.id, roleLoading: roleLoading || (!!user && roleUserId !== user.id), signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
