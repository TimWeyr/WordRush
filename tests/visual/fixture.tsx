import { FlightReview } from '@/components/FlightReview';
// Standalone Vite fixture. No changes to the production entry or the content store.
import '@/index.css';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@/infra/auth/AuthContext';
import { useEffect } from 'react';
import { ToastProvider, useToast } from '@/components/Toast/ToastContainer';
import { jsonLoader, type ChapterRef } from '@/infra/utils/JSONLoader';
import { Game } from '@/components/Game';
import { GameStartScreen } from '@/components/GameStartScreen';
import { GalaxyPlanetView } from '@/components/GalaxyPlanetView';
import { GalaxyUniverseView } from '@/components/GalaxyUniverseView';
import type { Item, Theme, Universe } from '@/types/content.types';
import { randomSource } from '@/effects/DeepSpace';

const scene = location.search.slice(1);
const mobile = innerWidth < 500;
if (mobile) Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
Math.random = randomSource(923);
const settings = { description: '', icon: '', available: true, language: 'de',
  meta: { author:'fixture', version:'1', created:'2026-01-01' }, colorPrimary: '#8c7cfa', colorAccent: '#58d8ff', backgroundGradient: ['#482a97','#0b1c42'] };
const universe: Universe = { ...settings, id: 'psychiatrie', name: 'Psychiatrie', themes: [] };
const dense = scene === 'dense';
const titles = dense ? ['Allgemein','F00 Demenz Alzheimer','F01 Demenz Vaskulär','F02 Demenz Andere',
  'F03 Demenz NNB','F04 Amnestisches Syndrom','F05 Delir','F06 Organische Psychosen',
  'F07 Persönlichkeitsstörung','F09 NNB'] : ['Wahrnehmung','Orientierung','Denken','Gedächtnis','Antrieb','Affektivität'];
const chapters = Object.fromEntries(titles.map((title, i) =>
  ['c' + i, { ...settings, id:'c'+i, title, name:title, spawnRate:2.5 }]));
const colors = ['#5b87fd','#67cbd4','#ff9f61','#ff719c','#aa93f2','#3bc7d8'];
const themes: Theme[] = Array.from({length: 16}, (_, i) => ({
  ...settings, id:'topic' + i, name: i === 0 ? 'Psychopathologischer Befund' : 'Thema ' + i,
  colorPrimary: colors[i % colors.length], chapters,
}));
const word = (text: string, x: number, speed: number) => ({
  entry: { word:text, type:'text' }, spawnPosition:x, spawnSpread:0, speed, points:100, pattern:'linear_inward',
  damage:1, redirect:scene === 'hintread' ? 'Gedächtnisstörung' : '',
  context:scene === 'hintread' ? 'Wer Stimmen hört, obwohl niemand spricht, nimmt etwas ohne äußeren Reiz wahr.' : '', visual:{},
});
const many = (text: string) => Array.from({length: 10}, (_, i) => word(text + ' ' + i, 0.5, 1));
const rounds = (theme: string, chapter: string): Item[] => Array.from({length: 12}, (_, i) => ({
  id:chapter + '-' + i, chapter, theme, freeTier:true,
  level: dense ? 1 + i % [8,10,1,3,1,1,5,4,2,1][Number(chapter.slice(1))] : 1,
  base:{word:'Störungen der Wahrnehmung',type:'text',visual:{},
    context:'Bei Störungen der Wahrnehmung werden Sinneseindrücke verändert, verkannt oder ohne äußeren Reiz erlebt. Die betroffene Person kann davon überzeugt sein oder das Erlebte als unwirklich erkennen.'},
  correct:scene === 'hintfull' ? many('Verminderte Wahrnehmung') : [word('Illusion',0.79,0.9),word('Halluzination',0.23,1.05)],
  distractors:scene === 'hintfull' ? many('Generalisierte Angststörung') : [word('Gedankenlautwerden',0.5,1.05),word('Antriebshemmung',0.09,0.85),
    word('Amnesie',0.74,1), word('Orientierungsstörung',0.93,0.97)],
  meta:{difficultyScaling:{speedMultiplierPerReplay:1.1,colorContrastFade:false}},
}));
Object.assign(jsonLoader, {
  loadUniversesList: async () => [universe],
  loadGalaxyView: async () => ({ok:true, data:{ universe, themes }}),
  loadAllThemeItems: async (_world: string, theme: string, ids: string[]) => ids.flatMap(id => rounds(theme, id)),
  loadChapters: async (_world: string, refs: ChapterRef[]) => refs.flatMap(r => rounds(r.themeId, r.chapterId)),
  loadFreeRounds: async () => themes.flatMap(t => Object.keys(t.chapters).flatMap(id => rounds(t.id, id))),
  loadChapter: async (_world: string, theme: string, chapter: string) => rounds(theme, chapter),
});

// Advance only the test document's frame clock. Timers, CSS measurement and React run normally.
let clock = performance.now();
let frames = 0;
const callbacks = new Map<number, FrameRequestCallback>();
let sequence = 0;
window.requestAnimationFrame = fn => { callbacks.set(++sequence, fn); return sequence; };
window.cancelAnimationFrame = id => { callbacks.delete(id); };
function stepFrame() {
  const next = Array.from(callbacks.values());
  callbacks.clear();
  clock += 50;
  for (const fn of next) fn(clock);
}
// Allow the browser checks to finish a motion after sending a real pointer or wheel event.
window.addEventListener('advance-orbit', event => {
  for (let i=0; i<((event as CustomEvent<number | null>).detail ?? 24); i++) stepFrame();
});
const tick = window.setInterval(() => {
  if (!callbacks.size) return;
  if (!frames) clock = performance.now();
  stepFrame();
  ++frames;
  if (frames === 10 && ['settings', 'sliders', 'export'].includes(scene)) {
    document.querySelector<HTMLButtonElement>('.settings-icon-button')?.click();
  }
  if (frames === 20 && ['sliders','export'].includes(scene)) {
    document.querySelectorAll<HTMLButtonElement>('.settings-tab')[scene === 'sliders' ? 1 : 2]?.click();
  }
  if (frames >= (scene === 'pause' ? 22 : scene.startsWith('hint') ? 30 : innerHeight < 500 ? 47 : scene === 'learn' ? 60 : 82)) {
    window.clearInterval(tick);
    if (scene === 'pause') document.querySelector<HTMLButtonElement>('.pause-button')?.click();
    setTimeout(() => { document.body.dataset.ready = 'yes'; }, 140);
  }
}, 12);
export function ToastExamples() {
  const { showToast } = useToast();
  useEffect(() => {
    showToast('Einstellungen gespeichert! ✅', 'success', 6000);
    showToast('⚠️ Nur ein Teil der Änderungen wurde gespeichert. Prüfe deine Verbindung und versuche es erneut.', 'warning', 6000);
    showToast('❌ Kapitel konnte nicht geladen werden.', 'error', 6000);
  }, [showToast]);
  return null;
}
const noAction = () => {};
if (scene.startsWith('hint')) localStorage.setItem('wf_ui_settings', JSON.stringify({
  gameplaySettings: { preset: 'hard', maxCorrect: 10, maxDistractors: 10, objectSpeed: 75, spawnRate: 75, blinkHint: true },
}));
if (scene.startsWith('duel')) localStorage.setItem('wf_ui_settings', JSON.stringify({
  gameplaySettings: { preset: 'medium', duelWords: scene.startsWith('duel4') ? 4 : 2, duelTarget: scene.endsWith('wrong') ? 'wrong' : 'right' },
}));
if (scene === 'review') setTimeout(() => { document.body.dataset.ready = 'yes'; }, 400);
const view = scene === 'review' ? <div className="game-container">
  <div className="game-over-overlay chapter-complete"><div className="game-over-content flight-results">
    <h1>Level abgeschlossen</h1>
    <FlightReview score={1060} record={{ best:1060, previous:940, beaten:true }} actions={[
      { round:0, base:'burro', word:'Esel', event:'correct_shot', points:-200, context:'El burro no cabe en la nevera. – Der Esel passt nicht in den Kühlschrank.' },
      { round:0, base:'burro', word:'Butter', redirect:'mantequilla', event:'distractor_shot', points:100 },
      { round:0, base:'burro', word:'Pferd', redirect:'caballo', event:'distractor_hit_shield', points:0 },
      ...['casa', 'viaje', 'mesa', 'ventana'].map((base, round) => ({
        round:round+1, base, word:['Haus','Reise','Tisch','Fenster'][round],
        event:'correct_collected' as const, points:290, speedBonus:90,
      })),
    ]} />
    <div className="chapter-complete-buttons">
      {['Nächstes Kapitel →', 'Fehler trainieren · 1 Runde', 'Erneut spielen', 'Zur Übersicht'].map(label =>
        <button key={label} className="restart-button">{label}</button>)}
    </div>
  </div></div></div> : ['galaxy','settings','sliders','export','toasts'].includes(scene)
  ? <GalaxyUniverseView initialFocusedPlanetId="topic0" onStart={(_,theme,chapter,_mode,round,level) => {
    document.body.dataset.launch = JSON.stringify([theme.id, chapter, round, level]);
  }} onPlanetSelect={(_, theme) => {
    document.body.dataset.selected = theme.id;
  }}/>
  : scene === 'planet' || scene === 'launch' || dense
    ? <><GalaxyPlanetView universe={universe} theme={themes[0]} mode="shooter" onBack={noAction} onStart={noAction}/>
      {scene === 'launch' && <GameStartScreen name="Wahrnehmung" itemCount={12} colorPrimary={settings.colorPrimary}
        onConfirm={noAction} onCancel={noAction}/>}</>
    : <Game universe={universe} theme={themes[0]} chapterId="c0" startItemId="c0-1"
        mode={scene === 'learn' ? 'lernmodus' : scene.startsWith('duel') ? 'duell' : 'shooter'} onExit={noAction}/>;
createRoot(document.getElementById('root')!).render(
  <MemoryRouter><AuthProvider><ToastProvider>{view}{scene === 'toasts' && <ToastExamples />}</ToastProvider></AuthProvider></MemoryRouter>,
);
