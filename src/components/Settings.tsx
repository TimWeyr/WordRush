// Settings Modal Component
// Allows user to set username, gameplay settings, and export PDF

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/infra/auth/AuthContext';
import { useToast } from './Toast/ToastContainer';
import { useLocalToast } from './Toast/useLocalToast';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import type { UISettings, GameplaySettings, GameplayPreset } from '@/types/progress.types';
import { getCurrentPdfSelection } from '@/utils/pdfSelection';
import { GAMEPLAY_PRESETS, DEFAULT_GAMEPLAY_SETTINGS } from '@/config/gameplayPresets';
import './Settings.css';

interface SettingsProps {
  onProgress?: () => void;
  isOpen: boolean;
  onClose: () => void;
}

type TabType = 'settings' | 'gameplay' | 'export';

/** Nutzerlesbare Release-Info (bei Release manuell anpassen) */
const APP_VERSION = '0.8.7';
const APP_LAST_UPDATE_LABEL = '2. Apr. 2026';

export const Settings: React.FC<SettingsProps> = ({ isOpen, onProgress, onClose: closeSettings }) => {
  const navigate = useNavigate();
  const { user, isVerified, signOut } = useAuth();
  const { showToast } = useToast();
  const feedback = useLocalToast();
  const onClose = () => {
    feedback.clear();
    closeSettings();
  };
  
  const [activeTab, setActiveTab] = useState<TabType>('settings');
  const [username, setUsername] = useState<string>('');
  const [itemOrder, setItemOrder] = useState<'default' | 'random' | 'worst-first-unplayed' | 'newest-first'>('default');
  const [gameMode, setGameMode] = useState<'lernmodus' | 'shooter'>('shooter');
  const [gameplaySettings, setGameplaySettings] = useState<GameplaySettings>(DEFAULT_GAMEPLAY_SETTINGS);
  const [loading, setLoading] = useState(true);
  
  // Export state
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [exportScope, setExportScope] = useState<string>('');

  const modal = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = modal.current;
    if (!isOpen || !node) return;
    node.showModal();
    return () => node.close();
  }, [isOpen]);

  // Load settings on open
  useEffect(() => {
    if (isOpen) {
      loadSettings();
      loadExportScope();
    }
  }, [isOpen]);

  const loadExportScope = async () => {
    try {
      const selection = getCurrentPdfSelection();
      if (selection && selection.universeId) {
        if (selection.chapterId && selection.themeId) {
          setExportScope(`Planet: ${selection.themeId} - ${selection.chapterId}`);
        } else if (selection.themeId) {
          setExportScope(`Planet: ${selection.themeId} (alle Kapitel)`);
        } else if (selection.universeId) {
          setExportScope(`Universum: ${selection.universeId} (alle Planeten)`);
        } else {
          setExportScope('Keine Auswahl');
        }
      } else {
        setExportScope('Keine Auswahl gefunden');
      }
    } catch (error) {
      setExportScope('Fehler beim Laden');
    }
  };

  const handleExportPDF = async () => {
    setExportLoading(true);
    setExportError(null);
    setExportSuccess(false);

    try {
      const { pdfExporter } = await import('@/utils/PDFExporter');
      await pdfExporter.generatePDF();
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unbekannter Fehler beim PDF-Export';
      setExportError(errorMessage);
    } finally {
      setExportLoading(false);
    }
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      const settings = await localProgressProvider.getUISettings();
      const savedUsername = localProgressProvider.getUsername();
      
      setItemOrder(settings.itemOrder || 'default');
      setGameMode(settings.gameMode || 'shooter'); // Default: shooter
      setGameplaySettings(settings.gameplaySettings || DEFAULT_GAMEPLAY_SETTINGS);
      setUsername(savedUsername || '');
    } catch (error) {
      console.error('Failed to load settings:', error);
    } finally {
      setLoading(false);
    }
  };

  // Handle preset button click
  const handlePresetClick = (preset: GameplayPreset) => {
    const presetConfig = GAMEPLAY_PRESETS[preset];
    setGameplaySettings({
      ...presetConfig,
      showFeedback: gameplaySettings.showFeedback ?? true,
      showCorrectShot: gameplaySettings.showCorrectShot ?? true,
      showDistractorCollision: gameplaySettings.showDistractorCollision ?? true,
      showCorrectCollect: gameplaySettings.showCorrectCollect ?? false,
      showDistractorShot: gameplaySettings.showDistractorShot ?? false,
      pauseOnContextMessages: gameplaySettings.pauseOnContextMessages ?? false
    });
    
  };

  // Handle slider change - sets preset to 'custom'
  const handleSliderChange = (key: keyof GameplaySettings, value: number) => {
    setGameplaySettings(prev => ({
      ...prev,
      preset: 'custom',
      [key]: value
    }));
  };

  // Handle checkbox change (currently unused - feedback settings in ContextPauseOverlay)
  // const handleCheckboxChange = (key: 'showFeedback' | 'showCorrectShot' | 'showDistractorCollision' | 'showCorrectCollect' | 'showDistractorShot' | 'pauseOnContextMessages', value: boolean) => {
  //   setGameplaySettings(prev => ({
  //     ...prev,
  //     [key]: value
  //   }));
  // };

  const handleLogout = async () => {
    try {
      await signOut();
      showToast('Abgemeldet.', 'success');
      onClose();
      navigate('/');
    } catch (error) {
      feedback.show('Abmelden fehlgeschlagen.', 'error');
      console.error('Logout error:', error);
    }
  };

  const handleSave = async () => {
    try {
      // Save username (Display Name)
      if (username.trim()) {
        localProgressProvider.saveUsername(username.trim());
      }

      // Save all settings
      const settings = await localProgressProvider.getUISettings();
      const updatedSettings: UISettings = {
        ...settings,
        itemOrder,
        gameMode,
        gameplaySettings
      };
      await localProgressProvider.saveUISettings(updatedSettings);

      showToast('Einstellungen gespeichert.', 'success');
      onClose();
    } catch (error) {
      feedback.show('Speichern fehlgeschlagen.', 'error');
      console.error('Failed to save settings:', error);
    }
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <dialog ref={modal} className="settings-backdrop" aria-labelledby="preferences-heading"
      onCancel={e => { e.preventDefault(); onClose(); }} onClick={handleBackdropClick}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2 id="preferences-heading">Einstellungen</h2>
          <button className="settings-close" aria-label="Einstellungen schließen" onClick={onClose}>×</button>
        </div>

        {/* Tab Navigation */}
        <div className="settings-tabs">
          <button
            aria-pressed={activeTab === 'settings'}
            className={`settings-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            Allgemein
          </button>
          <button
            aria-pressed={activeTab === 'gameplay'}
            className={`settings-tab ${activeTab === 'gameplay' ? 'active' : ''}`}
            onClick={() => setActiveTab('gameplay')}
          >
            Spiel
          </button>
          <button
            aria-pressed={activeTab === 'export'}
            className={`settings-tab ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => setActiveTab('export')}
          >
            Export
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'settings' && (
          <>
            {loading ? (
              <div className="settings-loading">Wird geladen …</div>
            ) : (
              <div className="settings-content">
                {onProgress && <button className="open-progress" onClick={() => { onClose(); onProgress(); }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                    <path d="M4 5h10M4 12h16M4 19h6"/>
                  </svg>
                  Lernfortschritt <span>›</span>
                </button>}
                {/* Auth Status */}
                {user ? (
                  <div className="settings-group auth-status">
                    <div className="auth-info">
                      <div className="auth-email">
                        <div>
                          <div className="auth-label">
                            {isVerified ? 'Verifizierter Account' : 'Account (nicht verifiziert)'}
                          </div>
                          <div className="auth-value">{user.email}</div>
                        </div>
                      </div>
                      <button className="logout-button" onClick={handleLogout}>
                        Abmelden
                      </button>
                    </div>
                    {!isVerified && (
                      <div className="verification-notice">
                        Bestätige deine E-Mail für den Zugriff auf den Editor und alle Inhalte.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="settings-group guest-notice">
                    <div className="guest-info">
                      Du spielst als <strong>Gast</strong>
                    </div>
                    <p>Als Gast kannst du die frei verfügbaren Runden spielen.</p>
                    <button
                      className="login-button"
                      onClick={() => {
                        onClose();
                        navigate('/login');
                      }}
                    >
                      Anmelden oder registrieren
                    </button>
                  </div>
                )}

                {/* Display Name */}
                <div className="settings-group">
                  <label htmlFor="username">Anzeigename <small>(optional)</small></label>
                  <input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Dein Anzeigename"
                    maxLength={50}
                  />
                  <small>Für die Bestenliste und den PDF-Export</small>
                </div>

                <div className="settings-group">
                  <label htmlFor="itemOrder">Reihenfolge der Runden</label>
                  <select
                    id="itemOrder"
                    value={itemOrder}
                    onChange={(e) => setItemOrder(e.target.value as 'default' | 'random' | 'worst-first-unplayed' | 'newest-first')}
                  >
                    <option value="default">Standard</option>
                    <option value="random">Zufällig</option>
                    <option value="worst-first-unplayed">Schlechte Scores zuerst, dann ungespielte</option>
                    <option value="newest-first">Neueste zuerst</option>
                    <option value="easiest-first">Leichteste zuerst</option>
                  </select>
                </div>

                <div className="settings-group">
                  <label>Spielmodus</label>
                  <div className="mode-options" role="group" aria-label="Spielmodus">
                    {(['lernmodus', 'shooter'] as const).map(mode => (
                      <button key={mode} type="button" onClick={() => setGameMode(mode)} aria-pressed={gameMode === mode}>
                        {mode === 'lernmodus' ? 'Lernmodus' : 'Shooter'}
                      </button>
                    ))}
                  </div>
                  <small>{gameMode === 'lernmodus'
                    ? 'Farben helfen dir beim Zuordnen. Du erhältst 10 % der Punkte.'
                    : 'Alle Wörter sehen gleich aus. Du erhältst die volle Punktzahl.'}</small>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'gameplay' && (
          <div className="settings-content gameplay-settings">
            <div className="settings-group">
              <label>Schwierigkeit</label>
              <div className="preset-buttons">
                <button
                  aria-pressed={gameplaySettings.preset === 'zen'}
                  className={`preset-button zen ${gameplaySettings.preset === 'zen' ? 'active' : ''}`}
                  onClick={() => handlePresetClick('zen')}
                  title="Keine Bewegung, alle Objekte sofort sichtbar"
                >
                  <span className="preset-name">Zen</span>
                </button>
                <button
                  aria-pressed={gameplaySettings.preset === 'easy'}
                  className={`preset-button easy ${gameplaySettings.preset === 'easy' ? 'active' : ''}`}
                  onClick={() => handlePresetClick('easy')}
                  title="Langsam, wenige Objekte, einfach"
                >
                  <span className="preset-name">Easy</span>
                </button>
                <button
                  aria-pressed={gameplaySettings.preset === 'medium'}
                  className={`preset-button medium ${gameplaySettings.preset === 'medium' ? 'active' : ''}`}
                  onClick={() => handlePresetClick('medium')}
                  title="Normale Geschwindigkeit"
                >
                  <span className="preset-name">Medium</span>
                </button>
                <button
                  aria-pressed={gameplaySettings.preset === 'hard'}
                  className={`preset-button hard ${gameplaySettings.preset === 'hard' ? 'active' : ''}`}
                  onClick={() => handlePresetClick('hard')}
                  title="Schnell, viele Objekte, herausfordernd"
                >
                  <span className="preset-name">Hard</span>
                </button>
              </div>
              <small aria-live="polite">{({
                zen: 'Die Wörter bleiben stehen.', easy: 'Langsam · bis zu 6 Wörter',
                medium: 'Mittleres Tempo · bis zu 10 Wörter', hard: 'Schnell · bis zu 16 Wörter',
                custom: 'Individuell angepasst',
              })[gameplaySettings.preset]}</small>
            </div>
            {/* Sliders */}
            <div className="settings-group">
              <label htmlFor="opt-objectSpeed">Geschwindigkeit<output>{gameplaySettings.objectSpeed} %</output></label>
              <div className="slider-container">
                <input
                  id="opt-objectSpeed" type="range"
                  min="0"
                  max="100"
                  value={gameplaySettings.objectSpeed}
                  onChange={(e) => handleSliderChange('objectSpeed', parseInt(e.target.value))}
                  className="gameplay-slider speed-slider"
                />
                <div className="slider-labels">
                  <span>0 (Zen)</span>
                  <span>50</span>
                  <span>100 (Max)</span>
                </div>
              </div>
            </div>

            <div className="settings-group">
              <label htmlFor="opt-spawnRate">Häufigkeit neuer Wörter<output>{gameplaySettings.spawnRate} %</output></label>
              <div className="slider-container">
                <input
                  id="opt-spawnRate" type="range"
                  min="0"
                  max="100"
                  value={gameplaySettings.spawnRate}
                  onChange={(e) => handleSliderChange('spawnRate', parseInt(e.target.value))}
                  className="gameplay-slider spawn-slider"
                />
                <div className="slider-labels">
                  <span>0 (Sofort)</span>
                  <span>50</span>
                  <span>100 (Schnell)</span>
                </div>
              </div>
            </div>

            <div className="settings-group">
              <label htmlFor="opt-maxCorrect">Lösungen<output>{gameplaySettings.maxCorrect === 10 ? 'Alle' : gameplaySettings.maxCorrect}</output></label>
              <div className="slider-container">
                <input
                  id="opt-maxCorrect" type="range"
                  min="1"
                  max="10"
                  value={gameplaySettings.maxCorrect}
                  onChange={(e) => handleSliderChange('maxCorrect', parseInt(e.target.value))}
                  className="gameplay-slider correct-slider"
                />
                <div className="slider-labels">
                  <span>1</span>
                  <span>5</span>
                  <span>Alle</span>
                </div>
              </div>
              {gameplaySettings.maxCorrect < 10 && (
                <small className="slider-hint">Pro Runde bis zu {gameplaySettings.maxCorrect} Lösungen</small>
              )}
            </div>

            <div className="settings-group">
              <label htmlFor="opt-maxDistractors">Ablenker<output>{gameplaySettings.maxDistractors === 10 ? 'Alle' : gameplaySettings.maxDistractors}</output></label>
              <div className="slider-container">
                <input
                  id="opt-maxDistractors" type="range"
                  min="1"
                  max="10"
                  value={gameplaySettings.maxDistractors}
                  onChange={(e) => handleSliderChange('maxDistractors', parseInt(e.target.value))}
                  className="gameplay-slider distractor-slider"
                />
                <div className="slider-labels">
                  <span>1</span>
                  <span>5</span>
                  <span>Alle</span>
                </div>
              </div>
              {gameplaySettings.maxDistractors > 3 && gameplaySettings.maxDistractors < 10 && (
                <small className="slider-hint">Manche Runden enthalten weniger Ablenker.</small>
              )}
              {gameplaySettings.maxDistractors <= 3 && (
                <small className="slider-hint">Pro Runde bis zu {gameplaySettings.maxDistractors} Ablenker</small>
              )}
            </div>

            <div className="settings-group">
              <label htmlFor="opt-animationIntensity">Animationen<output>{gameplaySettings.animationIntensity}</output></label>
              <div className="slider-container">
                <input
                  id="opt-animationIntensity" type="range"
                  min="0"
                  max="10"
                  value={gameplaySettings.animationIntensity}
                  onChange={(e) => handleSliderChange('animationIntensity', parseInt(e.target.value))}
                  className="gameplay-slider animation-slider"
                />
                <div className="slider-labels">
                  <span>0 (Aus)</span>
                  <span>5</span>
                  <span>10 (Max)</span>
                </div>
              </div>
              <small className="slider-hint">Bestimmt, wie stark sich der Hintergrund bewegt.</small>
            </div>

            {/* Context Messages - See ContextPauseOverlay for feedback settings */}
            <div className="settings-group">
              <small>Die Rückmeldungen kannst du während des Spiels anpassen.</small>
            </div>
          </div>
        )}

        {activeTab === 'export' && (
          <div className="settings-content">
            <div className="settings-group">
              <label>Lernfortschritt als PDF</label>
              <div className="export-info">
                <p className="export-scope">
                  <strong>{exportScope}</strong>
                </p>
                <p className="export-description">
                  Das PDF enthält die Runden, Lösungen und Ablenker mit deinem aktuellen Punktestand. Angemeldet steht davor eine kurze Übersicht aus deinen Spielzügen.
                </p>
              </div>
            </div>

            {exportError && (
              <div className="export-error">
                {exportError}
              </div>
            )}

            {exportSuccess && (
              <div className="export-success">
                PDF erstellt
              </div>
            )}

            <div className="settings-actions">
              <button
                className="settings-save"
                onClick={handleExportPDF}
                disabled={exportLoading}
              >
                {exportLoading ? 'PDF wird erstellt …' : 'PDF herunterladen'}
              </button>
              <button className="settings-cancel" onClick={onClose}>
                Schließen
              </button>
            </div>
          </div>
        )}

        {!loading && activeTab !== 'export' && (
          <div className="settings-actions">
            <button className="settings-save" onClick={handleSave}>Speichern</button>
            <button className="settings-cancel" onClick={onClose}>Abbrechen</button>
          </div>
        )}

        <p className="settings-app-meta">
          <button type="button" className="settings-editor-link" onClick={() => navigate('/editor')}>
            WordRush
          </button>
          {' '}{APP_VERSION} · Stand {APP_LAST_UPDATE_LABEL}
        </p>
      </div>
      {feedback.toast}
    </dialog>
  );
};

