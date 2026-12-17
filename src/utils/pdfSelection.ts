export interface PdfSelection {
  universeId: string;
  themeId: string;
  chapterId: string;
  mode: string;
}

/** Reads the last galaxy selection. This file does not load the PDF library. */
export function getCurrentPdfSelection(): PdfSelection | null {
  const selectionStr = localStorage.getItem('wordrush_lastSelection');
  if (!selectionStr) return null;

  try {
    const selection = JSON.parse(selectionStr) as PdfSelection;
    return selection;
  } catch {
    return null;
  }
}
