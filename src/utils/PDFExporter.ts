// PDF Export Utility
// Generates PDF reports for learning progress

import jsPDF from 'jspdf';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { LearningState } from '@/types/progress.types';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { getItemScore } from './ScoreCalculator';
import { getCurrentPdfSelection } from './pdfSelection';
import { toPdfText, wrapPdfParagraphs, wrapPdfRuns, type PdfRun } from './pdfText';
import { loadPlayEvents } from './pdfPlayEvents';
import {
  formatOverview,
  formatPlayLine,
  outcomeBars,
  playedRounds,
  tallyEvents,
  timeBuckets,
  type OutcomeBar,
  type PlayEventRow,
  type PlayTally,
  type TimeBucket,
} from './pdfPlayStats';

interface ExportScope {
  universe: Universe;
  theme?: Theme;
  chapterId?: string;
  items: Item[];
}

const INK: readonly [number, number, number] = [28, 36, 48];
const MUTED: readonly [number, number, number] = [109, 117, 128];
const RULE: readonly [number, number, number] = [214, 218, 224];
const CORRECT: readonly [number, number, number] = [40, 72, 58];
const DISTRACTOR: readonly [number, number, number] = [112, 74, 74];

interface PaintedLine {
  runs: PdfRun[];
  size: number;
  leading: number;
  color: readonly [number, number, number];
}

export class PDFExporter {
  private doc!: jsPDF;
  private pageWidth = 210;
  private pageHeight = 297;
  private marginLeft = 16;
  private marginRight = 16;
  private currentY = 16;
  private contentBottom = 277;
  private bodyStart = 16;
  private headerUniverse: Universe | null = null;
  private headerTheme: Theme | undefined;

  /**
   * Load items for export based on selection
   */
  static async loadItemsForExport(): Promise<ExportScope | null> {
    const selection = getCurrentPdfSelection();
    if (!selection || !selection.universeId) {
      throw new Error('Keine Auswahl gefunden. Bitte wähle zuerst ein Universum oder einen Planeten aus.');
    }

    const universe = await jsonLoader.loadUniverse(selection.universeId);
    if (!universe) {
      throw new Error(`Universum "${selection.universeId}" konnte nicht geladen werden.`);
    }

    const items: Item[] = [];

    // Normalize chapterId and themeId: treat empty strings as undefined
    const chapterId = selection.chapterId && selection.chapterId.trim() !== '' 
      ? selection.chapterId 
      : undefined;
    const themeId = selection.themeId && selection.themeId.trim() !== '' 
      ? selection.themeId 
      : undefined;

    // If chapter is selected, load only that chapter
    if (chapterId && themeId) {
      const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
      if (!theme) {
        throw new Error(`Theme "${themeId}" konnte nicht geladen werden.`);
      }

      const chapterItems = await jsonLoader.loadChapter(
        selection.universeId,
        themeId,
        chapterId
      );
      items.push(...chapterItems);

      return {
        universe,
        theme,
        chapterId: chapterId,
        items
      };
    }

    // If theme is selected but no chapter, load all chapters of that theme
    if (themeId && !chapterId) {
      const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
      if (!theme) {
        throw new Error(`Theme "${themeId}" konnte nicht geladen werden.`);
      }

      for (const chapterId of Object.keys(theme.chapters)) {
        const chapterItems = await jsonLoader.loadChapter(
          selection.universeId,
          themeId,
          chapterId
        );
        items.push(...chapterItems);
      }

      return {
        universe,
        theme,
        items
      };
    }

    // If only universe is selected, load all chapters from all themes
    if (selection.universeId && !themeId) {
      for (const themeId of universe.themes) {
        const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
        if (!theme) continue;

        for (const chapterId of Object.keys(theme.chapters)) {
          const chapterItems = await jsonLoader.loadChapter(
            selection.universeId,
            themeId,
            chapterId
          );
          items.push(...chapterItems);
        }
      }

      return {
        universe,
        items
      };
    }

    throw new Error('Ungültige Auswahl. Bitte wähle ein Universum oder einen Planeten aus.');
  }


  private get contentWidth(): number {
    return this.pageWidth - this.marginLeft - this.marginRight;
  }

  private measure(text: string, bold: boolean): number {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    return this.doc.getTextWidth(text);
  }

  private paintRuns(lines: PdfRun[][], size: number, color: readonly [number, number, number], leading: number): void {
    this.doc.setFontSize(size);
    for (const line of lines) {
      let x = this.marginLeft;
      for (const run of line) {
        const ink = run.color ?? color;
        this.doc.setFont('helvetica', run.bold ? 'bold' : 'normal');
        this.doc.setTextColor(ink[0], ink[1], ink[2]);
        this.doc.text(run.text, x, this.currentY);
        x += this.doc.getTextWidth(run.text);
      }
      this.currentY += leading;
    }
  }

  private paintHeader(): void {
    const universe = this.headerUniverse;
    if (!universe) return;
    const first = this.doc.getNumberOfPages() === 1;
    const name = toPdfText(universe.name);
    this.currentY = 12;
    this.doc.setCharSpace(0);
    this.doc.setFont('helvetica', first ? 'bold' : 'normal');
    this.doc.setFontSize(first ? 15 : 8.5);
    this.setInk(first ? INK : MUTED);
    this.doc.text(name, this.marginLeft, this.currentY);

    const themeName = toPdfText(this.headerTheme?.name || '');
    if (!first && themeName) {
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.setInk(MUTED);
      const shown = wrapPdfRuns(
        [{ text: themeName, bold: false }],
        this.contentWidth * 0.58,
        (text, bold) => this.measure(text, bold),
      )[0]?.map(run => run.text).join('') ?? '';
      const width = this.doc.getTextWidth(shown);
      const nameWidth = this.measure(name, false);
      if (nameWidth + width + 8 <= this.contentWidth) {
        this.doc.text(shown, this.pageWidth - this.marginRight - width, this.currentY);
      }
    }

    this.currentY += first ? 3.2 : 2.4;
    this.doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    this.doc.setLineWidth(0.2);
    this.doc.line(this.marginLeft, this.currentY, this.pageWidth - this.marginRight, this.currentY);
    this.currentY += first ? 6 : 5;
    this.bodyStart = this.currentY;
  }

  private setInk(color: readonly [number, number, number]): void {
    this.doc.setTextColor(color[0], color[1], color[2]);
  }

  private paintWrapped(text: string, size: number, color: readonly [number, number, number], leading: number, bold = false): void {
    this.doc.setFontSize(size);
    const lines = wrapPdfRuns(
      [{ text: toPdfText(text), bold }],
      this.contentWidth,
      (value, isBold) => this.measure(value, isBold),
    );
    for (const line of lines) {
      this.ensureSpace(leading);
      this.paintRuns([line], size, color, leading);
    }
  }

  private paintScopeIntro(scope: ExportScope): void {
    if (scope.theme) this.paintWrapped(scope.theme.name, 12, INK, 5.2, true);
    if (scope.chapterId && scope.theme) {
      const title = scope.theme.chapters[scope.chapterId]?.title || scope.chapterId;
      if (toPdfText(title) !== toPdfText(scope.theme.name)) this.paintWrapped(title, 10, MUTED, 4.4);
    }
    this.currentY += 1.5;
  }

  private paintChapterHeading(title: string, tally: PlayTally): void {
    this.ensureSpace(14);
    this.paintWrapped(title, 11, INK, 4.8, true);
    const line = formatPlayLine(tally);
    if (line) this.paintWrapped(line, 8.5, MUTED, 4);
    this.currentY += 1.2;
  }

  private paintOverview(events: readonly PlayEventRow[]): void {
    const tally = tallyEvents(events);
    const summary = formatOverview(tally, playedRounds(events));
    if (!summary) return;
    this.ensureSpace(16);
    this.paintWrapped('Überblick', 11, INK, 5, true);
    this.paintWrapped(summary, 9, MUTED, 4.2);
    this.currentY += 1.5;
    const buckets = timeBuckets(events);
    if (buckets.length >= 2) this.paintTimeCourse(buckets);
    const bars = outcomeBars(tally);
    if (bars.length >= 2) this.paintBars(bars);
    this.currentY += 2;
  }

  private paintTimeCourse(buckets: readonly TimeBucket[]): void {
    this.ensureSpace(46);
    this.paintWrapped('Verlauf', 9, MUTED, 4);
    const height = 26;
    const left = this.marginLeft;
    const top = this.currentY + 1;
    const width = this.contentWidth;
    const max = Math.max(1, ...buckets.flatMap(bucket => [bucket.collected, bucket.missed]));
    const step = width / Math.max(1, buckets.length - 1);
    const yOf = (value: number): number => top + height - (value / max) * height;
    this.doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    this.doc.setLineWidth(0.2);
    this.doc.line(left, top + height, left + width, top + height);
    this.drawSeries(buckets, 'missed', MUTED, left, step, yOf);
    this.drawSeries(buckets, 'collected', INK, left, step, yOf);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.5);
    this.setInk(MUTED);
    this.doc.text(buckets[0]?.label ?? '', left, top + height + 3.6);
    const last = buckets[buckets.length - 1]?.label ?? '';
    this.doc.text(last, left + width - this.doc.getTextWidth(last), top + height + 3.6);
    this.currentY = top + height + 6;
    this.paintWrapped('Linie: gesammelt    Grau: verpasst', 7.5, MUTED, 3.4);
  }

  private drawSeries(
    buckets: readonly TimeBucket[],
    key: 'collected' | 'missed',
    color: readonly [number, number, number],
    left: number,
    step: number,
    yOf: (value: number) => number,
  ): void {
    this.doc.setDrawColor(color[0], color[1], color[2]);
    this.doc.setLineWidth(0.45);
    for (let i = 1; i < buckets.length; i += 1) {
      const previous = buckets[i - 1];
      const current = buckets[i];
      if (!previous || !current) continue;
      this.doc.line(left + (i - 1) * step, yOf(previous[key]), left + i * step, yOf(current[key]));
    }
  }

  private paintBars(bars: readonly OutcomeBar[]): void {
    this.ensureSpace(8 + bars.length * 6);
    this.paintWrapped('Ergebnisse', 9, MUTED, 4.2);
    const max = Math.max(1, ...bars.map(bar => bar.count));
    const labelWidth = 38;
    const barWidth = this.contentWidth - labelWidth - 12;
    for (const bar of bars) {
      this.ensureSpace(6);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.setInk(MUTED);
      this.doc.text(bar.label, this.marginLeft, this.currentY + 2.4);
      const width = Math.max(1.2, (bar.count / max) * barWidth);
      this.doc.setFillColor(INK[0], INK[1], INK[2]);
      this.doc.rect(this.marginLeft + labelWidth, this.currentY, width, 2.6, 'F');
      this.setInk(INK);
      this.doc.text(String(bar.count), this.marginLeft + labelWidth + width + 1.6, this.currentY + 2.4);
      this.currentY += 5.6;
    }
  }

  private finishPage(): void {
    const y = this.pageHeight - 11;
    this.doc.setCharSpace(0);
    this.doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    this.doc.setLineWidth(0.2);
    this.doc.line(this.marginLeft, y - 4.5, this.pageWidth - this.marginRight, y - 4.5);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    this.doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    this.doc.text('WordRush  ·  Tim Weyrauch', this.marginLeft, y);
    const label = `Seite ${this.doc.getNumberOfPages()}`;
    this.doc.text(label, this.pageWidth - this.marginRight - this.doc.getTextWidth(label), y);
  }

  private newPage(): void {
    this.finishPage();
    this.doc.addPage();
    this.paintHeader();
  }

  private ensureSpace(needed: number): void {
    if (this.currentY + needed <= this.contentBottom) return;
    this.newPage();
  }

  private entryText(word: string, context: string): string {
    const safe = toPdfText(context);
    if (safe && word && safe.includes(word)) return safe;
    if (safe) return `${word} - ${safe}`;
    return word;
  }

  private layoutItem(item: Item, learningState: LearningState, play: PlayTally): PaintedLine[] {
    const score = getItemScore(item.id, item, learningState);
    const word = toPdfText(item.base.word || 'Eintrag');
    const meta = `   Level ${item.level}   ·   ${score.bestScore} / ${score.maxScore} Punkte`;
    this.doc.setFontSize(12);
    const title = wrapPdfRuns(
      [
        { text: word, bold: true, color: INK },
        { text: meta, bold: false, color: MUTED },
      ],
      this.contentWidth,
      (text, bold) => this.measure(text, bold),
    );
    const lines: PaintedLine[] = title.map(runs => ({ runs, size: 12, leading: 5.2, color: INK }));
    const playLine = formatPlayLine(play);
    if (playLine) lines.push({ runs: [{ text: playLine, bold: false }], size: 8.5, leading: 4, color: MUTED });
    lines.push({ runs: [], size: 0, leading: 1.4, color: INK });

    const pushBody = (text: string, boldWord: string, color: readonly [number, number, number]): void => {
      this.doc.setFontSize(9.5);
      const wrapped = wrapPdfParagraphs(text, boldWord, this.contentWidth, (value, bold) => this.measure(value, bold));
      for (const runs of wrapped) lines.push({ runs, size: 9.5, leading: 4.15, color });
    };

    for (const correct of item.correct ?? []) {
      const answer = toPdfText((correct.entry.word || '').replace(/^[''`]+/, ''));
      const context = (correct.context || '').replace(/^[''`]+/, '');
      pushBody(this.entryText(answer, context), answer, CORRECT);
    }
    if ((item.correct?.length ?? 0) > 0 && (item.distractors?.length ?? 0) > 0) {
      lines.push({ runs: [], size: 0, leading: 1.3, color: INK });
    }
    for (const distractor of item.distractors ?? []) {
      const answer = toPdfText((distractor.entry.word || '').replace(/^[''`]+/, ''));
      const extra = (distractor.redirect || distractor.context || '').replace(/^[''`]+/, '');
      pushBody(this.entryText(answer, extra), answer, DISTRACTOR);
    }
    lines.push({ runs: [], size: 0, leading: 5.2, color: INK });
    return lines;
  }

  private paintItem(lines: PaintedLine[]): void {
    for (const line of lines) {
      if (line.runs.length === 0) {
        if (this.currentY + line.leading <= this.contentBottom) this.currentY += line.leading;
        continue;
      }
      this.ensureSpace(line.leading);
      this.doc.setFontSize(line.size);
      let x = this.marginLeft;
      for (const run of line.runs) {
        const ink = run.color ?? line.color;
        this.doc.setFont('helvetica', run.bold ? 'bold' : 'normal');
        this.doc.setTextColor(ink[0], ink[1], ink[2]);
        this.doc.text(run.text, x, this.currentY);
        x += this.doc.getTextWidth(run.text);
      }
      this.currentY += line.leading;
    }
  }

  /**
   * Generate PDF and trigger download
   */
  async generatePDF(): Promise<void> {
    try {
      // Create FRESH PDF document for each export (fixes cache issue)
      this.doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      this.pageWidth = this.doc.internal.pageSize.getWidth();
      this.pageHeight = this.doc.internal.pageSize.getHeight();
      this.contentBottom = this.pageHeight - 20;
      
      const scope = await PDFExporter.loadItemsForExport();
      if (!scope || scope.items.length === 0) {
        throw new Error('Keine Items zum Exportieren gefunden.');
      }

      const learningState = await localProgressProvider.getLearningState();
      const events = await loadPlayEvents({
        universeId: scope.universe.id,
        themeId: scope.theme?.id,
        chapterId: scope.chapterId,
      });
      const severalChapters = !scope.chapterId;

      this.headerUniverse = scope.universe;
      this.headerTheme = scope.theme;
      this.paintHeader();
      this.paintScopeIntro(scope);
      this.paintOverview(events);

      let lastThemeId: string | undefined = scope.theme?.id;
      let lastChapterId: string | undefined = scope.chapterId;
      
      for (let i = 0; i < scope.items.length; i++) {
        const item = scope.items[i];
        const themeChanged = item.theme !== lastThemeId;
        const chapterChanged = item.chapter !== lastChapterId;
        
        if (themeChanged || chapterChanged) {
          if (themeChanged) {
            const loadedTheme = await jsonLoader.loadTheme(scope.universe.id, item.theme);
            if (loadedTheme) {
              this.headerTheme = loadedTheme;
              lastThemeId = item.theme;
            }
          }
          if (chapterChanged) lastChapterId = item.chapter;
          if (i > 0) this.newPage();
          if (themeChanged && this.headerTheme && !scope.theme) {
            this.paintWrapped(this.headerTheme.name, 12, INK, 5.2, true);
          }
          if (severalChapters || themeChanged) {
            const title = this.headerTheme?.chapters[item.chapter]?.title || item.chapter;
            const chapterItemIds = new Set(
              scope.items.filter(entry => entry.chapter === item.chapter && entry.theme === item.theme).map(entry => entry.id),
            );
            const chapterEvents = events.filter(event => event.chapterId === item.chapter || chapterItemIds.has(event.itemId));
            this.paintChapterHeading(title, tallyEvents(chapterEvents));
          }
        }
        
        const lines = this.layoutItem(item, learningState, tallyEvents(events.filter(event => event.itemId === item.id)));
        const itemHeight = lines.reduce((sum, line) => sum + line.leading, 0);
        const room = this.contentBottom - this.currentY;
        if (this.currentY > this.bodyStart + 0.5 && itemHeight > room) this.newPage();
        this.paintItem(lines);
      }

      this.finishPage();

      // Generate filename
      let filename = scope.universe.name;
      if (scope.theme) {
        filename += `_${scope.theme.name}`;
      }
      if (scope.chapterId) {
        filename += `_${scope.chapterId}`;
      }
      filename = filename.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      filename += '_wordrush.pdf';

      // Save PDF
      this.doc.save(filename);
    } catch (error) {
      console.error('PDF generation failed:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const pdfExporter = new PDFExporter();

