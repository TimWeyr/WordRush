/**
 * Game Start Screen Component
 *
 * Universal launch screen shown before starting any game session:
 * - Universe selection (all themes/chapters/items)
 * - Theme selection (all chapters/items)
 * - Chapter selection (all items)
 * - Level selection (filtered items)
 * - Single item selection
 *
 * Features:
 * - Dynamic statistics display (items count only for simplicity)
 * - Colored border based on Universe/Theme/Chapter colors
 * - Quick Settings (Game Mode, Preset, Item Order)
 * - Auth hint for locked content (FreeTier vs. Full)
 * - Confirmation + Cancel buttons
 * - Warning for large item counts (>200)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { gameLoginUrl } from '@/navigation/playLocation';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/infra/auth/AuthContext';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { Speaker } from '@/infra/speech';
import { speechLanguage, type Mission } from '@/logic/missions';
import { FeedbackOptions } from './FeedbackOptions';
import { GAMEPLAY_PRESETS, DEFAULT_GAMEPLAY_SETTINGS } from '@/config/gameplayPresets';
import { useLocalToast } from './Toast/useLocalToast';
import type { GameMode } from '@/types/game.types';
import type { GameplayPreset, GameplaySettings } from '@/types/progress.types';
import './GameStartScreen.css';

// ============================================================================
// TYPES
// ============================================================================

export interface GameStartScreenProps {
  details?: React.ReactNode;
  /** The selection brings its own order, so there is nothing to choose. */
  fixedOrder?: boolean;
  /** Offers the extra missions of this universe. Leave out where only the normal flight makes sense. */
  universeId?: string;
  /** Display name of the selection (e.g., "Psychiatrie", "ICD-10", "F32 Depression") */
  name: string;

  /** Total number of items that will be played */
  itemCount: number;

  /** Primary color for border and accents (from Universe/Theme/Chapter) */
  colorPrimary: string;

  /** Accent color for glow effects (optional, defaults to colorPrimary) */
  colorAccent?: string;

  /** Callback when user confirms start (receives current game mode and settings) */
  onConfirm: (gameMode: GameMode, itemOrder: 'default' | 'random' | 'worst-first-unplayed' | 'newest-first', preset: GameplayPreset) => void;

  /** Callback when user cancels */
  onCancel: () => void;

  /** Optional emoji/icon to display (defaults to 🚀) */
  icon?: string;

  /** Optional additional statistics to display */
  additionalStats?: Array<{
    value: number | string;
    label: string;
  }>;

  /** The boss is only fought in the other modes. */
  noDuel?: boolean;

  /** Optional: Number of FreeTier items (for auth hint) */
  freeTierItemCount?: number;

  /** Optional: Callback to open settings (if not provided, navigates to /settings) */
  onOpenSettings?: () => void;

  /** Optional: Callback when settings are closed (to reload settings) */
  onSettingsClosed?: () => void;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const GameStartScreen: React.FC<GameStartScreenProps> = ({
  name,
  itemCount,
  colorPrimary,
  colorAccent,
  onConfirm,
  onCancel,
  details,
  fixedOrder,
  noDuel,
  universeId,
  additionalStats = [],
  freeTierItemCount,
  onOpenSettings
}) => {
  const accentColor = colorAccent || colorPrimary;
  const navigate = useNavigate();
  const { user, loading: checkingAccount } = useAuth();
  const { show: showToast, toast } = useLocalToast();

  // ============================================================================
  // QUICK SETTINGS STATE
  // ============================================================================

  const [gameMode, setGameMode] = useState<GameMode>('shooter');
  const [gameplay, setGameplay] = useState(DEFAULT_GAMEPLAY_SETTINGS);
  const preset = gameplay.preset;
  const [mission, setMission] = useState<Mission>('standard');
  const hasMissions = !!speechLanguage(universeId);
  const [itemOrder, setItemOrder] = useState<'default' | 'random' | 'worst-first-unplayed' | 'newest-first'>('default');

  // Load current settings on mount and when settings might have changed
  const loadSettings = useCallback(async () => {
    try {
      const settings = await localProgressProvider.getUISettings();
      const saved = settings.gameMode || 'shooter';
      setGameMode(noDuel && saved === 'duell' ? 'shooter' : saved);
      setGameplay(settings.gameplaySettings);
      setItemOrder(settings.itemOrder || 'default');
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  }, [noDuel]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Save settings when changed
  const handleSettingsChange = async (
    newGameMode?: GameMode,
    newPreset?: GameplayPreset,
    newItemOrder?: 'default' | 'random' | 'worst-first-unplayed' | 'newest-first',
    feedback?: GameplaySettings
  ) => {
    try {
      const currentSettings = await localProgressProvider.getUISettings();

      const updatedSettings = {
        ...currentSettings,
        gameMode: newGameMode || gameMode,
        itemOrder: newItemOrder || itemOrder,
        gameplaySettings: newPreset
          ? { ...currentSettings.gameplaySettings, ...GAMEPLAY_PRESETS[newPreset] }
          : feedback ?? currentSettings.gameplaySettings,
      };
      await localProgressProvider.saveUISettings(updatedSettings);
      setGameplay(updatedSettings.gameplaySettings);

      // Update local state immediately so UI reflects the change
      if (newGameMode) {
        setGameMode(newGameMode);
        // The quiz is about reading fast, not about listening.
        if (newGameMode === 'duell' && mission === 'listen') setMission('standard');

        // Show toast notification for game mode change
        if (newGameMode === 'lernmodus') {
          showToast('Lösungen sind grün markiert.', 'success');
        } else if (newGameMode === 'shooter') {
          showToast('Zeig, was du gelernt hast!', 'success');
        }
      }
      if (newPreset) {


        // Show toast notification for preset change
        const presetMessages: Record<GameplayPreset, string> = {
          zen: 'Zen · Die Wörter stehen still.',
          easy: 'Easy · Langsam · Max. 6 Wörter',
          medium: 'Medium · Normal · Max. 10 Wörter',
          hard: 'Hard · Schnell · Max. 16 Wörter',
          custom: 'Benutzerdefinierte Einstellungen'
        };

        showToast(presetMessages[newPreset], 'info');
      }
      if (newItemOrder) {
        setItemOrder(newItemOrder);
      }
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  };

  // ============================================================================
  // AUTH HINT LOGIC
  // ============================================================================

  const guestCount = !checkingAccount && !user ? freeTierItemCount : undefined;
  const needsLogin = itemCount > 0 && guestCount === 0;
  const start = async () => {
    // Every flight chooses its mission, so an earlier one never carries over.
    if (mission === 'listen') Speaker.unlock();
    try {
      const settings = await localProgressProvider.getUISettings();
      await localProgressProvider.saveUISettings({ ...settings, mission });
    } catch (error) {
      console.error('Failed to save mission:', error);
    }
    onConfirm(gameMode, itemOrder, preset);
  };
  const signIn = () => navigate(gameLoginUrl());

  // ============================================================================
  // RENDER
  // ============================================================================

  const contentStyle = { '--launch-hue': accentColor } as React.CSSProperties;

  return (
    <>
    <div className="launch-overlay">
      <div className="launch-content mobile-optimized" style={contentStyle} role="dialog" aria-label="Flug vorbereiten">
        <div className="launch-scroll">
        <h1 className="launch-title">{name}</h1>

        <div className="launch-stats">
          <div className="stats-grid">
            {/* Always show item count */}
            <div className="stat-item">
              <span className="stat-value">{itemCount}</span>
              <span className="stat-label">{itemCount === 1 ? 'Runde' : 'Runden'}</span>
            </div>
            {guestCount !== undefined && (
              <div className="stat-item guest-count">
                <span className="stat-value">{guestCount}</span>
                <span className="stat-label">als Gast spielbar</span>
              </div>
            )}

            {/* Show additional stats if provided */}
            {additionalStats.map((stat, index) => (
              <div key={index} className="stat-item">
                <span className="stat-value">
                  {stat.value}
                </span>
                <span className="stat-label">{stat.label}</span>
              </div>
            ))}
          </div>

          {details}
          {needsLogin ? (
            <p className="auth-hint">Für diese Auswahl brauchst du ein Konto.</p>
          ) : guestCount !== undefined && guestCount < itemCount && (
            <div className="auth-hint">
              <span>Mit Konto kannst du alle {itemCount} Runden spielen.</span>
              <button className="auth-hint-button" onClick={signIn}>Anmelden</button>
            </div>
          )}

          {/* Warning for large item counts */}
          {itemCount > 200 && (
            <div className="warning-message">
              Das Laden der Runden kann etwas dauern.
            </div>
          )}
        </div>

        {!needsLogin && itemCount > 0 && <div className="launch-quick-settings">
          <div className="quick-settings-grid">
            <div className="mode-toggle" role="group" aria-label="Spielmodus">
              {(noDuel ? ['lernmodus', 'shooter'] as const : ['lernmodus', 'shooter', 'duell'] as const).map(mode =>
                <button key={mode} className={'mode-toggle-btn ' + (gameMode === mode ? 'active' : '')}
                  aria-pressed={gameMode === mode} onClick={() => handleSettingsChange(mode)}>
                  {{ lernmodus: 'Lernmodus', shooter: 'Shooter', duell: 'Quiz' }[mode]}
                </button>)}
            </div>
            {gameMode === 'duell' && <div>
              <div className="launch-field">Begriffe pro Runde</div>
              <div className="preset-buttons" role="group" aria-label="Begriffe pro Runde">
                {([2, 4] as const).map(count =>
                  <button key={count} className={'preset-button' + (count === (gameplay.duelWords ?? 2) ? ' active' : '')}
                    aria-pressed={count === (gameplay.duelWords ?? 2)} onClick={() =>
                      handleSettingsChange(undefined, undefined, undefined, { ...gameplay, duelWords: count })}>
                    {count}
                  </button>)}
              </div>
              <div className="launch-field quiz-target">Was triffst du?</div>
              <div className="preset-buttons" role="group" aria-label="Was triffst du?">
                {(['right', 'wrong'] as const).map(target =>
                  <button key={target} className={'preset-button' + (target === (gameplay.duelTarget ?? 'right') ? ' active' : '')}
                    aria-pressed={target === (gameplay.duelTarget ?? 'right')} onClick={() =>
                      handleSettingsChange(undefined, undefined, undefined, { ...gameplay, duelTarget: target })}>
                    {target === 'right' ? 'Die richtigen' : 'Die falschen'}
                  </button>)}
              </div>
              <p className="mission-hint">{gameplay.duelTarget === 'wrong'
                ? 'Tippe an, was nicht passt. Dein Schiff schießt es ab.'
                : 'Tippe an, was passt. Der Greifstrahl zieht es zur Basis.'}</p>
            </div>}
            {hasMissions && <div>
              <div className="launch-field">Mission</div>
              <div className="preset-buttons missions" role="group" aria-label="Mission">
                {(gameMode === 'duell' ? ['standard', 'reverse'] as const : ['standard', 'reverse', 'listen'] as const).map(key =>
                  <button key={key} className={'preset-button' + (key === mission ? ' active' : '')}
                    aria-pressed={key === mission} onClick={() => setMission(key)}>
                    {{ standard: 'Normal', reverse: 'Umkehr', listen: 'Funkstörung' }[key]}
                  </button>)}
              </div>
              {mission !== 'standard' && <p className="mission-hint">{mission === 'reverse'
                ? 'Du siehst das deutsche Wort und suchst das spanische. Zählt nicht für die Lernstatistik.'
                : 'Das spanische Wort wird nur vorgelesen. Schalte den Ton ein.'}</p>}
            </div>}
            <div>
              <div className="launch-field">Schwierigkeit
                {preset === 'custom' && <span>Individuell</span>}
              </div>
              <div className="preset-buttons" role="group" aria-label="Schwierigkeit">
                {(['zen', 'easy', 'medium', 'hard'] as const).map(key =>
                  <button key={key} className={'preset-button ' + key + (key === preset ? ' active' : '')}
                    aria-pressed={key === preset} onClick={() => handleSettingsChange(undefined, key)}>
                    {{zen: 'Zen', easy: 'Leicht', medium: 'Mittel', hard: 'Schwer'}[key]}
                  </button>)}
              </div>
            </div>
            {gameMode === 'shooter' && mission !== 'listen' && <label className="launch-hint"
              title="Zeigt vor jeder Runde kurz, was richtig und was falsch ist. Treffer zählen dann nicht für „sicher“.">
              <input type="checkbox" checked={!!gameplay.blinkHint} onChange={e =>
                handleSettingsChange(undefined, undefined, undefined, { ...gameplay, blinkHint: e.target.checked })} />
              Vorher kurz einblinken
            </label>}
            {!fixedOrder && <label className="launch-order">Reihenfolge
              <select id="order-select" value={itemOrder}
                onChange={e => handleSettingsChange(undefined, undefined, e.target.value as typeof itemOrder)}>
                <option value="default">Standard</option>
                <option value="random">Zufällig</option>
                <option value="worst-first-unplayed">Schwächste zuerst</option>
                <option value="newest-first">Neueste zuerst</option>
                <option value="easiest-first">Leichteste zuerst</option>
              </select>
            </label>}
            <FeedbackOptions settings={gameplay} onChange={next =>
              handleSettingsChange(undefined, undefined, undefined, next)} />
          </div>
          <button
            className="settings-link-button"
            onClick={() => {
              if (onOpenSettings) {
                onOpenSettings();
              } else {
                navigate('/settings');
              }
            }}
            type="button"
          >
            Weitere Einstellungen
          </button>
        </div>}

        </div>
        <div className="launch-buttons">
          <button className="launch-button cancel" aria-label="Abbrechen" onClick={onCancel}>
            ✕
          </button>
          <button className="launch-button primary" disabled={checkingAccount || !itemCount}
            onClick={needsLogin ? signIn : () => { void start(); }}>
            {checkingAccount ? 'Laden …' : !itemCount ? 'Keine Runden' : needsLogin ? 'Jetzt anmelden →' : 'Flug starten →'}
          </button>
        </div>
      </div>
    </div>
    {toast}
    </>
  );
};

