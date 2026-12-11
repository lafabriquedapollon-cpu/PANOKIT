/** Presentation-only metadata. Nothing here is a persisted PDF or an authorization. */
export type LocalPdfSelection = Readonly<{ ordinal: number; filename: string }>;
export function appendLocalPdfSelection(previous: readonly LocalPdfSelection[], filename: string): readonly LocalPdfSelection[] {
  if (!filename || !/\.pdf$/i.test(filename)) return previous;
  return [...previous, { ordinal: previous.length + 1, filename }];
}
export function localPdfRows(selections: readonly LocalPdfSelection[], locale: "fr" | "ar") {
  return selections.map(({ordinal, filename}) => ({
    ordinal,
    filename,
    label: locale === "ar" ? `اختيار محلي ${ordinal}` : `Sélection locale ${ordinal}`,
  }));
}
