import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpLeft,
  BookMarked,
  BookOpen,
  Check,
  ClipboardCheck,
  Edit3,
  FilePlus2,
  Flag,
  GraduationCap,
  Layers,
  NotebookPen,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getReadingBookPageOption,
  READING_UNITS,
  READING_UNIT_PAGES,
} from '../../data/platformCurriculum';
import { INITIAL_MUSHAF_SURAHS, toArabicDigits } from '../../utils/mushafData';
import { useAnnotationActions } from '../annotation';
import {
  archiveAndStartNewReport,
  loadReportFromHistory,
  MISTAKE_CATEGORY_LABELS,
  RATING_LABELS,
  requestJumpToMushafAyah,
  updateReportDraft,
  useSessionReport,
} from '../reports/reportStore';
import { listPdfBooks } from '../books/booksStorage';
import type { PdfBookMeta } from '../books/booksTypes';
import {
  getTajweedTabsForTopic,
  TAJWEED_TOPICS,
  type TajweedTabId,
} from '../tajweed/tajweedConfig';
import { loadWhiteboardState, saveWhiteboardState } from '../whiteboard/whiteboardStorage';
import {
  addOrUpdateMushafBookmark,
  BOOKMARK_KIND_LABELS,
  removeMushafBookmark,
  setAllMushafBookmarks,
  useMushafBookmarks,
  type MushafBookmark,
  type MushafBookmarkKind,
} from './mushafBookmarksStore';
import {
  createStudentProfile,
  deleteStudentProfileByName,
  normalizeStudentKey,
  STUDENT_LEVEL_LABELS,
  upsertStudentProfileByName,
  useStudentsDirectory,
  type StudentLevel,
} from './studentStore';
import {
  addOrUpdateReadingWeakness,
  deleteAllMistakesForStudent,
  removeStudentMushafMistake,
  removeStudentReadingWeakness,
  setManyReadingWeaknessesHomework,
  setStudentReadingWeaknessHomework,
  syncStudentMistakesNameRename,
  toggleStudentMushafMistakeStatus,
  toggleStudentReadingWeaknessStatus,
  updateStudentMushafMistakeNote,
  updateStudentReadingWeaknessNote,
  useStudentMistakes,
  useStudentMistakesSnapshot,
  type StudentMushafMistake,
  type StudentReadingWeakness,
} from './studentMistakesStore';

export interface StudentNavigationRequest {
  view: 'mushaf' | 'tajweed' | 'reading' | 'books' | 'whiteboard' | 'reports';
  tajweedTopic?: string;
  tajweedTab?: TajweedTabId;
  readingTarget?: {
    mainCat: string;
    subTab: string;
    bookCat?: string;
    pageNum?: number;
    itemText?: string;
    itemIndex?: number;
    isSentence?: boolean;
    studentKey?: string;
  };
  bookTarget?: { bookId: string; pageNum?: number };
}

interface StudentsProgramProps {
  isActive?: boolean;
  onNavigateProgram: (req: StudentNavigationRequest) => void;
}

const LEVEL_OPTIONS: StudentLevel[] = ['foundation', 'memorization'];
const BOOKMARK_KINDS: MushafBookmarkKind[] = ['hifz', 'review', 'stop'];

function formatArabicDateShort(timestamp: number): string {
  if (!timestamp) return '—';
  try {
    return new Date(timestamp).toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

function formatIsoReportDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return toArabicDigits(isoDate);
  const [y, m, d] = parts;
  return `${toArabicDigits(d)} / ${toArabicDigits(m)} / ${toArabicDigits(y)}`;
}

type DossierTabId = 'overview' | 'review' | 'curriculum' | 'reports';

function getStudentInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'ط';
  return trimmed.charAt(0);
}

function getStudentAvatarTone(level: StudentLevel): string {
  return level === 'foundation' ? 'is-foundation' : 'is-memorization';
}

export const StudentsProgram: React.FC<StudentsProgramProps> = ({
  isActive = true,
  onNavigateProgram,
}) => {
  const { setFallbackSurfaceId, setActiveTool } = useAnnotationActions();
  const directory = useStudentsDirectory();
  const allBookmarks = useMushafBookmarks();
  const { draft: activeReportDraft } = useSessionReport();

  const [selectedStudentKey, setSelectedStudentKey] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('talakah_students_last_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.selectedStudentKey === 'string') return parsed.selectedStudentKey;
      }
    } catch {
      // Ignore storage issues
    }
    return '';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [rosterLevelFilter, setRosterLevelFilter] = useState<'all' | StudentLevel>('all');
  const [dossierTab, setDossierTab] = useState<DossierTabId>('overview');
  const [showAllTrackSections, setShowAllTrackSections] = useState(false);
  const allMistakesSnap = useStudentMistakesSnapshot();

  // Add student inline drawer
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLevel, setNewLevel] = useState<StudentLevel>('memorization');

  // Inline edit header state
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [editName, setEditName] = useState('');
  const [editLevel, setEditLevel] = useState<StudentLevel>('memorization');
  const [editGoal, setEditGoal] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Mushaf stop bookmark form state
  const [bookmarkFilter, setBookmarkFilter] = useState<'all' | MushafBookmarkKind>(() => {
    if (typeof window === 'undefined') return 'all';
    try {
      const raw = window.localStorage.getItem('talakah_students_last_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed?.bookmarkFilter === 'all' ||
          parsed?.bookmarkFilter === 'hifz' ||
          parsed?.bookmarkFilter === 'review' ||
          parsed?.bookmarkFilter === 'stop'
        ) {
          return parsed.bookmarkFilter;
        }
      }
    } catch {
      // Ignore storage issues
    }
    return 'all';
  });
  const [isAddBookmarkOpen, setIsAddBookmarkOpen] = useState(false);
  const [bmSurahId, setBmSurahId] = useState<number>(1);
  const [bmPageNum, setBmPageNum] = useState<number>(1);
  const [bmAyahNum, setBmAyahNum] = useState<string>('');
  const [bmKind, setBmKind] = useState<MushafBookmarkKind>('stop');
  const [bmNote, setBmNote] = useState('');

  const [pdfBooks, setPdfBooks] = useState<PdfBookMeta[]>([]);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listPdfBooks()
      .then((list) => {
        if (!cancelled) setPdfBooks(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isActive) return;
    setFallbackSurfaceId('view:students');
    setActiveTool('cursor');
  }, [isActive, setFallbackSurfaceId, setActiveTool]);

  useEffect(() => {
    if (!statusFeedback) return;
    const t = window.setTimeout(() => setStatusFeedback(null), 2800);
    return () => window.clearTimeout(t);
  }, [statusFeedback]);

  // Keep selectedStudentKey aligned with available entries
  useEffect(() => {
    if (directory.length === 0) {
      if (selectedStudentKey) setSelectedStudentKey('');
      return;
    }
    const stillExists = directory.some((entry) => entry.key === selectedStudentKey);
    if (!stillExists) {
      setSelectedStudentKey(directory[0].key);
    }
  }, [directory, selectedStudentKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'talakah_students_last_state_v1',
        JSON.stringify({ selectedStudentKey, bookmarkFilter })
      );
    } catch {
      // Ignore storage issues
    }
  }, [selectedStudentKey, bookmarkFilter]);

  const openReviewByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of allMistakesSnap.mushaf) {
      if (m.status === 'needs_review') {
        map.set(m.studentKey, (map.get(m.studentKey) ?? 0) + 1);
      }
    }
    for (const r of allMistakesSnap.reading) {
      if (r.status === 'needs_review') {
        map.set(r.studentKey, (map.get(r.studentKey) ?? 0) + 1);
      }
    }
    return map;
  }, [allMistakesSnap]);

  const levelCounts = useMemo(() => {
    const counts = { all: directory.length, foundation: 0, memorization: 0 };
    for (const entry of directory) {
      counts[entry.profile.level] += 1;
    }
    return counts;
  }, [directory]);

  const totalOpenReviewAcrossStudents = useMemo(() => {
    let total = 0;
    for (const count of openReviewByStudent.values()) {
      total += count;
    }
    return total;
  }, [openReviewByStudent]);

  const filteredDirectory = useMemo(() => {
    const q = normalizeStudentKey(searchQuery);
    return directory.filter((entry) => {
      if (rosterLevelFilter !== 'all' && entry.profile.level !== rosterLevelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.includes(q) ||
        STUDENT_LEVEL_LABELS[entry.profile.level].includes(q)
      );
    });
  }, [directory, searchQuery, rosterLevelFilter]);

  const activeEntry = useMemo(
    () => directory.find((entry) => entry.key === selectedStudentKey) ?? directory[0] ?? null,
    [directory, selectedStudentKey]
  );

  const isFoundationStudent = activeEntry?.profile.level === 'foundation';
  const showMushafSections = !isFoundationStudent || showAllTrackSections;
  const showReadingSection = isFoundationStudent || showAllTrackSections;
  const showBooksCard = pdfBooks.length > 0 || Boolean(activeEntry?.profile.book?.bookId);

  const unassignedBookmarks = useMemo(
    () => allBookmarks.filter((bm) => !(bm.studentName || '').trim()),
    [allBookmarks]
  );

  const filteredBookmarks = useMemo(() => {
    if (!activeEntry) return [];
    if (bookmarkFilter === 'all') return activeEntry.bookmarks;
    return activeEntry.bookmarks.filter((bm) => (bm.kind ?? 'stop') === bookmarkFilter);
  }, [activeEntry, bookmarkFilter]);

  const [reviewFilter, setReviewFilter] = useState<'all' | 'mushaf' | 'reading'>('all');
  const [showMasteredReview, setShowMasteredReview] = useState(false);
  const [newWeakText, setNewWeakText] = useState('');
  const [newWeakNote, setNewWeakNote] = useState('');

  const studentMistakes = useStudentMistakes(activeEntry?.name);
  const visibleMushafMistakes = useMemo(
    () =>
      studentMistakes.mushaf.filter(
        (m) => showMasteredReview || m.status === 'needs_review'
      ),
    [studentMistakes.mushaf, showMasteredReview]
  );
  const visibleReadingWeaknesses = useMemo(
    () =>
      studentMistakes.reading.filter(
        (r) => showMasteredReview || r.status === 'needs_review'
      ),
    [studentMistakes.reading, showMasteredReview]
  );
  const unqueuedOpenReading = useMemo(
    () =>
      studentMistakes.reading.filter(
        (r) => r.status === 'needs_review' && !r.inHomework
      ),
    [studentMistakes.reading]
  );
  const masteredCount = useMemo(
    () =>
      studentMistakes.mushaf.filter((m) => m.status === 'mastered').length +
      studentMistakes.reading.filter((r) => r.status === 'mastered').length,
    [studentMistakes.mushaf, studentMistakes.reading]
  );

  const defaultLettersUnit =
    READING_UNITS.find((u) => u.id === 'letters') ?? READING_UNITS[0];

  const selectedReadingUnit = useMemo(() => {
    if (!activeEntry) return defaultLettersUnit;
    return (
      READING_UNITS.find((u) => u.id === activeEntry.profile.reading.unitId) ?? defaultLettersUnit
    );
  }, [activeEntry, defaultLettersUnit]);

  const selectedReadingPages = useMemo(
    () => READING_UNIT_PAGES[selectedReadingUnit.id] ?? [],
    [selectedReadingUnit.id]
  );

  const selectedTajweedTopic = useMemo(() => {
    if (!activeEntry) return TAJWEED_TOPICS[0];
    return (
      TAJWEED_TOPICS.find((t) => t.id === activeEntry.profile.tajweed.topicId) ??
      TAJWEED_TOPICS[0]
    );
  }, [activeEntry]);

  const handleCreateStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createStudentProfile({
      name: newName,
      level: newLevel,
    });
    if (!created) return;
    setSelectedStudentKey(created.name);
    setNewName('');
    setNewLevel('memorization');
    setIsAddOpen(false);
    setStatusFeedback(`تم إنشاء ملف الطالب «${created.name}»`);
  };

  const handleStartEditHeader = () => {
    if (!activeEntry) return;
    setEditName(activeEntry.name);
    setEditLevel(activeEntry.profile.level);
    setEditGoal(activeEntry.profile.goal || '');
    setIsEditingHeader(true);
    setConfirmDeleteKey(null);
  };

  const handleSaveHeaderEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    const cleanNewName = normalizeStudentKey(editName);
    if (!cleanNewName) return;

    const oldName = activeEntry.name;
    if (cleanNewName !== oldName) {
      // Carry over bookmarks linked to the previous student name
      setAllMushafBookmarks((prev) =>
        prev.map((bm) =>
          normalizeStudentKey(bm.studentName || '') === oldName
            ? { ...bm, studentName: cleanNewName }
            : bm
        )
      );
      if (normalizeStudentKey(activeReportDraft.studentName) === oldName) {
        updateReportDraft({ studentName: cleanNewName });
      }
      syncStudentMistakesNameRename(oldName, cleanNewName);
      deleteStudentProfileByName(oldName);
    }

    const updated = upsertStudentProfileByName(cleanNewName, (cur) => ({
      ...cur,
      name: cleanNewName,
      level: editLevel,
      goal: editGoal.trim(),
    }));
    if (updated) {
      setSelectedStudentKey(updated.name);
    }
    setIsEditingHeader(false);
    setStatusFeedback('تم تحديث بيانات الطالب');
  };

  const handleDeleteStudent = (targetName: string) => {
    deleteStudentProfileByName(targetName);
    deleteAllMistakesForStudent(targetName);
    setAllMushafBookmarks((prev) =>
      prev.map((bm) =>
        normalizeStudentKey(bm.studentName || '') === normalizeStudentKey(targetName)
          ? { ...bm, studentName: undefined }
          : bm
      )
    );
    setConfirmDeleteKey(null);
    setIsEditingHeader(false);
    setStatusFeedback(`تمت إزالة ملف «${targetName}»`);
  };

  const handleAddManualWeakness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    const clean = newWeakText.trim();
    if (!clean) return;
    const res = addOrUpdateReadingWeakness(activeEntry.name, {
      text: clean,
      note: newWeakNote.trim(),
      unitId: activeEntry.profile.reading.unitId,
      subTab: activeEntry.profile.reading.subTab,
      bookCat: activeEntry.profile.reading.bookCat,
      pageNum: activeEntry.profile.reading.pageNum,
      pageLabel: activeEntry.profile.reading.pageLabel,
    });
    setNewWeakText('');
    setNewWeakNote('');
    setStatusFeedback(
      res.action === 'added'
        ? `تمت إضافة «${clean}» لقائمة المراجعة`
        : `تم تحديث «${clean}» في قائمة المراجعة`
    );
  };

  const handleToggleWeaknessHomework = (item: StudentReadingWeakness) => {
    if (!activeEntry) return;
    if (item.inHomework) {
      setStudentReadingWeaknessHomework(item.id, false);
      setStatusFeedback(`تمت إزالة علامة الواجب عن «${item.text}»`);
      return;
    }
    const line = item.note.trim()
      ? `مراجعة «${item.text}» (${item.note.trim()})`
      : `مراجعة «${item.text}»`;
    upsertStudentProfileByName(activeEntry.name, (cur) => {
      const existing = cur.whiteboard.nextAssignment.trim();
      const nextAssignment = existing
        ? existing.includes(`«${item.text}»`)
          ? existing
          : `${existing}\n${line}`
        : line;
      return {
        whiteboard: {
          ...cur.whiteboard,
          nextAssignment,
          updatedAt: Date.now(),
        },
      };
    });
    setStudentReadingWeaknessHomework(item.id, true);
    setStatusFeedback(`تمت إضافة «${item.text}» إلى واجب الحصة القادمة`);
  };

  const handleAddAllReadingToHomework = () => {
    if (!activeEntry || unqueuedOpenReading.length === 0) return;
    const itemsText = unqueuedOpenReading.map((r) => `«${r.text}»`).join('، ');
    const line = `مراجعة غير المتقن في القراءة: ${itemsText}`;
    upsertStudentProfileByName(activeEntry.name, (cur) => {
      const existing = cur.whiteboard.nextAssignment.trim();
      return {
        whiteboard: {
          ...cur.whiteboard,
          nextAssignment: existing ? `${existing}\n${line}` : line,
          updatedAt: Date.now(),
        },
      };
    });
    setManyReadingWeaknessesHomework(
      unqueuedOpenReading.map((r) => r.id),
      true
    );
    setStatusFeedback(`تمت إضافة ${toArabicDigits(unqueuedOpenReading.length)} عناصر إلى واجب الحصة القادمة`);
  };

  const handleOpenSavedMistakeInMushaf = (m: StudentMushafMistake) => {
    requestJumpToMushafAyah(m.pageNum, m.surahId, m.ayahNum);
    onNavigateProgram({ view: 'mushaf' });
  };

  const handleOpenWeaknessInReading = (item: StudentReadingWeakness) => {
    if (!activeEntry) return;
    const unitId = item.unitId || activeEntry.profile.reading.unitId;
    const subTab = item.subTab || activeEntry.profile.reading.subTab;
    onNavigateProgram({
      view: 'reading',
      readingTarget: {
        mainCat: unitId,
        subTab,
        bookCat: item.bookCat,
        pageNum: item.pageNum,
        itemText: item.text,
        isSentence: item.isSentence,
        studentKey: activeEntry.key,
      },
    });
  };

  const handleSurahSelectChange = (surahId: number) => {
    setBmSurahId(surahId);
    const meta = INITIAL_MUSHAF_SURAHS.find((s) => s.id === surahId);
    if (meta) {
      setBmPageNum(meta.startPage);
    }
  };

  const handleSaveStudentBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    const surahMeta =
      INITIAL_MUSHAF_SURAHS.find((s) => s.id === bmSurahId) ?? INITIAL_MUSHAF_SURAHS[0];
    const parsedAyah = Number.parseInt(bmAyahNum, 10);
    const ayahNum = Number.isFinite(parsedAyah) && parsedAyah > 0 ? parsedAyah : undefined;
    const safePage = Math.max(1, Math.min(604, Math.round(bmPageNum) || surahMeta.startPage));

    const defaultLabel = ayahNum
      ? `سورة ${surahMeta.name} · الآية ${toArabicDigits(ayahNum)}`
      : `سورة ${surahMeta.name} · صفحة ${toArabicDigits(safePage)}`;

    const bm: MushafBookmark = {
      id: `bm_${Date.now()}`,
      pageNum: safePage,
      surahName: surahMeta.name,
      surahId: surahMeta.id,
      ayahNum,
      focusedKeys: ayahNum ? [`${surahMeta.id}:${ayahNum}`] : undefined,
      label: bmNote.trim() || defaultLabel,
      studentName: activeEntry.name,
      kind: bmKind,
      createdAt: Date.now(),
    };
    addOrUpdateMushafBookmark(bm);
    upsertStudentProfileByName(activeEntry.name, (cur) => cur);
    setBmNote('');
    setBmAyahNum('');
    setIsAddBookmarkOpen(false);
    setStatusFeedback(`تم تسجيل موضع التوقف في سورة ${surahMeta.name}`);
  };

  const handleAssignBookmarkToActive = (bookmark: MushafBookmark) => {
    if (!activeEntry) return;
    setAllMushafBookmarks((prev) =>
      prev.map((item) =>
        item.id === bookmark.id ? { ...item, studentName: activeEntry.name } : item
      )
    );
    upsertStudentProfileByName(activeEntry.name, (cur) => cur);
    setStatusFeedback(`تم ربط العلامة بملف «${activeEntry.name}»`);
  };

  const handleOpenBookmarkInMushaf = (bm: MushafBookmark) => {
    requestJumpToMushafAyah(bm.pageNum, bm.surahId ?? 0, bm.ayahNum ?? 0);
    onNavigateProgram({ view: 'mushaf' });
  };

  const handleToggleTajweedCompleted = (topicId: string) => {
    if (!activeEntry) return;
    upsertStudentProfileByName(activeEntry.name, (cur) => {
      const exists = cur.tajweed.completedTopicIds.includes(topicId);
      const nextCompleted = exists
        ? cur.tajweed.completedTopicIds.filter((id) => id !== topicId)
        : [...cur.tajweed.completedTopicIds, topicId];
      return {
        tajweed: {
          ...cur.tajweed,
          completedTopicIds: nextCompleted,
          updatedAt: Date.now(),
        },
      };
    });
  };

  const handleToggleReadingUnitCompleted = (unitId: string) => {
    if (!activeEntry) return;
    upsertStudentProfileByName(activeEntry.name, (cur) => {
      const exists = cur.reading.completedUnitIds.includes(unitId);
      const nextCompleted = exists
        ? cur.reading.completedUnitIds.filter((id) => id !== unitId)
        : [...cur.reading.completedUnitIds, unitId];
      return {
        reading: {
          ...cur.reading,
          completedUnitIds: nextCompleted,
          updatedAt: Date.now(),
        },
      };
    });
  };

  const handleStartReportForStudent = () => {
    if (!activeEntry) return;
    const latestBookmark = activeEntry.bookmarks[0];
    const hasExistingDraftContent =
      activeReportDraft.studentName.trim() !== '' &&
      normalizeStudentKey(activeReportDraft.studentName) !== activeEntry.name &&
      (activeReportDraft.mistakes.length > 0 ||
        activeReportDraft.newHifzToday.trim() !== '' ||
        activeReportDraft.teacherNote.trim() !== '');

    if (hasExistingDraftContent) {
      archiveAndStartNewReport();
    }

    updateReportDraft({
      studentName: activeEntry.name,
      surahSummary: latestBookmark
        ? `سورة ${latestBookmark.surahName} (ص ${toArabicDigits(latestBookmark.pageNum)})`
        : activeReportDraft.surahSummary,
      nextHifz: activeEntry.profile.whiteboard.nextAssignment || activeReportDraft.nextHifz,
      teacherNote: activeEntry.profile.notes || activeReportDraft.teacherNote,
    });
    onNavigateProgram({ view: 'reports' });
  };

  const handleOpenWhiteboardForStudent = () => {
    if (!activeEntry) return;
    const pageId = activeEntry.profile.whiteboard.pageId;
    if (pageId) {
      const wbState = loadWhiteboardState();
      if (wbState.pages.some((p) => p.id === pageId)) {
        saveWhiteboardState({ ...wbState, activePageId: pageId });
      }
    }
    onNavigateProgram({ view: 'whiteboard' });
  };

  const handleSelectStudent = (key: string) => {
    setSelectedStudentKey(key);
    setIsEditingHeader(false);
    setConfirmDeleteKey(null);
    setShowAllTrackSections(false);
    setIsAddBookmarkOpen(false);
    setNewWeakText('');
    setNewWeakNote('');
    setReviewFilter('all');
    setShowMasteredReview(false);
  };

  const openReadingPreview = studentMistakes.reading.filter((r) => r.status === 'needs_review');
  const openMushafPreview = studentMistakes.mushaf.filter((m) => m.status === 'needs_review');

  const tajweedCompletedCount = activeEntry?.profile.tajweed.completedTopicIds.length ?? 0;
  const tajweedPct =
    TAJWEED_TOPICS.length > 0
      ? Math.round((tajweedCompletedCount / TAJWEED_TOPICS.length) * 100)
      : 0;
  const readingCompletedCount = activeEntry?.profile.reading.completedUnitIds.length ?? 0;
  const readingPct =
    READING_UNITS.length > 0
      ? Math.round((readingCompletedCount / READING_UNITS.length) * 100)
      : 0;
  const latestStudentBookmark = activeEntry?.bookmarks[0] ?? null;
  const latestStudentReport = activeEntry?.reports[0] ?? null;

  const renderHomeworkSection = (compact = false) => {
    if (!activeEntry) return null;
    return (
      <section
        className={`student-section-card ${compact ? 'is-compact-card' : ''}`}
        aria-labelledby={compact ? 'sec-wb-overview-title' : 'sec-wb-title'}
      >
        <div className="student-section-head">
          <div className="student-section-heading-group">
            <span className="student-section-icon-wrap is-violet" aria-hidden="true">
              <PenTool className="w-4 h-4" />
            </span>
            <div>
              <h3
                id={compact ? 'sec-wb-overview-title' : 'sec-wb-title'}
                className="student-section-title"
              >
                الواجب وملاحظات المعلم
              </h3>
              <p className="student-section-sub">
                يُرسل تلقائياً إلى تقرير الحصة عند الضغط على «بدء تقرير حصة»
              </p>
            </div>
          </div>
          <button
            type="button"
            className="students-jump-btn"
            onClick={handleOpenWhiteboardForStudent}
          >
            <span>فتح السبورة</span>
            <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <label className="student-field">
          <span className="student-field-label">الواجب والمطلوب للحصة القادمة</span>
          <textarea
            rows={compact ? 3 : 2}
            className="students-textarea"
            value={activeEntry.profile.whiteboard.nextAssignment}
            onChange={(e) =>
              upsertStudentProfileByName(activeEntry.name, (cur) => ({
                whiteboard: {
                  ...cur.whiteboard,
                  nextAssignment: e.target.value,
                  updatedAt: Date.now(),
                },
              }))
            }
            placeholder="مثال: تحضير وجه من سورة لقمان مع التشديد على أحكام الميم الساكنة"
          />
        </label>

        <label className="student-field">
          <span className="student-field-label">ملاحظات المعلم العامة</span>
          <textarea
            rows={compact ? 2 : 2}
            className="students-textarea"
            value={activeEntry.profile.notes}
            onChange={(e) =>
              upsertStudentProfileByName(activeEntry.name, () => ({
                notes: e.target.value,
              }))
            }
            placeholder="نقاط القوة والجوانب التي تحتاج تركيزاً مستمراً..."
          />
        </label>
      </section>
    );
  };

  return (
    <main id="students-standalone-shell" className="students-shell" dir="rtl" aria-label="ملف الطالب الشامل">
        {statusFeedback && (
          <div className="students-status-toast" role="status" aria-live="polite">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{statusFeedback}</span>
          </div>
        )}

        <div className="students-workspace">
          {/* Right Pane: Students Directory Roster */}
          <aside className="students-sidebar" aria-label="قائمة الطلاب">
            <div className="students-sidebar-head">
              <div className="students-sidebar-title-row">
                <span className="students-sidebar-icon-wrap" aria-hidden="true">
                  <Users className="w-4 h-4" />
                </span>
                <div className="students-sidebar-heading-text">
                  <h2 className="students-sidebar-title">
                    الطلاب ({toArabicDigits(directory.length)})
                  </h2>
                </div>
              </div>
              <button
                type="button"
                className={`students-add-toggle-btn ${isAddOpen ? 'is-open' : ''}`}
                onClick={() => setIsAddOpen((v) => !v)}
              >
                {isAddOpen ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>{isAddOpen ? 'إغلاق' : 'إضافة'}</span>
              </button>
            </div>

            {isAddOpen && (
              <form className="students-create-form" onSubmit={handleCreateStudent}>
                <input
                  type="text"
                  className="students-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="اسم الطالب الثلاثي أو الثنائي"
                  required
                  autoFocus
                />
                <div className="students-create-row">
                  <select
                    className="students-select"
                    value={newLevel}
                    onChange={(e) => setNewLevel(e.target.value as StudentLevel)}
                    aria-label="المسار التعليمي"
                  >
                    {LEVEL_OPTIONS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {STUDENT_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="students-primary-btn w-full">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>حفظ ملف الطالب</span>
                </button>
              </form>
            )}

            <div className="students-search-box">
              <Search className="w-4 h-4 students-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="students-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الطالب أو المسار..."
                aria-label="بحث في قائمة الطلاب"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="students-search-clear-btn"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث"
                  title="مسح البحث"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {directory.length > 0 && (
              <div className="students-level-tabs" role="tablist" aria-label="تصفية حسب المسار">
                {(
                  [
                    ['all', `الكل (${toArabicDigits(levelCounts.all)})`],
                    ['foundation', 'تأسيس'],
                    ['memorization', 'قرآن'],
                  ] as const
                ).map(([lvl, label]) => (
                  <button
                    key={lvl}
                    type="button"
                    role="tab"
                    aria-selected={rosterLevelFilter === lvl}
                    className={`students-level-tab ${rosterLevelFilter === lvl ? 'is-active' : ''}`}
                    onClick={() => setRosterLevelFilter(lvl)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {filteredDirectory.length > 0 ? (
              <div className="students-roster-list" role="tablist" aria-label="اختيار ملف طالب">
                {filteredDirectory.map((entry) => {
                  const isActive = activeEntry?.key === entry.key;
                  const latestBm = entry.bookmarks[0];
                  const openReviewCount = openReviewByStudent.get(entry.key) ?? 0;
                  const readingUnit = READING_UNITS.find(
                    (u) => u.id === entry.profile.reading.unitId
                  );
                  const readingStopSummary = [
                    readingUnit?.shortTitle ?? 'التأسيس',
                    entry.profile.reading.pageNum
                      ? `ص ${toArabicDigits(entry.profile.reading.pageNum)}`
                      : null,
                    entry.profile.reading.itemText
                      ? `«${entry.profile.reading.itemText}»`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const stopSummary = latestBm
                    ? `${latestBm.surahName} ص ${toArabicDigits(latestBm.pageNum)}`
                    : readingStopSummary;

                  return (
                    <button
                      key={entry.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`students-roster-item ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSelectStudent(entry.key)}
                    >
                      <span
                        className={`students-roster-avatar ${getStudentAvatarTone(entry.profile.level)}`}
                        aria-hidden="true"
                      >
                        {getStudentInitial(entry.name)}
                      </span>
                      <div className="students-roster-body">
                        <div className="students-roster-name-row">
                          <span className="students-roster-name">{entry.name}</span>
                          <span className="students-roster-level">
                            {STUDENT_LEVEL_LABELS[entry.profile.level]}
                          </span>
                        </div>
                        <span className="students-roster-stop">{stopSummary}</span>
                        {openReviewCount > 0 && (
                          <span className="students-roster-meta">
                            <span className="students-roster-meta-alert">
                              {toArabicDigits(openReviewCount)} للمراجعة
                            </span>
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="students-roster-empty">
                {directory.length === 0 ? (
                  <p>
                    لا توجد ملفات طلاب مسجلة بعد. أضِف طالباً جديداً أو سجّل علامة توقف باسم طالب من
                    المصحف أو تقرير الحصص ليظهر هنا تلقائياً.
                  </p>
                ) : (
                  <p>
                    لا توجد نتائج مطابقة
                    {searchQuery ? ` للبحث «${searchQuery}»` : ' في هذا المسار'}.
                  </p>
                )}
              </div>
            )}

            {unassignedBookmarks.length > 0 && activeEntry && (
              <div className="students-unassigned-box">
                <div className="students-unassigned-title">
                  علامات مصحف بدون اسم طالب ({toArabicDigits(unassignedBookmarks.length)})
                </div>
                <div className="students-unassigned-list">
                  {unassignedBookmarks.slice(0, 4).map((bm) => (
                    <div key={bm.id} className="students-unassigned-row">
                      <span className="students-unassigned-label">
                        {bm.surahName} · ص {toArabicDigits(bm.pageNum)}
                      </span>
                      <button
                        type="button"
                        className="students-link-btn"
                        onClick={() => handleAssignBookmarkToActive(bm)}
                      >
                        ربط بـ {activeEntry.name}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {directory.length > 0 && (
              <div className="students-sidebar-footer">
                <span>{toArabicDigits(directory.length)} طالب مسجّل</span>
                {totalOpenReviewAcrossStudents > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="is-alert">
                      {toArabicDigits(totalOpenReviewAcrossStudents)} نقطة مراجعة مفتوحة
                    </span>
                  </>
                )}
              </div>
            )}
          </aside>

          {/* Left/Main Pane: Active Student Dossier */}
          <section className="students-dossier-pane" aria-label="تفاصيل ملف الطالب">
            {!activeEntry ? (
              <div className="students-empty-hero">
                <div className="students-empty-icon" aria-hidden="true">
                  <UserCheck className="w-8 h-8" strokeWidth={1.8} />
                </div>
                <h2 className="students-empty-title">ابدأ بإنشاء أول ملف طالب</h2>
                <p className="students-empty-desc">
                  يجمع هذا القسم لكل طالب آخر موضع توقف له في المصحف الشريف، ودرسه الحالي في التجويد
                  والتدريب القرائي، ولوحة السبورة المرتبطة به، وسجل تقارير حصصه في صفحة واحدة.
                </p>
                <button
                  type="button"
                  className="students-primary-btn"
                  onClick={() => setIsAddOpen(true)}
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>إضافة طالب الآن</span>
                </button>
              </div>
            ) : (
              <>
                {/* Dossier Header */}
                <header className="student-dossier-header">
                  {!isEditingHeader ? (
                    <>
                      <div className="student-header-main">
                        <span
                          className={`student-header-avatar ${getStudentAvatarTone(activeEntry.profile.level)}`}
                          aria-hidden="true"
                        >
                          {getStudentInitial(activeEntry.name)}
                        </span>
                        <div className="student-header-identity">
                          <div className="student-header-title-row">
                            <h2 className="student-header-name">{activeEntry.name}</h2>
                            <span className="student-header-track">
                              {STUDENT_LEVEL_LABELS[activeEntry.profile.level]}
                            </span>
                          </div>
                          {activeEntry.profile.goal.trim() && (
                            <p className="student-header-goal">{activeEntry.profile.goal.trim()}</p>
                          )}
                          <div className="student-header-meta">
                            <span>{toArabicDigits(activeEntry.reports.length)} تقرير حصة</span>
                            <span aria-hidden="true">·</span>
                            <span>{toArabicDigits(activeEntry.bookmarks.length)} موضع توقف</span>
                            {activeEntry.profile.updatedAt > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>آخر تحديث: {formatArabicDateShort(activeEntry.profile.updatedAt)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="student-header-actions">
                        <button
                          type="button"
                          className="students-primary-btn"
                          onClick={handleStartReportForStudent}
                        >
                          <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                          <span>بدء تقرير حصة</span>
                        </button>
                        <button
                          type="button"
                          className="students-secondary-btn"
                          onClick={handleStartEditHeader}
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>تعديل</span>
                        </button>
                        {confirmDeleteKey === activeEntry.key ? (
                          <div className="student-delete-confirm">
                            <button
                              type="button"
                              className="students-danger-btn"
                              onClick={() => handleDeleteStudent(activeEntry.name)}
                            >
                              تأكيد الحذف
                            </button>
                            <button
                              type="button"
                              className="students-secondary-btn"
                              onClick={() => setConfirmDeleteKey(null)}
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="students-icon-btn"
                            onClick={() => setConfirmDeleteKey(activeEntry.key)}
                            aria-label={`حذف ملف ${activeEntry.name}`}
                            title="حذف ملف الطالب"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <form className="student-header-edit-form" onSubmit={handleSaveHeaderEdit}>
                      <div className="student-edit-grid">
                        <label className="student-field">
                          <span className="student-field-label">اسم الطالب</span>
                          <input
                            type="text"
                            className="students-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            required
                          />
                        </label>
                        <label className="student-field">
                          <span className="student-field-label">المسار</span>
                          <select
                            className="students-select"
                            value={editLevel}
                            onChange={(e) => setEditLevel(e.target.value as StudentLevel)}
                          >
                            {LEVEL_OPTIONS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {STUDENT_LEVEL_LABELS[lvl]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="student-field is-wide">
                          <span className="student-field-label">الهدف التعليمي (اختياري)</span>
                          <input
                            type="text"
                            className="students-input"
                            value={editGoal}
                            onChange={(e) => setEditGoal(e.target.value)}
                            placeholder="مثال: إتمام جزء عمّ مع تثبيت أحكام النون الساكنة"
                          />
                        </label>
                      </div>
                      <div className="student-edit-actions">
                        <button type="submit" className="students-primary-btn">
                          <Check className="w-4 h-4" aria-hidden="true" />
                          <span>حفظ التعديلات</span>
                        </button>
                        <button
                          type="button"
                          className="students-secondary-btn"
                          onClick={() => setIsEditingHeader(false)}
                        >
                          إلغاء
                        </button>
                      </div>
                    </form>
                  )}
                </header>

                {/* Interactive Summary Strip */}
                <div className="student-summary-strip" role="region" aria-label="ملخص حالة الطالب">
                  <button
                    type="button"
                    className={`student-summary-cell is-interactive ${dossierTab === 'curriculum' ? 'is-focused' : ''}`}
                    onClick={() => setDossierTab('curriculum')}
                  >
                    <div className="student-summary-label-row">
                      <span className="student-summary-label">آخر موضع توقف</span>
                    </div>
                    <span className="student-summary-value is-compact-text">
                      {isFoundationStudent
                        ? activeEntry.profile.reading.pageNum
                          ? `ص ${toArabicDigits(activeEntry.profile.reading.pageNum)}`
                          : selectedReadingUnit.shortTitle
                        : latestStudentBookmark
                          ? `سورة ${latestStudentBookmark.surahName}`
                          : selectedTajweedTopic.title}
                    </span>
                    <span className="student-summary-hint">
                      {isFoundationStudent
                        ? activeEntry.profile.reading.itemText
                          ? `«${activeEntry.profile.reading.itemText}»`
                          : selectedReadingUnit.shortTitle
                        : latestStudentBookmark
                          ? `ص ${toArabicDigits(latestStudentBookmark.pageNum)}${latestStudentBookmark.ayahNum ? ` · آية ${toArabicDigits(latestStudentBookmark.ayahNum)}` : ''}`
                          : 'لم تُسجَّل علامة مصحف بعد'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`student-summary-cell is-interactive ${dossierTab === 'review' ? 'is-focused' : ''}`}
                    onClick={() => setDossierTab('review')}
                  >
                    <div className="student-summary-label-row">
                      <span className="student-summary-label">نقاط للمراجعة</span>
                    </div>
                    <span
                      className={`student-summary-value ${
                        studentMistakes.openCount > 0 ? 'is-rose' : 'is-emerald'
                      }`}
                    >
                      {toArabicDigits(studentMistakes.openCount)}
                    </span>
                    <span className="student-summary-hint">
                      {studentMistakes.openCount > 0
                        ? `${toArabicDigits(openReadingPreview.length)} قراءة · ${toArabicDigits(openMushafPreview.length)} مصحف`
                        : 'لا توجد ملاحظات مفتوحة'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`student-summary-cell is-interactive ${dossierTab === 'curriculum' ? 'is-focused' : ''}`}
                    onClick={() => setDossierTab('curriculum')}
                  >
                    <div className="student-summary-label-row">
                      <span className="student-summary-label">
                        {isFoundationStudent ? 'إنجاز القراءة' : 'إنجاز التجويد'}
                      </span>
                      <span className="student-summary-pct">
                        {toArabicDigits(isFoundationStudent ? readingPct : tajweedPct)}%
                      </span>
                    </div>
                    <span className="student-summary-value">
                      {isFoundationStudent
                        ? `${toArabicDigits(readingCompletedCount)} / ${toArabicDigits(READING_UNITS.length)}`
                        : `${toArabicDigits(tajweedCompletedCount)} / ${toArabicDigits(TAJWEED_TOPICS.length)}`}
                    </span>
                    <span className="student-summary-progress" aria-hidden="true">
                      <span
                        className={`student-summary-progress-fill ${
                          isFoundationStudent ? 'is-emerald' : 'is-blue'
                        }`}
                        style={{ width: `${isFoundationStudent ? readingPct : tajweedPct}%` }}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`student-summary-cell is-interactive ${dossierTab === 'reports' ? 'is-focused' : ''}`}
                    onClick={() => setDossierTab('reports')}
                  >
                    <div className="student-summary-label-row">
                      <span className="student-summary-label">تقارير الحصص</span>
                    </div>
                    <span className="student-summary-value">
                      {toArabicDigits(activeEntry.reports.length)}
                    </span>
                    <span className="student-summary-hint">
                      {latestStudentReport
                        ? `آخر تقرير: ${formatIsoReportDate(latestStudentReport.sessionDate)}`
                        : 'ابدأ أول تقرير للطالب'}
                    </span>
                  </button>
                </div>

                {/* Dossier Workspace Section Tabs */}
                <div className="student-dossier-tabs-row">
                  <nav className="student-dossier-tabs" role="tablist" aria-label="أقسام ملف الطالب">
                    {(
                      [
                        ['overview', 'نظرة عامة'],
                        [
                          'review',
                          studentMistakes.openCount > 0
                            ? `المراجعة والواجبات (${toArabicDigits(studentMistakes.openCount)})`
                            : 'المراجعة والواجبات',
                        ],
                        ['curriculum', 'المنهج والتقدم'],
                        [
                          'reports',
                          activeEntry.reports.length > 0
                            ? `التقارير (${toArabicDigits(activeEntry.reports.length)})`
                            : 'التقارير',
                        ],
                      ] as const
                    ).map(([tabId, label]) => (
                      <button
                        key={tabId}
                        type="button"
                        role="tab"
                        aria-selected={dossierTab === tabId}
                        className={`student-dossier-tab ${dossierTab === tabId ? 'is-active' : ''}`}
                        onClick={() => setDossierTab(tabId)}
                      >
                        {label}
                      </button>
                    ))}
                  </nav>

                  {dossierTab === 'curriculum' && (
                    <button
                      type="button"
                      className={`students-secondary-btn student-track-toggle-btn ${
                        showAllTrackSections ? 'is-active-filter' : ''
                      }`}
                      onClick={() => setShowAllTrackSections((v) => !v)}
                    >
                      {showAllTrackSections
                        ? 'إخفاء باقي الأقسام'
                        : isFoundationStudent
                          ? 'إظهار المصحف والتجويد'
                          : 'إظهار التدريب القرائي'}
                    </button>
                  )}
                </div>

                {/* Overview Tab: Compact Unified Control Center */}
                {dossierTab === 'overview' && (
                  <div className="student-overview-grid">
                    {/* Right Column Top: Current Study Position & Quick Launch */}
                    <section className="student-section-card is-compact-card" aria-labelledby="sec-overview-pos-title">
                      <div className="student-section-head">
                        <div className="student-section-heading-group">
                          <span
                            className={`student-section-icon-wrap ${
                              isFoundationStudent ? 'is-emerald' : 'is-gold'
                            }`}
                            aria-hidden="true"
                          >
                            {isFoundationStudent ? (
                              <Layers className="w-4 h-4" />
                            ) : (
                              <BookOpen className="w-4 h-4" />
                            )}
                          </span>
                          <div>
                            <h3 id="sec-overview-pos-title" className="student-section-title">
                              الموضع الحالي والمتابعة
                            </h3>
                            <p className="student-section-sub">
                              تحكّم سريع بمكان توقف الطالب وفتح البرنامج مباشرةً
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="students-link-btn"
                          onClick={() => setDossierTab('curriculum')}
                        >
                          تفاصيل المنهج
                        </button>
                      </div>

                      {!isFoundationStudent ? (
                        <div className="student-overview-stack">
                          <div className="student-overview-highlight-box">
                            <div className="student-overview-highlight-info">
                              <span className="student-field-label">آخر علامة في المصحف الشريف</span>
                              <strong className="student-overview-highlight-title">
                                {latestStudentBookmark
                                  ? `سورة ${latestStudentBookmark.surahName} · ص ${toArabicDigits(latestStudentBookmark.pageNum)}${latestStudentBookmark.ayahNum ? ` · آية ${toArabicDigits(latestStudentBookmark.ayahNum)}` : ''}`
                                  : 'لم تُسجَّل علامة توقف بعد'}
                              </strong>
                            </div>
                            <button
                              type="button"
                              className="students-jump-btn"
                              onClick={() =>
                                latestStudentBookmark
                                  ? handleOpenBookmarkInMushaf(latestStudentBookmark)
                                  : onNavigateProgram({ view: 'mushaf' })
                              }
                            >
                              <span>{latestStudentBookmark ? 'فتح الموضع' : 'فتح المصحف'}</span>
                              <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="student-curriculum-controls">
                            <label className="student-field">
                              <span className="student-field-label">باب التجويد الحالي</span>
                              <select
                                className="students-select"
                                value={selectedTajweedTopic.id}
                                onChange={(e) =>
                                  upsertStudentProfileByName(activeEntry.name, (cur) => {
                                    const nextTopicId = e.target.value;
                                    const nextTabId =
                                      nextTopicId === 'noon_sakinah' && cur.tajweed.tabId === 'audio'
                                        ? 'words'
                                        : cur.tajweed.tabId;
                                    return {
                                      tajweed: {
                                        ...cur.tajweed,
                                        topicId: nextTopicId,
                                        tabId: nextTabId,
                                        updatedAt: Date.now(),
                                      },
                                    };
                                  })
                                }
                              >
                                {TAJWEED_TOPICS.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.lessonNum}: {t.title}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="student-field">
                              <span className="student-field-label">المرحلة</span>
                              <select
                                className="students-select"
                                value={
                                  activeEntry.profile.tajweed.topicId === 'noon_sakinah' &&
                                  activeEntry.profile.tajweed.tabId === 'audio'
                                    ? 'words'
                                    : activeEntry.profile.tajweed.tabId
                                }
                                onChange={(e) =>
                                  upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                    tajweed: {
                                      ...cur.tajweed,
                                      tabId: e.target.value as TajweedTabId,
                                      updatedAt: Date.now(),
                                    },
                                  }))
                                }
                              >
                                {getTajweedTabsForTopic(activeEntry.profile.tajweed.topicId).map(
                                  (tab) => (
                                    <option key={tab.id} value={tab.id}>
                                      {tab.num}. {tab.title}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                          </div>

                          <div className="student-card-launch-row">
                            <button
                              type="button"
                              className="students-jump-btn"
                              onClick={() =>
                                onNavigateProgram({
                                  view: 'tajweed',
                                  tajweedTopic: selectedTajweedTopic.id,
                                  tajweedTab: activeEntry.profile.tajweed.tabId,
                                })
                              }
                            >
                              <span>متابعة في برنامج التجويد</span>
                              <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="student-overview-stack">
                          <div className="student-curriculum-controls">
                            <label className="student-field">
                              <span className="student-field-label">الوحدة الحالية</span>
                              <select
                                className="students-select"
                                value={selectedReadingUnit.id}
                                onChange={(e) => {
                                  const nextUnit =
                                    READING_UNITS.find((u) => u.id === e.target.value) ??
                                    defaultLettersUnit;
                                  const unitPages = READING_UNIT_PAGES[nextUnit.id] ?? [];
                                  const matchedPage =
                                    unitPages.find((p) => p.subTab === nextUnit.defaultSubTab) ??
                                    unitPages[0];
                                  upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                    reading: {
                                      ...cur.reading,
                                      unitId: nextUnit.id,
                                      subTab: nextUnit.defaultSubTab,
                                      bookCat: matchedPage?.bookCat,
                                      pageNum: matchedPage?.pageNum,
                                      pageLabel: matchedPage?.label,
                                      itemText: undefined,
                                      itemIndex: undefined,
                                      isSentence: undefined,
                                      updatedAt: Date.now(),
                                    },
                                  }));
                                }}
                              >
                                {READING_UNITS.map((unit) => (
                                  <option key={unit.id} value={unit.id}>
                                    {unit.unitOrder}: {unit.title}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="student-field">
                              <span className="student-field-label">صفحة الكتاب</span>
                              <select
                                className="students-select"
                                disabled={selectedReadingPages.length === 0}
                                value={
                                  selectedReadingPages.length === 0
                                    ? ''
                                    : (activeEntry.profile.reading.pageNum ?? '')
                                }
                                onChange={(e) => {
                                  const rawVal = Number.parseInt(e.target.value, 10);
                                  const pageOpt = Number.isFinite(rawVal)
                                    ? getReadingBookPageOption(selectedReadingUnit.id, rawVal)
                                    : undefined;
                                  upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                    reading: {
                                      ...cur.reading,
                                      subTab: pageOpt?.subTab ?? cur.reading.subTab,
                                      bookCat: pageOpt?.bookCat,
                                      pageNum: pageOpt?.pageNum,
                                      pageLabel: pageOpt?.label,
                                      itemText: undefined,
                                      itemIndex: undefined,
                                      isSentence: undefined,
                                      updatedAt: Date.now(),
                                    },
                                  }));
                                }}
                              >
                                <option value="">
                                  {selectedReadingPages.length === 0
                                    ? 'مسار تدريبات تفاعلي'
                                    : 'حسب القسم المختار'}
                                </option>
                                {selectedReadingPages.map((pg) => (
                                  <option key={`${pg.bookCat}:${pg.pageNum}`} value={pg.pageNum}>
                                    {pg.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>

                          <div className="student-card-launch-row">
                            <button
                              type="button"
                              className="students-jump-btn"
                              onClick={() => {
                                const cp = activeEntry.profile.reading;
                                onNavigateProgram({
                                  view: 'reading',
                                  readingTarget: {
                                    mainCat: selectedReadingUnit.id,
                                    subTab: cp.subTab,
                                    bookCat: cp.bookCat,
                                    pageNum: cp.pageNum,
                                    itemText: cp.itemText,
                                    itemIndex: cp.itemIndex,
                                    isSentence: cp.isSentence,
                                    studentKey: activeEntry.key,
                                  },
                                });
                              }}
                            >
                              <span>
                                {activeEntry.profile.reading.pageNum
                                  ? `متابعة عند ص ${toArabicDigits(activeEntry.profile.reading.pageNum)}`
                                  : 'متابعة في التدريب القرائي'}
                              </span>
                              <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )}
                    </section>

                    {/* Left Column Top: Homework & Notes */}
                    {renderHomeworkSection(true)}

                    {/* Right Column Bottom: Open Review Preview */}
                    <section className="student-section-card is-compact-card" aria-labelledby="sec-overview-review-title">
                      <div className="student-section-head">
                        <div className="student-section-heading-group">
                          <span className="student-section-icon-wrap is-rose" aria-hidden="true">
                            <Flag className="w-4 h-4" />
                          </span>
                          <div>
                            <h3 id="sec-overview-review-title" className="student-section-title">
                              أبرز نقاط المراجعة ({toArabicDigits(studentMistakes.openCount)})
                            </h3>
                            <p className="student-section-sub">
                              علّمها كمتقنة فور تجاوز الطالب لها في الحصة
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="students-link-btn"
                          onClick={() => setDossierTab('review')}
                        >
                          إدارة الكل
                        </button>
                      </div>

                      {studentMistakes.openCount > 0 ? (
                        <div className="student-overview-compact-list">
                          {openReadingPreview.slice(0, 3).map((item) => (
                            <div key={item.id} className="student-overview-row">
                              <div className="student-overview-row-main">
                                <span className="student-overview-glyph">{item.text}</span>
                                <div className="student-overview-row-text">
                                  <strong className="student-overview-row-title">قراءة · {item.pageLabel || (item.pageNum ? `ص ${toArabicDigits(item.pageNum)}` : 'تأسيس')}</strong>
                                  {item.note && (
                                    <span className="student-checkpoint-meta">{item.note}</span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="student-master-btn"
                                onClick={() => toggleStudentReadingWeaknessStatus(item.id)}
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>إتقان</span>
                              </button>
                            </div>
                          ))}
                          {openMushafPreview
                            .slice(0, Math.max(0, 4 - Math.min(3, openReadingPreview.length)))
                            .map((m) => (
                              <div key={m.id} className="student-overview-row">
                                <div className="student-overview-row-main">
                                  <div className="student-overview-row-text">
                                    <strong className="student-overview-row-title">
                                      سورة {m.surahName} · آية {toArabicDigits(m.ayahNum)}
                                    </strong>
                                    <span className="student-checkpoint-meta">
                                      {MISTAKE_CATEGORY_LABELS[m.category]}
                                      {m.note ? ` · ${m.note}` : ''}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="student-master-btn"
                                  onClick={() => toggleStudentMushafMistakeStatus(m.id)}
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>إتقان</span>
                                </button>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <p className="student-empty-inline">
                          لا توجد نقاط مراجعة مفتوحة حالياً لهذا الطالب.
                        </p>
                      )}
                    </section>

                    {/* Left Column Bottom: Recent Reports Preview */}
                    <section className="student-section-card is-compact-card" aria-labelledby="sec-overview-reports-title">
                      <div className="student-section-head">
                        <div className="student-section-heading-group">
                          <span className="student-section-icon-wrap is-teal" aria-hidden="true">
                            <ClipboardCheck className="w-4 h-4" />
                          </span>
                          <div>
                            <h3 id="sec-overview-reports-title" className="student-section-title">
                              آخر تقارير الحصص
                            </h3>
                            <p className="student-section-sub">
                              أحدث متابعات الطالب مع إمكانية الفتح الفوري
                            </p>
                          </div>
                        </div>
                        {activeEntry.reports.length > 0 && (
                          <button
                            type="button"
                            className="students-link-btn"
                            onClick={() => setDossierTab('reports')}
                          >
                            عرض السجل ({toArabicDigits(activeEntry.reports.length)})
                          </button>
                        )}
                      </div>

                      {activeEntry.reports.length > 0 ? (
                        <div className="student-overview-compact-list">
                          {activeEntry.reports.slice(0, 3).map((rep) => {
                            const isCurrentDraft = rep.id === activeReportDraft.id;
                            return (
                              <div key={rep.id} className="student-overview-row">
                                <div className="student-overview-row-text">
                                  <div className="student-report-title-row">
                                    <strong className="student-overview-row-title">
                                      {rep.surahSummary.trim() || 'حصة مراجعة وتلاوة'}
                                    </strong>
                                    {isCurrentDraft && (
                                      <span className="student-draft-mark">المسودة المفتوحة</span>
                                    )}
                                  </div>
                                  <span className="student-checkpoint-meta">
                                    {formatIsoReportDate(rep.sessionDate)} · {RATING_LABELS[rep.overallRating]}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="students-jump-btn"
                                  onClick={() => {
                                    if (!isCurrentDraft) {
                                      loadReportFromHistory(rep.id);
                                    }
                                    onNavigateProgram({ view: 'reports' });
                                  }}
                                >
                                  <span>فتح</span>
                                  <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="student-empty-inline-wrap">
                          <p className="student-empty-inline">
                            لا توجد تقارير حصص محفوظة لهذا الطالب بعد.
                          </p>
                          <button
                            type="button"
                            className="students-secondary-btn"
                            onClick={handleStartReportForStudent}
                          >
                            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>إصدار أول تقرير</span>
                          </button>
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {/* Unified Review Points: Mushaf Mistakes + Reading Weaknesses + Homework */}
                {dossierTab === 'review' && (
                <section className="student-section-card" aria-labelledby="sec-review-title">
                  <div className="student-section-head">
                    <div className="student-section-heading-group">
                      <span className="student-section-icon-wrap is-rose" aria-hidden="true">
                        <Flag className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 id="sec-review-title" className="student-section-title">
                          نقاط تحتاج مراجعة ({toArabicDigits(studentMistakes.openCount)})
                        </h3>
                        <p className="student-section-sub">
                          أخطاء المصحف المحفوظة من التقارير، والحروف والكلمات غير المتقنة من القراءة أو الحصة التجريبية
                        </p>
                      </div>
                    </div>

                    <div className="student-review-toolbar">
                      <div className="student-filter-tabs" role="tablist" aria-label="تصفية نقاط المراجعة">
                        {(
                          [
                            ['all', 'الكل'],
                            ['mushaf', `المصحف (${toArabicDigits(visibleMushafMistakes.length)})`],
                            ['reading', `القراءة (${toArabicDigits(visibleReadingWeaknesses.length)})`],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={reviewFilter === id}
                            className={`student-filter-tab ${reviewFilter === id ? 'is-active' : ''}`}
                            onClick={() => setReviewFilter(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {masteredCount > 0 && (
                        <button
                          type="button"
                          className={`students-secondary-btn ${showMasteredReview ? 'is-active-filter' : ''}`}
                          onClick={() => setShowMasteredReview((v) => !v)}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {showMasteredReview
                              ? `إخفاء المتقنة (${toArabicDigits(masteredCount)})`
                              : `عرض المتقنة (${toArabicDigits(masteredCount)})`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {(reviewFilter === 'all' || reviewFilter === 'reading') && (
                    <div className="student-review-block">
                      <div className="student-review-block-head">
                        <span className="student-field-label">
                          حروف وكلمات غير متقنة (القراءة / التجريبي)
                        </span>
                        {unqueuedOpenReading.length > 0 && (
                          <button
                            type="button"
                            className="student-hw-bulk-btn"
                            onClick={handleAddAllReadingToHomework}
                          >
                            <NotebookPen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              إضافة الكل للواجب ({toArabicDigits(unqueuedOpenReading.length)})
                            </span>
                          </button>
                        )}
                      </div>

                      <form className="student-weak-add-form" onSubmit={handleAddManualWeakness}>
                        <input
                          type="text"
                          className="students-input student-weak-text-input"
                          value={newWeakText}
                          onChange={(e) => setNewWeakText(e.target.value)}
                          placeholder="أضف حرفاً أو كلمة (مثل: صَ أو قَ)..."
                          aria-label="إضافة حرف أو كلمة غير متقنة"
                        />
                        <input
                          type="text"
                          className="students-input student-weak-note-input"
                          value={newWeakNote}
                          onChange={(e) => setNewWeakNote(e.target.value)}
                          placeholder="ملاحظة اختيارية (مثل: يخلط بين ص وس)"
                          aria-label="ملاحظة على الحرف أو الكلمة"
                        />
                        <button type="submit" className="students-primary-btn">
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>إضافة</span>
                        </button>
                      </form>

                      {visibleReadingWeaknesses.length > 0 ? (
                        <div className="student-checkpoints-list">
                          {visibleReadingWeaknesses.map((item) => {
                            const isMastered = item.status === 'mastered';
                            const metaParts = [
                              item.pageLabel ||
                                (item.pageNum ? `ص ${toArabicDigits(item.pageNum)}` : ''),
                              item.repeatCount > 1
                                ? `تكرر ${toArabicDigits(item.repeatCount)} مرات`
                                : '',
                              isMastered ? 'تم الإتقان' : '',
                            ].filter(Boolean);
                            return (
                              <div
                                key={item.id}
                                className={`student-review-row ${isMastered ? 'is-mastered' : ''}`}
                              >
                                <div className="student-weak-glyph" dir="rtl">
                                  {item.text}
                                </div>

                                <div className="student-review-main">
                                  {metaParts.length > 0 && (
                                    <span className="student-checkpoint-meta">
                                      {metaParts.join(' · ')}
                                    </span>
                                  )}
                                  <input
                                    type="text"
                                    className="student-review-note-input"
                                    value={item.note}
                                    onChange={(e) =>
                                      updateStudentReadingWeaknessNote(item.id, e.target.value)
                                    }
                                    placeholder="أضف ملاحظة (مثل: ينطقها مفخمة/مرققة)..."
                                    aria-label={`ملاحظة لـ ${item.text}`}
                                  />
                                </div>

                                <div className="student-review-actions">
                                  {!isMastered && (
                                    <button
                                      type="button"
                                      className={`student-hw-btn ${item.inHomework ? 'is-queued' : ''}`}
                                      onClick={() => handleToggleWeaknessHomework(item)}
                                      title={
                                        item.inHomework
                                          ? 'مضاف لـ «الواجب والمطلوب للحصة القادمة» — اضغط لإلغاء العلامة'
                                          : 'إضافة هذا الحرف إلى واجب الحصة القادمة'
                                      }
                                    >
                                      <NotebookPen className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{item.inHomework ? 'في الواجب ✓' : 'واجب'}</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    className={`student-master-btn ${isMastered ? 'is-mastered' : ''}`}
                                    onClick={() => toggleStudentReadingWeaknessStatus(item.id)}
                                    title={isMastered ? 'إعادة لقائمة المراجعة' : 'تحديد كمتقن'}
                                  >
                                    {isMastered ? (
                                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    <span>{isMastered ? 'إعادة' : 'تم الإتقان'}</span>
                                  </button>

                                  {item.unitId && (
                                    <button
                                      type="button"
                                      className="students-jump-btn"
                                      onClick={() => handleOpenWeaknessInReading(item)}
                                      title="فتح الدرس في برنامج القراءة"
                                    >
                                      <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    className="students-icon-btn"
                                    onClick={() => removeStudentReadingWeakness(item.id)}
                                    aria-label={`حذف ${item.text}`}
                                    title="حذف"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="student-empty-inline">
                          لا توجد حروف أو كلمات مسجّلة حالياً — أضفها هنا أو اضغط أيقونة العلم على أي بطاقة داخل برنامج القراءة.
                        </p>
                      )}
                    </div>
                  )}

                  {(reviewFilter === 'all' || reviewFilter === 'mushaf') && (
                    <div className="student-review-block">
                      <span className="student-field-label">
                        أخطاء المصحف المحفوظة من التقارير
                      </span>

                      {visibleMushafMistakes.length > 0 ? (
                        <div className="student-checkpoints-list">
                          {visibleMushafMistakes.map((m) => {
                            const isMastered = m.status === 'mastered';
                            const metaLine = [
                              MISTAKE_CATEGORY_LABELS[m.category],
                              `ص ${toArabicDigits(m.pageNum)}`,
                              m.repeatCount > 1
                                ? `تكرر ${toArabicDigits(m.repeatCount)} مرات`
                                : '',
                              isMastered ? 'تم الإتقان' : '',
                            ]
                              .filter(Boolean)
                              .join(' · ');

                            return (
                              <div
                                key={m.id}
                                className={`student-review-row is-mushaf-row ${isMastered ? 'is-mastered' : ''}`}
                              >
                                <div className="student-review-main">
                                  <div className="student-checkpoint-top">
                                    <strong className="student-checkpoint-label">
                                      سورة {m.surahName} · آية {toArabicDigits(m.ayahNum)}
                                    </strong>
                                    <span className="student-checkpoint-meta">{metaLine}</span>
                                  </div>
                                  {m.imageDataUrl && (
                                    <div className="student-mistake-thumb-wrap">
                                      <img
                                        src={m.imageDataUrl}
                                        alt={`سورة ${m.surahName} آية ${m.ayahNum}`}
                                        className="student-mistake-thumb"
                                      />
                                    </div>
                                  )}
                                  <input
                                    type="text"
                                    className="student-review-note-input"
                                    value={m.note}
                                    onChange={(e) =>
                                      updateStudentMushafMistakeNote(m.id, e.target.value)
                                    }
                                    placeholder="ملاحظة على الموضع..."
                                    aria-label={`ملاحظة لسورة ${m.surahName} آية ${m.ayahNum}`}
                                  />
                                </div>

                                <div className="student-review-actions">
                                  <button
                                    type="button"
                                    className={`student-master-btn ${isMastered ? 'is-mastered' : ''}`}
                                    onClick={() => toggleStudentMushafMistakeStatus(m.id)}
                                  >
                                    {isMastered ? (
                                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    <span>{isMastered ? 'إعادة' : 'تم الإتقان'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    className="students-jump-btn"
                                    onClick={() => handleOpenSavedMistakeInMushaf(m)}
                                  >
                                    <span>المصحف</span>
                                    <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>

                                  <button
                                    type="button"
                                    className="students-icon-btn"
                                    onClick={() => removeStudentMushafMistake(m.id)}
                                    aria-label="حذف الخطأ"
                                    title="حذف"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="student-empty-inline">
                          لا توجد أخطاء محفوظة من المصحف لهذا الطالب بعد — أي خطأ ترسله للتقرير باسم الطالب سيُحفظ هنا تلقائياً.
                        </p>
                      )}
                    </div>
                  )}
                </section>
                )}

                {dossierTab === 'review' && renderHomeworkSection(false)}

                {/* Section 1: Mushaf Checkpoints */}
                {dossierTab === 'curriculum' && (
                <>
                {showMushafSections && (
                <section className="student-section-card" aria-labelledby="sec-mushaf-title">
                  <div className="student-section-head">
                    <div className="student-section-heading-group">
                      <span className="student-section-icon-wrap is-gold" aria-hidden="true">
                        <BookOpen className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 id="sec-mushaf-title" className="student-section-title">
                          علامات التوقف في المصحف الشريف
                        </h3>
                        <p className="student-section-sub">
                          مرتبطة مباشرة بعلامات المصحف؛ يمكنك تسجيل موضع جديد أو العودة للموضع فوراً
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="students-secondary-btn"
                      onClick={() => setIsAddBookmarkOpen((v) => !v)}
                    >
                      {isAddBookmarkOpen ? (
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isAddBookmarkOpen ? 'إلغاء' : 'تسجيل موضع توقف'}</span>
                    </button>
                  </div>

                  {isAddBookmarkOpen && (
                    <form className="student-bm-add-form" onSubmit={handleSaveStudentBookmark}>
                      <div className="student-bm-form-grid">
                        <label className="student-field">
                          <span className="student-field-label">السورة</span>
                          <select
                            className="students-select"
                            value={bmSurahId}
                            onChange={(e) => handleSurahSelectChange(Number(e.target.value))}
                          >
                            {INITIAL_MUSHAF_SURAHS.map((s) => (
                              <option key={s.id} value={s.id}>
                                {toArabicDigits(s.id)}. {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="student-field">
                          <span className="student-field-label">رقم الصفحة</span>
                          <input
                            type="number"
                            min={1}
                            max={604}
                            className="students-input"
                            value={bmPageNum}
                            onChange={(e) => setBmPageNum(Number(e.target.value))}
                          />
                        </label>
                        <label className="student-field">
                          <span className="student-field-label">رقم الآية (اختياري)</span>
                          <input
                            type="number"
                            min={1}
                            className="students-input"
                            value={bmAyahNum}
                            onChange={(e) => setBmAyahNum(e.target.value)}
                            placeholder="مثلاً: ١٥"
                          />
                        </label>
                        <label className="student-field">
                          <span className="student-field-label">النوع</span>
                          <select
                            className="students-select"
                            value={bmKind}
                            onChange={(e) => setBmKind(e.target.value as MushafBookmarkKind)}
                          >
                            {BOOKMARK_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {BOOKMARK_KIND_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="student-bm-form-footer">
                        <input
                          type="text"
                          className="students-input"
                          value={bmNote}
                          onChange={(e) => setBmNote(e.target.value)}
                          placeholder="ملاحظة (اختياري، مثل: تثبيت من أول الوجه)"
                        />
                        <button type="submit" className="students-primary-btn shrink-0">
                          <BookMarked className="w-4 h-4" aria-hidden="true" />
                          <span>حفظ الموضع</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {activeEntry.bookmarks.length > 0 && (
                    <div className="student-filter-tabs" role="group" aria-label="تصفية علامات التوقف">
                      <button
                        type="button"
                        className={`student-filter-tab ${bookmarkFilter === 'all' ? 'is-active' : ''}`}
                        onClick={() => setBookmarkFilter('all')}
                      >
                        الكل ({toArabicDigits(activeEntry.bookmarks.length)})
                      </button>
                      {BOOKMARK_KINDS.map((kind) => {
                        const count = activeEntry.bookmarks.filter(
                          (b) => (b.kind ?? 'stop') === kind
                        ).length;
                        return (
                          <button
                            key={kind}
                            type="button"
                            className={`student-filter-tab ${bookmarkFilter === kind ? 'is-active' : ''}`}
                            onClick={() => setBookmarkFilter(kind)}
                          >
                            {BOOKMARK_KIND_LABELS[kind]} ({toArabicDigits(count)})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {filteredBookmarks.length > 0 ? (
                    <div className="student-checkpoints-list">
                      {filteredBookmarks.map((bm) => {
                        const kind = bm.kind ?? 'stop';
                        const metaLine = [
                          `سورة ${bm.surahName}`,
                          `ص ${toArabicDigits(bm.pageNum)}`,
                          bm.ayahNum ? `الآية ${toArabicDigits(bm.ayahNum)}` : null,
                          formatArabicDateShort(bm.createdAt),
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <div key={bm.id} className="student-checkpoint-row">
                            <div className="student-checkpoint-main">
                              <div className="student-checkpoint-top">
                                <span className={`student-kind-text is-kind-${kind}`}>
                                  {BOOKMARK_KIND_LABELS[kind]}
                                </span>
                                <span className="student-checkpoint-meta">{metaLine}</span>
                              </div>
                              <p className="student-checkpoint-label">{bm.label}</p>
                            </div>

                            <div className="student-checkpoint-actions">
                              <button
                                type="button"
                                className="students-jump-btn"
                                onClick={() => handleOpenBookmarkInMushaf(bm)}
                              >
                                <span>فتح في المصحف</span>
                                <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="students-icon-btn"
                                onClick={() => removeMushafBookmark(bm.id)}
                                aria-label={`حذف علامة ${bm.label}`}
                                title="حذف العلامة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="student-empty-inline">
                      {activeEntry.bookmarks.length > 0
                        ? 'لا توجد علامات توقف من هذا النوع حالياً.'
                        : 'لم تُسجَّل علامات توقف في المصحف لهذا الطالب بعد.'}
                    </p>
                  )}
                </section>
                )}

                {/* Section 2: Tajweed + Reading Checkpoints */}
                <div
                  className={`student-programs-grid ${
                    showMushafSections && showReadingSection ? '' : 'is-single'
                  }`}
                >
                  {/* Tajweed Program Progress */}
                  {showMushafSections && (
                  <section className="student-section-card" aria-labelledby="sec-tajweed-title">
                    <div className="student-section-head">
                      <div className="student-section-heading-group">
                        <span className="student-section-icon-wrap is-blue" aria-hidden="true">
                          <GraduationCap className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 id="sec-tajweed-title" className="student-section-title">
                            التقدّم في برنامج التجويد
                          </h3>
                          <p className="student-section-sub">
                            الدرس الحالي ومرحلة التطبيق، مع متابعة الأبواب المنجزة
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="student-curriculum-controls">
                      <label className="student-field">
                        <span className="student-field-label">الباب الحالي</span>
                        <select
                          className="students-select"
                          value={selectedTajweedTopic.id}
                          onChange={(e) =>
                            upsertStudentProfileByName(activeEntry.name, (cur) => {
                              const nextTopicId = e.target.value;
                              const nextTabId =
                                nextTopicId === 'noon_sakinah' && cur.tajweed.tabId === 'audio'
                                  ? 'words'
                                  : cur.tajweed.tabId;
                              return {
                                tajweed: {
                                  ...cur.tajweed,
                                  topicId: nextTopicId,
                                  tabId: nextTabId,
                                  updatedAt: Date.now(),
                                },
                              };
                            })
                          }
                        >
                          {TAJWEED_TOPICS.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.lessonNum}: {t.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="student-field">
                        <span className="student-field-label">المرحلة</span>
                        <select
                          className="students-select"
                          value={
                            activeEntry.profile.tajweed.topicId === 'noon_sakinah' &&
                            activeEntry.profile.tajweed.tabId === 'audio'
                              ? 'words'
                              : activeEntry.profile.tajweed.tabId
                          }
                          onChange={(e) =>
                            upsertStudentProfileByName(activeEntry.name, (cur) => ({
                              tajweed: {
                                ...cur.tajweed,
                                tabId: e.target.value as TajweedTabId,
                                updatedAt: Date.now(),
                              },
                            }))
                          }
                        >
                          {getTajweedTabsForTopic(activeEntry.profile.tajweed.topicId).map((tab) => (
                            <option key={tab.id} value={tab.id}>
                              {tab.num}. {tab.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <details className="student-checklist-details">
                      <summary className="student-checklist-summary">
                        <span>الأبواب المُتقنة</span>
                        <span className="student-checklist-count">
                          {toArabicDigits(activeEntry.profile.tajweed.completedTopicIds.length)} /{' '}
                          {toArabicDigits(TAJWEED_TOPICS.length)}
                        </span>
                      </summary>
                      <div className="student-checklist-grid">
                        {TAJWEED_TOPICS.map((topic) => {
                          const done = activeEntry.profile.tajweed.completedTopicIds.includes(
                            topic.id
                          );
                          return (
                            <button
                              key={topic.id}
                              type="button"
                              aria-pressed={done}
                              className={`student-check-row ${done ? 'is-done' : ''}`}
                              onClick={() => handleToggleTajweedCompleted(topic.id)}
                            >
                              <span className="student-check-box" aria-hidden="true">
                                {done && <Check className="w-3 h-3" strokeWidth={3} />}
                              </span>
                              <span className="student-check-text">{topic.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </details>

                    <div className="student-card-launch-row">
                      <button
                        type="button"
                        className="students-jump-btn"
                        onClick={() =>
                          onNavigateProgram({
                            view: 'tajweed',
                            tajweedTopic: selectedTajweedTopic.id,
                            tajweedTab: activeEntry.profile.tajweed.tabId,
                          })
                        }
                      >
                        <span>متابعة في برنامج التجويد</span>
                        <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </section>
                  )}

                  {/* Reading Program Progress */}
                  {showReadingSection && (
                  <section className="student-section-card" aria-labelledby="sec-reading-title">
                    <div className="student-section-head">
                      <div className="student-section-heading-group">
                        <span className="student-section-icon-wrap is-emerald" aria-hidden="true">
                          <Layers className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 id="sec-reading-title" className="student-section-title">
                            التقدّم في التدريب القرائي
                          </h3>
                          <p className="student-section-sub">
                            تحديد الوحدة والصفحة والكلمة أو الجملة التي توقف عندها الطالب
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="student-curriculum-controls">
                      <label className="student-field">
                        <span className="student-field-label">الوحدة الحالية</span>
                        <select
                          className="students-select"
                          value={selectedReadingUnit.id}
                          onChange={(e) => {
                            const nextUnit =
                              READING_UNITS.find((u) => u.id === e.target.value) ??
                              defaultLettersUnit;
                            const unitPages = READING_UNIT_PAGES[nextUnit.id] ?? [];
                            const matchedPage =
                              unitPages.find((p) => p.subTab === nextUnit.defaultSubTab) ??
                              unitPages[0];
                            upsertStudentProfileByName(activeEntry.name, (cur) => ({
                              reading: {
                                ...cur.reading,
                                unitId: nextUnit.id,
                                subTab: nextUnit.defaultSubTab,
                                bookCat: matchedPage?.bookCat,
                                pageNum: matchedPage?.pageNum,
                                pageLabel: matchedPage?.label,
                                itemText: undefined,
                                itemIndex: undefined,
                                isSentence: undefined,
                                updatedAt: Date.now(),
                              },
                            }));
                          }}
                        >
                          {READING_UNITS.map((unit) => (
                            <option key={unit.id} value={unit.id}>
                              {unit.unitOrder}: {unit.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="student-field">
                        <span className="student-field-label">القسم داخل الوحدة</span>
                        <select
                          className="students-select"
                          value={activeEntry.profile.reading.subTab}
                          onChange={(e) => {
                            const nextSubTab = e.target.value;
                            const matchingPage = selectedReadingPages.find(
                              (p) => p.subTab === nextSubTab
                            );
                            upsertStudentProfileByName(activeEntry.name, (cur) => ({
                              reading: {
                                ...cur.reading,
                                subTab: nextSubTab,
                                bookCat: matchingPage?.bookCat,
                                pageNum: matchingPage?.pageNum,
                                pageLabel: matchingPage?.label,
                                itemText: undefined,
                                itemIndex: undefined,
                                isSentence: undefined,
                                updatedAt: Date.now(),
                              },
                            }));
                          }}
                        >
                          {selectedReadingUnit.tabs.map((t) => (
                            <option key={t.subTab} value={t.subTab}>
                              {t.num}. {t.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="student-curriculum-controls">
                      <label className="student-field">
                        <span className="student-field-label">صفحة الكتاب</span>
                        <select
                          className="students-select"
                          disabled={selectedReadingPages.length === 0}
                          value={selectedReadingPages.length === 0 ? '' : (activeEntry.profile.reading.pageNum ?? '')}
                          onChange={(e) => {
                            const rawVal = Number.parseInt(e.target.value, 10);
                            const pageOpt = Number.isFinite(rawVal)
                              ? getReadingBookPageOption(selectedReadingUnit.id, rawVal)
                              : undefined;
                            upsertStudentProfileByName(activeEntry.name, (cur) => ({
                              reading: {
                                ...cur.reading,
                                subTab: pageOpt?.subTab ?? cur.reading.subTab,
                                bookCat: pageOpt?.bookCat,
                                pageNum: pageOpt?.pageNum,
                                pageLabel: pageOpt?.label,
                                itemText: undefined,
                                itemIndex: undefined,
                                isSentence: undefined,
                                updatedAt: Date.now(),
                              },
                            }));
                          }}
                        >
                          <option value="">
                            {selectedReadingPages.length === 0 ? 'مسار تدريبات تفاعلي' : 'حسب القسم المختار'}
                          </option>
                          {selectedReadingPages.map((pg) => (
                            <option key={`${pg.bookCat}:${pg.pageNum}`} value={pg.pageNum}>
                              {pg.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="student-field">
                        <span className="student-field-label">كلمة أو جملة التوقف (اختياري)</span>
                        <div className="student-reading-item-input-wrap">
                          <input
                            type="text"
                            className="students-input"
                            value={activeEntry.profile.reading.itemText ?? ''}
                            onChange={(e) => {
                              const nextText = e.target.value;
                              upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                reading: {
                                  ...cur.reading,
                                  itemText: nextText || undefined,
                                  itemIndex: nextText ? cur.reading.itemIndex : undefined,
                                  updatedAt: Date.now(),
                                },
                              }));
                            }}
                            placeholder="تُحدَّد من برنامج القراءة أو اكتبها هنا"
                          />
                          {activeEntry.profile.reading.itemText && (
                            <button
                              type="button"
                              className="student-reading-clear-btn"
                              onClick={() =>
                                upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                  reading: {
                                    ...cur.reading,
                                    itemText: undefined,
                                    itemIndex: undefined,
                                    isSentence: undefined,
                                    updatedAt: Date.now(),
                                  },
                                }))
                              }
                              aria-label="مسح كلمة التوقف"
                              title="مسح كلمة التوقف"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <details className="student-checklist-details">
                      <summary className="student-checklist-summary">
                        <span>الوحدات المنجزة</span>
                        <span className="student-checklist-count">
                          {toArabicDigits(activeEntry.profile.reading.completedUnitIds.length)} /{' '}
                          {toArabicDigits(READING_UNITS.length)}
                        </span>
                      </summary>
                      <div className="student-units-matrix">
                        {READING_UNITS.map((unit) => {
                          const done = activeEntry.profile.reading.completedUnitIds.includes(
                            unit.id
                          );
                          return (
                            <button
                              key={unit.id}
                              type="button"
                              aria-pressed={done}
                              className={`student-unit-toggle ${done ? 'is-done' : ''}`}
                              onClick={() => handleToggleReadingUnitCompleted(unit.id)}
                            >
                              <span className="student-check-box" aria-hidden="true">
                                {done && <Check className="w-3 h-3" strokeWidth={3} />}
                              </span>
                              <span>{unit.shortTitle}</span>
                            </button>
                          );
                        })}
                      </div>
                    </details>

                    <div className="student-card-launch-row">
                      <button
                        type="button"
                        className="students-jump-btn"
                        onClick={() => {
                          const cp = activeEntry.profile.reading;
                          onNavigateProgram({
                            view: 'reading',
                            readingTarget: {
                              mainCat: selectedReadingUnit.id,
                              subTab: cp.subTab,
                              bookCat: cp.bookCat,
                              pageNum: cp.pageNum,
                              itemText: cp.itemText,
                              itemIndex: cp.itemIndex,
                              isSentence: cp.isSentence,
                              studentKey: activeEntry.key,
                            },
                          });
                        }}
                      >
                        <span>
                          {(() => {
                            const cp = activeEntry.profile.reading;
                            if (cp.pageNum && cp.itemText) {
                              return `متابعة عند ص ${toArabicDigits(cp.pageNum)} «${cp.itemText}»`;
                            }
                            if (cp.pageNum) {
                              return `متابعة عند ص ${toArabicDigits(cp.pageNum)}`;
                            }
                            return 'متابعة في التدريب القرائي';
                          })()}
                        </span>
                        <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </section>
                  )}
                </div>

                {/* Section 3: Books Library Checkpoint (hidden when no PDF books exist) */}
                {showBooksCard && (
                <div className="student-programs-grid is-single">
                  <section className="student-section-card" aria-labelledby="sec-books-title">
                    <div className="student-section-head">
                      <div className="student-section-heading-group">
                        <span className="student-section-icon-wrap is-cyan" aria-hidden="true">
                          <BookMarked className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 id="sec-books-title" className="student-section-title">
                            الكتب والمذكرات المقررة
                          </h3>
                          <p className="student-section-sub">
                            تحديد كتاب PDF المقرر للطالب وموضع التوقف لمتابعته مباشرة في الحصة
                          </p>
                        </div>
                      </div>
                    </div>

                    {pdfBooks.length > 0 ? (
                      <>
                        <label className="student-field">
                          <span className="student-field-label">الكتاب المقرر</span>
                          <select
                            className="students-select"
                            value={activeEntry.profile.book?.bookId ?? ''}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const chosen = pdfBooks.find((b) => b.id === nextId);
                              upsertStudentProfileByName(activeEntry.name, (cur) => ({
                                book: chosen
                                  ? {
                                      bookId: chosen.id,
                                      bookTitle: chosen.title,
                                      pageNum:
                                        cur.book?.bookId === chosen.id
                                          ? cur.book.pageNum
                                          : chosen.lastPage || 1,
                                      note: cur.book?.note ?? '',
                                      updatedAt: Date.now(),
                                    }
                                  : undefined,
                              }));
                            }}
                          >
                            <option value="">اختر كتاباً من المكتبة...</option>
                            {pdfBooks.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.title} ({toArabicDigits(b.pageCount)} صفحة)
                              </option>
                            ))}
                          </select>
                        </label>

                        {activeEntry.profile.book?.bookId && (
                          <>
                            <label className="student-field">
                              <span className="student-field-label">صفحة التوقف الحالية</span>
                              <input
                                type="number"
                                min={1}
                                className="students-input"
                                value={activeEntry.profile.book.pageNum}
                                onChange={(e) => {
                                  const nextPage = Math.max(
                                    1,
                                    Number.parseInt(e.target.value, 10) || 1
                                  );
                                  upsertStudentProfileByName(activeEntry.name, (cur) =>
                                    cur.book
                                      ? {
                                          book: {
                                            ...cur.book,
                                            pageNum: nextPage,
                                            updatedAt: Date.now(),
                                          },
                                        }
                                      : {}
                                  );
                                }}
                              />
                            </label>

                            <label className="student-field">
                              <span className="student-field-label">ملاحظة أو درس الكتاب</span>
                              <input
                                type="text"
                                className="students-input"
                                value={activeEntry.profile.book.note}
                                onChange={(e) => {
                                  const nextNote = e.target.value;
                                  upsertStudentProfileByName(activeEntry.name, (cur) =>
                                    cur.book
                                      ? {
                                          book: {
                                            ...cur.book,
                                            note: nextNote,
                                            updatedAt: Date.now(),
                                          },
                                        }
                                      : {}
                                  );
                                }}
                                placeholder="مثال: باب أحكام المد اللازم مع حل التمارين"
                              />
                            </label>
                          </>
                        )}

                        <div className="student-card-launch-row">
                          <button
                            type="button"
                            className="students-jump-btn"
                            onClick={() => {
                              const bk = activeEntry.profile.book;
                              onNavigateProgram(
                                bk?.bookId
                                  ? {
                                      view: 'books',
                                      bookTarget: { bookId: bk.bookId, pageNum: bk.pageNum },
                                    }
                                  : { view: 'books' }
                              );
                            }}
                          >
                            <span>
                              {activeEntry.profile.book?.bookId
                                ? `فتح الكتاب عند ص ${toArabicDigits(activeEntry.profile.book.pageNum)}`
                                : 'فتح المكتبة والكتب'}
                            </span>
                            <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="student-card-launch-row">
                        <button
                          type="button"
                          className="students-jump-btn"
                          onClick={() => onNavigateProgram({ view: 'books' })}
                        >
                          <span>إضافة كتب PDF إلى المكتبة</span>
                          <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </section>
                </div>
                )}
                </>
                )}

                {/* Reports History for Student (Full-Width Card) */}
                {dossierTab === 'reports' && (
                  <section className="student-section-card" aria-labelledby="sec-reports-title">
                    <div className="student-section-head">
                      <div className="student-section-heading-group">
                        <span className="student-section-icon-wrap is-teal" aria-hidden="true">
                          <ClipboardCheck className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 id="sec-reports-title" className="student-section-title">
                            سجل تقارير الحصص ({toArabicDigits(activeEntry.reports.length)})
                          </h3>
                          <p className="student-section-sub">
                            جميع التقارير المسجلة باسم الطالب لمتابعة تطوره من حصة لأخرى
                          </p>
                        </div>
                      </div>
                    </div>

                    {activeEntry.reports.length > 0 ? (
                      <div className="student-reports-list">
                        {activeEntry.reports.map((rep) => {
                          const isCurrentDraft = rep.id === activeReportDraft.id;
                          const metaLine = [
                            formatIsoReportDate(rep.sessionDate),
                            RATING_LABELS[rep.overallRating],
                            `${toArabicDigits(rep.mistakes.length)} موضع`,
                          ].join(' · ');

                          return (
                            <div key={rep.id} className="student-report-row">
                              <div className="student-report-info">
                                <div className="student-report-title-row">
                                  <strong className="student-report-title">
                                    {rep.surahSummary.trim() || 'حصة مراجعة وتلاوة'}
                                  </strong>
                                  {isCurrentDraft && (
                                    <span className="student-draft-mark">المسودة المفتوحة</span>
                                  )}
                                </div>
                                <span className="student-checkpoint-meta">{metaLine}</span>
                              </div>

                              <button
                                type="button"
                                className="students-jump-btn"
                                onClick={() => {
                                  if (!isCurrentDraft) {
                                    loadReportFromHistory(rep.id);
                                  }
                                  onNavigateProgram({ view: 'reports' });
                                }}
                              >
                                <span>عرض التقرير</span>
                                <ArrowUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="student-empty-inline-wrap">
                        <p className="student-empty-inline">
                          لا توجد تقارير حصص محفوظة لهذا الطالب بعد.
                        </p>
                        <button
                          type="button"
                          className="students-secondary-btn"
                          onClick={handleStartReportForStudent}
                        >
                          <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>إصدار أول تقرير للطالب</span>
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </section>
        </div>
    </main>
  );
};

export default StudentsProgram;
