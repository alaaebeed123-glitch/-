import { useMemo, useSyncExternalStore } from 'react';
import { idbGet, idbSet } from '../../utils/safaraKvStore';
import type {
  CapturedAyahMistake,
  ReportMistakeCategory,
} from '../reports/reportStore';

export type ReviewItemStatus = 'needs_review' | 'mastered';

export interface StudentMushafMistake {
  id: string;
  studentKey: string;
  surahId: number;
  surahName: string;
  ayahNum: number;
  pageNum: number;
  ayahText: string;
  imageDataUrl: string;
  imageAspectRatio: number;
  category: ReportMistakeCategory;
  note: string;
  repeatCount: number;
  status: ReviewItemStatus;
  firstSeenAt: number;
  lastSeenAt: number;
  lastReportId?: string;
}

export interface StudentReadingWeakness {
  id: string;
  studentKey: string;
  text: string;
  unitId?: string;
  subTab?: string;
  bookCat?: string;
  pageNum?: number;
  pageLabel?: string;
  isSentence?: boolean;
  note: string;
  status: ReviewItemStatus;
  inHomework: boolean;
  repeatCount: number;
  createdAt: number;
  updatedAt: number;
}

interface StudentMistakesState {
  mushaf: StudentMushafMistake[];
  reading: StudentReadingWeakness[];
}

const IDB_KEY = 'safara_student_mistakes_v1';
const MAX_MUSHAF_MISTAKES_PER_STUDENT = 200;
const MAX_READING_WEAKNESSES_PER_STUDENT = 200;

function normalizeKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let state: StudentMistakesState = { mushaf: [], reading: [] };
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((cb) => cb());
}

function persist(): void {
  void idbSet<StudentMistakesState>(IDB_KEY, state);
}

function commit(next: StudentMistakesState): void {
  state = next;
  notify();
  persist();
}

function sanitizeState(raw: unknown): StudentMistakesState {
  if (!raw || typeof raw !== 'object') return { mushaf: [], reading: [] };
  const obj = raw as Partial<StudentMistakesState>;
  const mushaf: StudentMushafMistake[] = Array.isArray(obj.mushaf)
    ? obj.mushaf
        .filter(
          (item): item is StudentMushafMistake =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.studentKey === 'string' &&
            item.studentKey.trim().length > 0 &&
            typeof item.surahId === 'number' &&
            typeof item.ayahNum === 'number'
        )
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id : makeId('sm'),
          studentKey: normalizeKey(item.studentKey),
          surahId: item.surahId,
          surahName: typeof item.surahName === 'string' ? item.surahName : '',
          ayahNum: item.ayahNum,
          pageNum: typeof item.pageNum === 'number' ? item.pageNum : 1,
          ayahText: typeof item.ayahText === 'string' ? item.ayahText : '',
          imageDataUrl: typeof item.imageDataUrl === 'string' ? item.imageDataUrl : '',
          imageAspectRatio:
            typeof item.imageAspectRatio === 'number' && item.imageAspectRatio > 0
              ? item.imageAspectRatio
              : 4,
          category:
            item.category === 'memorization' ||
            item.category === 'recitation' ||
            item.category === 'tajweed'
              ? item.category
              : 'recitation',
          note: typeof item.note === 'string' ? item.note : '',
          repeatCount:
            typeof item.repeatCount === 'number' && item.repeatCount >= 1
              ? Math.round(item.repeatCount)
              : 1,
          status: item.status === 'mastered' ? 'mastered' : 'needs_review',
          firstSeenAt: typeof item.firstSeenAt === 'number' ? item.firstSeenAt : Date.now(),
          lastSeenAt: typeof item.lastSeenAt === 'number' ? item.lastSeenAt : Date.now(),
          lastReportId: typeof item.lastReportId === 'string' ? item.lastReportId : undefined,
        }))
    : [];

  const reading: StudentReadingWeakness[] = Array.isArray(obj.reading)
    ? obj.reading
        .filter(
          (item): item is StudentReadingWeakness =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.studentKey === 'string' &&
            item.studentKey.trim().length > 0 &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0
        )
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id : makeId('sr'),
          studentKey: normalizeKey(item.studentKey),
          text: item.text.trim(),
          unitId: typeof item.unitId === 'string' && item.unitId ? item.unitId : undefined,
          subTab: typeof item.subTab === 'string' && item.subTab ? item.subTab : undefined,
          bookCat: typeof item.bookCat === 'string' && item.bookCat ? item.bookCat : undefined,
          pageNum:
            typeof item.pageNum === 'number' && Number.isFinite(item.pageNum) && item.pageNum > 0
              ? Math.round(item.pageNum)
              : undefined,
          pageLabel:
            typeof item.pageLabel === 'string' && item.pageLabel ? item.pageLabel : undefined,
          isSentence: typeof item.isSentence === 'boolean' ? item.isSentence : undefined,
          note: typeof item.note === 'string' ? item.note : '',
          status: item.status === 'mastered' ? 'mastered' : 'needs_review',
          inHomework: Boolean(item.inHomework),
          repeatCount:
            typeof item.repeatCount === 'number' && item.repeatCount >= 1
              ? Math.round(item.repeatCount)
              : 1,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        }))
    : [];

  return { mushaf, reading };
}

function hydrateFromIndexedDb(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  void idbGet<StudentMistakesState>(IDB_KEY).then((loaded) => {
    if (!loaded) return;
    const clean = sanitizeState(loaded);
    if (clean.mushaf.length === 0 && clean.reading.length === 0) return;

    // Merge with any items created before IDB finished loading
    const mushafMap = new Map<string, StudentMushafMistake>();
    for (const item of clean.mushaf) {
      mushafMap.set(`${item.studentKey}|${item.surahId}|${item.ayahNum}`, item);
    }
    for (const cur of state.mushaf) {
      const k = `${cur.studentKey}|${cur.surahId}|${cur.ayahNum}`;
      const existing = mushafMap.get(k);
      if (!existing || cur.lastSeenAt >= existing.lastSeenAt) {
        mushafMap.set(k, cur);
      }
    }

    const readingMap = new Map<string, StudentReadingWeakness>();
    for (const item of clean.reading) {
      readingMap.set(`${item.studentKey}|${item.text}`, item);
    }
    for (const cur of state.reading) {
      const k = `${cur.studentKey}|${cur.text}`;
      const existing = readingMap.get(k);
      if (!existing || cur.updatedAt >= existing.updatedAt) {
        readingMap.set(k, cur);
      }
    }

    state = {
      mushaf: Array.from(mushafMap.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt),
      reading: Array.from(readingMap.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    };
    notify();
  });
}

if (typeof window !== 'undefined') {
  hydrateFromIndexedDb();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot(): StudentMistakesState {
  return state;
}

export function useStudentMistakesSnapshot(): StudentMistakesState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useStudentMistakes(studentName: string | null | undefined): {
  mushaf: StudentMushafMistake[];
  reading: StudentReadingWeakness[];
  openCount: number;
} {
  const snap = useStudentMistakesSnapshot();
  const key = studentName ? normalizeKey(studentName) : '';
  return useMemo(() => {
    if (!key) return { mushaf: [], reading: [], openCount: 0 };
    const mushaf = snap.mushaf
      .filter((m) => m.studentKey === key)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    const reading = snap.reading
      .filter((r) => r.studentKey === key)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const openCount =
      mushaf.filter((m) => m.status === 'needs_review').length +
      reading.filter((r) => r.status === 'needs_review').length;
    return { mushaf, reading, openCount };
  }, [snap, key]);
}

function mergeOneMushafMistake(
  list: StudentMushafMistake[],
  studentKey: string,
  mistake: CapturedAyahMistake,
  reportId?: string,
  now = Date.now()
): StudentMushafMistake[] {
  const idx = list.findIndex(
    (m) =>
      m.studentKey === studentKey &&
      m.surahId === mistake.surahId &&
      m.ayahNum === mistake.ayahNum
  );
  if (idx >= 0) {
    const existing = list[idx];
    const isNewReportOccurrence =
      Boolean(reportId) && existing.lastReportId !== reportId;
    const nextRepeat = isNewReportOccurrence
      ? existing.repeatCount + 1
      : existing.repeatCount;
    const next = list.slice();
    next[idx] = {
      ...existing,
      surahName: mistake.surahName || existing.surahName,
      pageNum: mistake.pageNum || existing.pageNum,
      ayahText: mistake.ayahText || existing.ayahText,
      imageDataUrl: mistake.imageDataUrl || existing.imageDataUrl,
      imageAspectRatio: mistake.imageAspectRatio || existing.imageAspectRatio,
      category: mistake.category || existing.category,
      note: mistake.note?.trim() ? mistake.note.trim() : existing.note,
      repeatCount: nextRepeat,
      status: isNewReportOccurrence ? 'needs_review' : existing.status,
      lastSeenAt: Math.max(existing.lastSeenAt, mistake.capturedAt || now),
      lastReportId: reportId || existing.lastReportId,
    };
    return next;
  }

  const created: StudentMushafMistake = {
    id: makeId('sm'),
    studentKey,
    surahId: mistake.surahId,
    surahName: mistake.surahName,
    ayahNum: mistake.ayahNum,
    pageNum: mistake.pageNum,
    ayahText: mistake.ayahText,
    imageDataUrl: mistake.imageDataUrl,
    imageAspectRatio: mistake.imageAspectRatio || 4,
    category: mistake.category || 'recitation',
    note: mistake.note?.trim() || '',
    repeatCount: 1,
    status: 'needs_review',
    firstSeenAt: mistake.capturedAt || now,
    lastSeenAt: mistake.capturedAt || now,
    lastReportId: reportId,
  };

  const forStudent = list.filter((m) => m.studentKey === studentKey);
  const others = list.filter((m) => m.studentKey !== studentKey);
  const trimmedStudent = [created, ...forStudent]
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, MAX_MUSHAF_MISTAKES_PER_STUDENT);
  return [...trimmedStudent, ...others];
}

export function syncReportMistakeToStudent(
  studentName: string,
  mistake: CapturedAyahMistake,
  reportId?: string
): void {
  const key = normalizeKey(studentName);
  if (!key) return;
  const nextMushaf = mergeOneMushafMistake(state.mushaf, key, mistake, reportId);
  commit({ ...state, mushaf: nextMushaf });
}

export function syncAllReportMistakesToStudent(
  studentName: string,
  mistakes: ReadonlyArray<CapturedAyahMistake>,
  reportId?: string
): void {
  const key = normalizeKey(studentName);
  if (!key || mistakes.length === 0) return;
  let nextMushaf = state.mushaf;
  const now = Date.now();
  for (const mistake of mistakes) {
    nextMushaf = mergeOneMushafMistake(nextMushaf, key, mistake, reportId, now);
  }
  commit({ ...state, mushaf: nextMushaf });
}

export function toggleStudentMushafMistakeStatus(id: string): void {
  const idx = state.mushaf.findIndex((m) => m.id === id);
  if (idx === -1) return;
  const next = state.mushaf.slice();
  const cur = next[idx];
  next[idx] = {
    ...cur,
    status: cur.status === 'mastered' ? 'needs_review' : 'mastered',
  };
  commit({ ...state, mushaf: next });
}

export function updateStudentMushafMistakeNote(id: string, note: string): void {
  const idx = state.mushaf.findIndex((m) => m.id === id);
  if (idx === -1) return;
  const next = state.mushaf.slice();
  next[idx] = { ...next[idx], note };
  commit({ ...state, mushaf: next });
}

export function removeStudentMushafMistake(id: string): void {
  const next = state.mushaf.filter((m) => m.id !== id);
  if (next.length === state.mushaf.length) return;
  commit({ ...state, mushaf: next });
}

export function addOrUpdateReadingWeakness(
  studentName: string,
  input: {
    text: string;
    unitId?: string;
    subTab?: string;
    bookCat?: string;
    pageNum?: number;
    pageLabel?: string;
    isSentence?: boolean;
    note?: string;
    toggleIfExists?: boolean;
  }
): { action: 'added' | 'removed' | 'updated'; item?: StudentReadingWeakness } {
  const key = normalizeKey(studentName);
  const cleanText = input.text.trim();
  if (!key || !cleanText) return { action: 'updated' };

  const existingIdx = state.reading.findIndex(
    (r) => r.studentKey === key && r.text === cleanText
  );
  const now = Date.now();

  if (existingIdx >= 0) {
    const existing = state.reading[existingIdx];
    if (input.toggleIfExists && existing.status === 'needs_review') {
      const nextReading = state.reading.filter((r) => r.id !== existing.id);
      commit({ ...state, reading: nextReading });
      return { action: 'removed' };
    }
    const updated: StudentReadingWeakness = {
      ...existing,
      unitId: input.unitId ?? existing.unitId,
      subTab: input.subTab ?? existing.subTab,
      bookCat: input.bookCat ?? existing.bookCat,
      pageNum: input.pageNum ?? existing.pageNum,
      pageLabel: input.pageLabel ?? existing.pageLabel,
      isSentence: input.isSentence ?? existing.isSentence,
      note: input.note?.trim() ? input.note.trim() : existing.note,
      status: 'needs_review',
      repeatCount:
        existing.status === 'mastered' ? existing.repeatCount + 1 : existing.repeatCount,
      updatedAt: now,
    };
    const nextReading = state.reading.slice();
    nextReading[existingIdx] = updated;
    commit({ ...state, reading: nextReading });
    return { action: 'updated', item: updated };
  }

  const created: StudentReadingWeakness = {
    id: makeId('sr'),
    studentKey: key,
    text: cleanText,
    unitId: input.unitId,
    subTab: input.subTab,
    bookCat: input.bookCat,
    pageNum: input.pageNum,
    pageLabel: input.pageLabel,
    isSentence: input.isSentence,
    note: input.note?.trim() || '',
    status: 'needs_review',
    inHomework: false,
    repeatCount: 1,
    createdAt: now,
    updatedAt: now,
  };

  const forStudent = state.reading.filter((r) => r.studentKey === key);
  const others = state.reading.filter((r) => r.studentKey !== key);
  const trimmedStudent = [created, ...forStudent]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_READING_WEAKNESSES_PER_STUDENT);
  commit({ ...state, reading: [...trimmedStudent, ...others] });
  return { action: 'added', item: created };
}

export function toggleStudentReadingWeaknessStatus(id: string): void {
  const idx = state.reading.findIndex((r) => r.id === id);
  if (idx === -1) return;
  const next = state.reading.slice();
  const cur = next[idx];
  next[idx] = {
    ...cur,
    status: cur.status === 'mastered' ? 'needs_review' : 'mastered',
    updatedAt: Date.now(),
  };
  commit({ ...state, reading: next });
}

export function updateStudentReadingWeaknessNote(id: string, note: string): void {
  const idx = state.reading.findIndex((r) => r.id === id);
  if (idx === -1) return;
  const next = state.reading.slice();
  next[idx] = { ...next[idx], note, updatedAt: Date.now() };
  commit({ ...state, reading: next });
}

export function setStudentReadingWeaknessHomework(id: string, inHomework: boolean): void {
  const idx = state.reading.findIndex((r) => r.id === id);
  if (idx === -1) return;
  const next = state.reading.slice();
  next[idx] = { ...next[idx], inHomework, updatedAt: Date.now() };
  commit({ ...state, reading: next });
}

export function setManyReadingWeaknessesHomework(ids: ReadonlyArray<string>, inHomework: boolean): void {
  if (ids.length === 0) return;
  const idSet = new Set(ids);
  const now = Date.now();
  const next = state.reading.map((item) =>
    idSet.has(item.id) ? { ...item, inHomework, updatedAt: now } : item
  );
  commit({ ...state, reading: next });
}

export function removeStudentReadingWeakness(id: string): void {
  const next = state.reading.filter((r) => r.id !== id);
  if (next.length === state.reading.length) return;
  commit({ ...state, reading: next });
}

export function syncStudentMistakesNameRename(oldName: string, newName: string): void {
  const oldKey = normalizeKey(oldName);
  const newKey = normalizeKey(newName);
  if (!oldKey || !newKey || oldKey === newKey) return;
  let changed = false;
  const nextMushaf = state.mushaf.map((m) => {
    if (m.studentKey !== oldKey) return m;
    changed = true;
    return { ...m, studentKey: newKey };
  });
  const nextReading = state.reading.map((r) => {
    if (r.studentKey !== oldKey) return r;
    changed = true;
    return { ...r, studentKey: newKey };
  });
  if (changed) {
    commit({ mushaf: nextMushaf, reading: nextReading });
  }
}

export function deleteAllMistakesForStudent(studentName: string): void {
  const key = normalizeKey(studentName);
  if (!key) return;
  const nextMushaf = state.mushaf.filter((m) => m.studentKey !== key);
  const nextReading = state.reading.filter((r) => r.studentKey !== key);
  if (nextMushaf.length === state.mushaf.length && nextReading.length === state.reading.length) {
    return;
  }
  commit({ mushaf: nextMushaf, reading: nextReading });
}
