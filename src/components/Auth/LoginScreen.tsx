// LoginScreen - Authentication UI with Login/Register Toggle
// Handles email/password auth with inline validation and forgot password modal

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '@/infra/auth/AuthContext';
import { useToast } from '../Toast/ToastContainer';
import { beginGoogle, finishGoogle, googleAvailable } from '@/infra/auth/google';
import { loginDestination, loginPath } from '@/infra/auth/loginPath';
import './LoginScreen.css';

export function GoogleReturn() {
  const navigate = useNavigate();
  const attempt = useRef<ReturnType<typeof finishGoogle> | null>(null);
  useEffect(() => {
    // React StrictMode replays effects. A code can only be used once.
    let active = true;
    attempt.current ??= finishGoogle(new URL(window.location.href));
    window.history.replaceState(window.history.state, '', window.location.pathname);
    void attempt.current.then(({ destination, error }) => {
      if (!active) return;
      if (error) navigate(loginPath(destination), { replace: true, state: { googleError: error } });
      else navigate(destination, { replace: true });
    });
    return () => { active = false; };
  }, [navigate]);

  return <div className="login-screen" role="status">Anmeldung wird abgeschlossen …</div>;
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.21 3.32v2.76h3.57c2.09-1.92 3.28-4.75 3.28-8.09Z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/>
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88l3.69-2.84Z"/>
      <path fill="#EA4335" d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"/>
    </svg>
  );
}

type TabType = 'login' | 'register';

export const LoginScreen = () => {
  const [activeTab, setActiveTab] = useState<TabType>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const location = useLocation();
  const [error, setError] = useState<string | null>(location.state?.googleError ?? null);
  const [google, setGoogle] = useState<'checking' | 'enabled' | 'disabled' | 'offline'>('checking');
  const [leaving, setLeaving] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = loginDestination(searchParams.get('redirect'));

  useEffect(() => {
    const controller = new AbortController();
    const check = () => {
      setLeaving(false);
      void googleAvailable(controller.signal).then(enabled => {
        if (!controller.signal.aborted) setGoogle(enabled ? 'enabled' : 'disabled');
      }).catch(() => {
        if (!controller.signal.aborted) setGoogle('offline');
      });
    };
    check();
    window.addEventListener('pageshow', check);
    window.addEventListener('online', check);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', check);
      window.removeEventListener('online', check);
    };
  }, []);

  const handleGoogle = async () => {
    if (leaving || loading || google !== 'enabled') return;
    setError(null);
    setLeaving(true);
    try {
      window.location.assign(await beginGoogle(redirectTo));
    } catch {
      setLeaving(false);
      setError('Google konnte nicht geöffnet werden. Bitte versuche es noch einmal.');
    }
  };

  const { signIn, signUp, resetPassword } = useAuth();
  const { showToast } = useToast();

  const validateEmail = (email: string): boolean => {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  };

  const validatePassword = (password: string): boolean => {
    return password.length >= 6;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || leaving) return;
    setError(null);

    // Validation
    if (!validateEmail(email)) {
      setError('Bitte gib eine gültige E-Mail-Adresse ein');
      return;
    }

    if (!validatePassword(password)) {
      setError('Passwort muss mindestens 6 Zeichen lang sein');
      return;
    }

    setLoading(true);

    try {
      if (activeTab === 'login') {
        // Login
        const { error: signInError } = await signIn(email, password);
        if (signInError) {
          setError(signInError.message || 'Login fehlgeschlagen');
        } else {
          showToast('Login erfolgreich! 🎉', 'success');
          navigate(redirectTo, { replace: true });
        }
      } else {
        // Register
        const { error: signUpError } = await signUp(email, password);
        if (signUpError) {
          setError(signUpError.message || 'Registrierung fehlgeschlagen');
        } else {
          showToast(
            'Account erstellt! Bitte überprüfe deine E-Mail zur Verifizierung. 📧',
            'success',
            5000
          );
          // Nach Registrierung kann User freeTier spielen, auch ohne Verifikation
          navigate(redirectTo, { replace: true });
        }
      }
    } catch (err) {
      setError('Ein unerwarteter Fehler ist aufgetreten');
      console.error('Auth error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!validateEmail(resetEmail)) {
      showToast('Bitte gib eine gültige E-Mail-Adresse ein', 'error');
      return;
    }

    const { error } = await resetPassword(resetEmail);
    if (error) {
      showToast(error.message || 'Fehler beim Passwort-Reset', 'error');
    } else {
      showToast(
        'Passwort-Reset-Link wurde gesendet! Bitte prüfe dein E-Mail-Postfach. 📧',
        'success',
        5000
      );
      setShowForgotPassword(false);
      setResetEmail('');
    }
  };

  return (
    <div className="login-screen">
      <div className="login-container">
        <div className="login-header">
          <h1>WordRush</h1>
          <p>Dein Konto für alle Galaxien</p>
        </div>

        {error && <div role="alert" className="login-error">{error}</div>}
        <button type="button" className="google-login" onClick={handleGoogle}
          aria-describedby="google-status" disabled={google !== 'enabled' || loading || leaving}>
          <GoogleIcon />
          {leaving ? 'Google wird geöffnet …' : 'Mit Google anmelden'}
        </button>
        <div id="google-status" role="status">
          {google === 'disabled' && 'Google ist noch nicht freigeschaltet.'}
          {google === 'offline' && 'Google ist momentan nicht erreichbar.'}
        </div>
        <div className="login-divider">oder mit E-Mail</div>
        <div className="login-tabs">
          <button
            className={`login-tab ${activeTab === 'login' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('login');
              setError(null);
            }}
          >
            Anmelden
          </button>
          <button
            className={`login-tab ${activeTab === 'register' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('register');
              setError(null);
            }}
          >
            Registrieren
          </button>
        </div>

        {/* Form */}
        <form className="login-form" onSubmit={handleSubmit}>

          <div className="login-field">
            <label htmlFor="email">E-Mail</label>
            <input
              id="email"
              autoComplete="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="deine@email.de"
              disabled={loading || leaving}
              required
            />
          </div>

          <div className="login-field">
            <label htmlFor="password">Passwort</label>
            <input
              id="password"
              autoComplete={activeTab === 'login' ? 'current-password' : 'new-password'}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mindestens 6 Zeichen"
              disabled={loading || leaving}
              required
            />
          </div>

          {activeTab === 'login' && (
            <button
              type="button"
              className="forgot-password-link"
              onClick={() => setShowForgotPassword(true)}
            >
              Passwort vergessen?
            </button>
          )}

          <button type="submit" className="login-submit" disabled={loading || leaving}>
            {loading
              ? '⏳ Bitte warten...'
              : activeTab === 'login'
              ? 'Anmelden'
              : 'Konto erstellen'}
          </button>
        </form>

        {activeTab === 'register' && (
          <p className="login-email-note">Wir senden dir einen Link zur Bestätigung deiner E-Mail-Adresse.</p>
        )}

        {/* Back to Game */}
        <button className="back-to-game" onClick={() => navigate('/')}>
          ← Zurück zur Galaxie
        </button>
      </div>

      {/* Forgot Password Modal */}
      {showForgotPassword && (
        <div
          className="forgot-password-overlay"
          onClick={() => setShowForgotPassword(false)}
        >
          <div
            className="forgot-password-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Passwort zurücksetzen</h2>
            <p>Gib deine E-Mail-Adresse ein. Du erhältst einen Reset-Link.</p>
            <input
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="deine@email.de"
            />
            <div className="forgot-password-actions">
              <button onClick={() => setShowForgotPassword(false)}>
                Abbrechen
              </button>
              <button
                className="primary"
                onClick={handleForgotPassword}
              >
                Reset-Link senden
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

