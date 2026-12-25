/** New work picks straight into the Web document. Old journals keep their owner. */
export interface P05RetainedEntry {
  draftId?: string;
  documentId?: string | null;
  document?: { documentId?: string };
  source?: { source_document_id?: string };
  recorded?: boolean;
  outcome?: string | null;
  pending?: unknown;
  unknown?: boolean;
  ownerChecks?: Array<{ outcome?: string }>;
  version?: number;
  accepted?: unknown[];
  form?: Record<string, unknown>;
}
function hasManualWork(value: P05RetainedEntry) {
  if (!value.form || !Array.isArray(value.accepted) || !Number.isSafeInteger(value.version)) return true;
  if ((value.version ?? 0) > 0 || value.accepted.length > 0) return true;
  if (value.form.plannedInput !== undefined && value.form.plannedInput !== '1') return true;
  return Object.entries(value.form).some(([key, field]) => key !== 'plannedInput' &&
    (typeof field === 'string' ? field.trim().length > 0 : Array.isArray(field) ? field.length > 0 : field != null));
}
export type P05EntryMode = 'picking' | 'linked' | 'manual' | 'blocked';

function unresolved(value: P05RetainedEntry | null) {
  return !!value && (!!value.pending || !!value.unknown ||
    (value.ownerChecks !== undefined && !Array.isArray(value.ownerChecks)) ||
    value.ownerChecks?.some(check =>
      !['SUCCEEDED', 'FAILED'].includes(check?.outcome ?? '')) === true);
}

export function p05EntryMode({ linked, manual, resumeDraftId, returnDocumentId,
  startNewDraft = false }: {
  linked: P05RetainedEntry | null;
  manual: P05RetainedEntry | null;
  resumeDraftId?: string;
  returnDocumentId?: string;
  startNewDraft?: boolean;
}): P05EntryMode {
  // Neither unresolved command may disappear behind a new entry mode.
  if (unresolved(linked) && unresolved(manual)) return 'blocked';
  if (unresolved(linked)) return 'linked';
  if (unresolved(manual)) return 'manual';
  if (resumeDraftId) {
    if ([linked?.draftId, linked?.document?.documentId].includes(resumeDraftId))
      return 'linked';
    // A remote or archived legacy draft is still recovered by its original owner.
    return 'manual';
  }
  if (returnDocumentId) {
    if (linked?.source?.source_document_id === returnDocumentId) return 'linked';
    if (manual?.documentId === returnDocumentId) return 'manual';
    return 'manual';
  }
  if (linked && !linked.recorded) return 'linked';
  if (startNewDraft) return 'picking';
  if (manual && manual.outcome !== 'recorded' && hasManualWork(manual)) return 'manual';
  return 'picking';
}
