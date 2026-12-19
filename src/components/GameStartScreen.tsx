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
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/infra/auth/AuthContext';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { useLocalToast } from './Toast/useLocalToast';
import type { GameplayPreset } from '@/types/progress.types';
import './GameStartScreen.css';

// ============================================================================
// TYPES
// ============================================================================

export interface GameStartScreenProps {
  details?: React.ReactNode;
  /** Display name of the selection (e.g., "Psychiatrie", "ICD-10", "F32 Depression") */
  name: string;
  
  /** Total number of items that will be played */
  itemCount: number;
  
  /** Primary color for border and accents (from Universe/Theme/Chapter) */
  colorPrimary: string;
  
  /** Accent color for glow effects (optional, defaults to colorPrimary) */
  colorAccent?: string;
  
  /** Callback when user confirms start (receives current game mode and settings) */
  onConfirm: (gameMode: 'lernmodus' | 'shooter', itemOrder: 'default' | 'random' | 'worst-first-unplayed' | 'newest-first', preset: GameplayPreset) => void;
  
  /** Callback when user cancels */
  onCancel: () => void;
  
  /** Optional emoji/icon to display (defaults to 🚀) */
  icon?: string;
  
  /** Optional additional statistics to display */
  additionalStats?: Array<{
    value: number | string;
    label: string;
  }>;
  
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
  additionalStats = [],
  freeTierItemCount,
  onOpenSettings,
  onSettingsClosed
}) => {
  const accentColor = colorAccent || colorPrimary;
  const navigate = useNavigate();
  const { user } = useAuth();
  const { show: showToast, toast } = useLocalToast();
  
  // ============================================================================
  // QUICK SETTINGS STATE
  // ============================================================================
  
  const [gameMode, setGameMode] = useState<'lernmodus' | 'shooter'>('shooter');
  const [preset, setPreset] = useState<GameplayPreset>('easy');
  const [itemOrder, setItemOrder] = useState<'default' | 'random' | 'worst-first-unplayed' | 'newest-first'>('default');
  
  // Load current settings on mount and when settings might have changed
  const loadSettings = useCallback(async () => {
    try {
      const settings = await localProgressProvider.getUISettings();
      setGameMode(settings.gameMode || 'shooter');
      setPreset(settings.gameplaySettings?.preset || 'medium');
      setItemOrder(settings.itemOrder || 'default');
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  }, []);
  
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);
  
  // Reload settings when onSettingsClosed is called
  useEffect(() => {
    if (onSettingsClosed) {
      // This will be called by the parent when settings close
      // We expose loadSettings via this callback
    }
  }, [onSettingsClosed]);
  
  // Save settings when changed
  const handleSettingsChange = async (
    newGameMode?: 'lernmodus' | 'shooter',
    newPreset?: GameplayPreset,
    newItemOrder?: 'default' | 'random' | 'worst-first-unplayed' | 'newest-first'
  ) => {
    try {
      const currentSettings = await localProgressProvider.getUISettings();
      
      // Import presets to get default values
      const { GAMEPLAY_PRESETS } = await import('@/config/gameplayPresets');
      const presetToUse = newPreset || preset;
      const presetDefaults = GAMEPLAY_PRESETS[presetToUse];
      
      const updatedSettings = {
        ...currentSettings,
        gameMode: newGameMode || gameMode,
        itemOrder: newItemOrder || itemOrder,
        gameplaySettings: {
          ...currentSettings.gameplaySettings, // Keep current settings
          ...presetDefaults, // Apply preset defaults
          preset: presetToUse, // Set preset
          showFeedback: currentSettings.gameplaySettings?.showFeedback ?? true,
          showCorrectShot: currentSettings.gameplaySettings?.showCorrectShot ?? true,
          showDistractorCollision: currentSettings.gameplaySettings?.showDistractorCollision ?? true,
          showCorrectCollect: currentSettings.gameplaySettings?.showCorrectCollect ?? false,
          showDistractorShot: currentSettings.gameplaySettings?.showDistractorShot ?? false,
          pauseOnContextMessages: currentSettings.gameplaySettings?.pauseOnContextMessages ?? false
        }
      };
      await localProgressProvider.saveUISettings(updatedSettings);
      console.log('✅ Settings saved:', updatedSettings);
      
      // Update local state immediately so UI reflects the change
      if (newGameMode) {
        setGameMode(newGameMode);
        
        // Show toast notification for game mode change
        if (newGameMode === 'lernmodus') {
          showToast('Lösungen sind grün markiert.', 'success');
        } else if (newGameMode === 'shooter') {
          showToast('Zeig, was du gelernt hast!', 'success');
        }
      }
      if (newPreset) {
        setPreset(newPreset);
        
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
  
  const showAuthHint = !user && freeTierItemCount !== undefined && freeTierItemCount < itemCount;
  const lockedItemCount = showAuthHint ? itemCount - (freeTierItemCount || 0) : 0;
  
  // ============================================================================
  // RENDER
  // ============================================================================
  
  const contentStyle = { '--launch-hue': accentColor } as React.CSSProperties;

  return (
    <>
    <div className="launch-overlay">
      <div className="launch-content mobile-optimized" style={contentStyle}>
        <h1 className="launch-title">{name}</h1>
        
        <div className="launch-stats">
          <div className="stats-grid">
            {/* Always show item count */}
            <div className="stat-item">
              <span className="stat-value">
                {showAuthHint ? freeTierItemCount : itemCount}
              </span>
              <span className="stat-label">{showAuthHint ? (freeTierItemCount === 1 ? 'freie Runde' : 'freie Runden') : (itemCount === 1 ? 'Runde' : 'Runden')}</span>
            </div>
            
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
          {/* Auth Hint: Show locked content */}
          {showAuthHint && (
            <div className="auth-hint">
              
              <div className="auth-hint-text">
                <strong>{lockedItemCount} weitere Runden</strong> verfügbar
              </div>
              <button 
                className="auth-hint-button" 
                onClick={() => navigate('/login?redirect=' + encodeURIComponent(window.location.pathname))}
              >
                Jetzt anmelden
              </button>
            </div>
          )}
          
          {/* Warning for large item counts */}
          {itemCount > 200 && (
            <div className="warning-message">
              Das Laden der Runden kann etwas dauern.
            </div>
          )}
        </div>
        
        {/* Quick Settings */}
        <div className="launch-quick-settings">
          <h3>Flugoptionen</h3>
          
          <div className="quick-settings-grid">
            {/* Game Mode Toggle */}
            <div className="quick-setting-item">
              <label>Spielmodus</label>
              <div className="mode-toggle">
                <button
                  className={`mode-toggle-btn ${gameMode === 'lernmodus' ? 'active' : ''}`}
                  onClick={() => {
                    setGameMode('lernmodus');
                    handleSettingsChange('lernmodus', undefined, undefined);
                  }}
                >
                  Lernmodus
                </button>
                <button
                  className={`mode-toggle-btn ${gameMode === 'shooter' ? 'active' : ''}`}
                  onClick={() => {
                    setGameMode('shooter');
                    handleSettingsChange('shooter', undefined, undefined);
                  }}
                >
                  Shooter
                </button>
              </div>
            </div>
            
            {/* Preset Buttons */}
            <div className="quick-setting-item full-width">
              <label>Schwierigkeit</label>
              <div className="preset-buttons">
                <button
                  className={`preset-button zen ${preset === 'zen' ? 'active' : ''}`}
                  onClick={() => {
                    setPreset('zen');
                    handleSettingsChange(undefined, 'zen', undefined);
                  }}
                  title="Keine Bewegung, alle Objekte sofort sichtbar"
                >
                  <span className="preset-name">Zen</span>
                </button>
                <button
                  className={`preset-button easy ${preset === 'easy' ? 'active' : ''}`}
                  onClick={() => {
                    setPreset('easy');
                    handleSettingsChange(undefined, 'easy', undefined);
                  }}
                  title="Langsam, wenige Objekte, einfach"
                >
                  <span className="preset-name">Easy</span>
                </button>
                <button
                  className={`preset-button medium ${preset === 'medium' ? 'active' : ''}`}
                  onClick={() => {
                    setPreset('medium');
                    handleSettingsChange(undefined, 'medium', undefined);
                  }}
                  title="Normale Geschwindigkeit"
                >
                  <span className="preset-name">Medium</span>
                </button>
                <button
                  className={`preset-button hard ${preset === 'hard' ? 'active' : ''}`}
                  onClick={() => {
                    setPreset('hard');
                    handleSettingsChange(undefined, 'hard', undefined);
                  }}
                  title="Schnell, viele Objekte, herausfordernd"
                >
                  <span className="preset-name">Hard</span>
                </button>
              </div>
            </div>
            
            {/* Item Order Dropdown */}
            <div className="quick-setting-item">
              <label htmlFor="order-select">Reihenfolge</label>
              <select
                id="order-select"
                value={itemOrder}
                onChange={(e) => {
                  const newOrder = e.target.value as 'default' | 'random' | 'worst-first-unplayed' | 'newest-first';
                  setItemOrder(newOrder);
                  handleSettingsChange(undefined, undefined, newOrder);
                }}
              >
                <option value="default">Standard</option>
                <option value="random">Zufällig</option>
                <option value="worst-first-unplayed">Schwächste zuerst</option>
                <option value="newest-first">Neueste zuerst</option>
                <option value="easiest-first">Leichteste zuerst</option>
              </select>
            </div>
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
        </div>
        
        <div className="launch-buttons">
          <button className="launch-button cancel" aria-label="Abbrechen" onClick={onCancel}>
            ✕
          </button>
          <button className="launch-button primary" onClick={() => onConfirm(gameMode, itemOrder, preset)}>
            Starten →
          </button>
        </div>
      </div>
    </div>
    {toast}
    </>
  );
};

