import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  fetchCurrentUserProfile,
  getIdToken,
  signInWithGoogle as firebaseGoogleSignIn,
  signOutUser,
  subscribeToAuthState,
  syncUserProfile,
} from '../services/authService.js';
import {
  isFirebaseConfigured,
  missingFirebaseEnvVars,
} from '../services/firebase.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authActionLoading, setAuthActionLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadCanonicalProfile = useCallback(async (user) => {
    const idToken = await getIdToken(user);
    if (!idToken) {
      throw new Error('Unable to retrieve Firebase ID token.');
    }

    await syncUserProfile(idToken);
    const canonicalUser = await fetchCurrentUserProfile(idToken);
    return canonicalUser;
  }, []);

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToAuthState(async (user) => {
      if (!active) return;

      if (!user) {
        setFirebaseUser(null);
        setUserProfile(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setFirebaseUser(user);

      try {
        const canonicalUser = await loadCanonicalProfile(user);
        if (!active) return;
        setUserProfile(canonicalUser);
        setError(null);
      } catch (err) {
        if (!active) return;
        setUserProfile(null);
        setError(
          err.message || 'Unable to verify your CampusPulse profile with the backend.'
        );

        if (err.status === 403 || err.status === 401) {
          await signOutUser().catch(() => {});
          if (active) {
            setFirebaseUser(null);
          }
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadCanonicalProfile]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setAuthActionLoading(true);

    try {
      const user = await firebaseGoogleSignIn();
      return user;
    } catch (err) {
      setError(err.message || 'Google sign-in failed.');
      throw err;
    } finally {
      setAuthActionLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    setAuthActionLoading(true);

    try {
      await signOutUser();
      setFirebaseUser(null);
      setUserProfile(null);
    } catch (err) {
      setError(err.message || 'Sign-out failed.');
      throw err;
    } finally {
      setAuthActionLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return null;
    const idToken = await getIdToken(firebaseUser, true);
    const canonicalUser = await fetchCurrentUserProfile(idToken);
    setUserProfile(canonicalUser);
    return canonicalUser;
  }, [firebaseUser]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(
    () => ({
      firebaseUser,
      userProfile,
      role: userProfile?.role || null,
      loading,
      authActionLoading,
      error,
      isAuthenticated: Boolean(firebaseUser && userProfile),
      isFirebaseConfigured,
      missingFirebaseEnvVars,
      signInWithGoogle,
      signOut,
      refreshProfile,
      clearError,
    }),
    [
      firebaseUser,
      userProfile,
      loading,
      authActionLoading,
      error,
      signInWithGoogle,
      signOut,
      refreshProfile,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
