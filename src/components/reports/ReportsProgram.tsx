import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  BookmarkCheck,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FilePlus2,
  GraduationCap,
  History,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquareQuote,
  MoreHorizontal,
  PenTool,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { READING_UNITS } from '../../data/platformCurriculum';
import { toArabicDigits } from '../../utils/mushafData';
import { useAnnotationActions } from '../annotation';
import type { ExportFileFormat } from '../annotation/pdfExport';
import { useStudentsDirectory } from '../students/studentStore';
import { SafaraTypographyLogo } from '../SafaraTypographyLogo';
import {
  addSurahEntry,
  addWhiteboardAttachment,
  applyStudentContextToReport,
  archiveAndStartNewReport,
  clearReportMistakes,
  deleteReportFromHistory,
  getSurahEntries,
  groupMistakesBySurah,
  hasSubstantiveReportContent,
  loadReportFromHistory,
  MISTAKE_CATEGORY_LABELS,
  moveSurahMistakesGroup,
  QUICK_MISTAKE_NOTES,
  QUICK_TEACHER_NOTES,
  RATING_LABELS,
  removeCapturedMistake,
  removeSurahEntry,
  removeSurahMistakesGroup,
  removeWhiteboardAttachment,
  REPORT_SKILL_LABELS,
  REPORT_SKILL_ORDER,
  requestJumpToMushafAyah,
  saveCurrentReportToHistory,
  scoreToSurahRating,
  SURAH_RATING_LABELS,
  SURAH_SCORE_OPTIONS,
  updateCapturedMistake,
  updateReportDraft,
  updateSurahEntry,
  updateWhiteboardAttachment,
  useSessionReport,
  type CapturedAyahMistake,
  type ReportMistakeCategory,
  type ReportOverallRating,
  type ReportSkillKey,
  type ReportSurahListField,
  type SessionReportData,
  type SurahProgressEntry,
} from './reportStore';

interface ReportsProgramProps {
  isActive?: boolean;
  onOpenMushaf: () => void;
  onOpenWhiteboard?: () => void;
}

type ReportsWorkspaceMode = 'session' | 'summary';
type SummaryPeriodKey = '7d' | '30d' | 'all';

const CATEGORY_ORDER: ReportMistakeCategory[] = ['memorization', 'recitation', 'tajweed'];

const SUMMARY_PERIOD_LABELS: Record<SummaryPeriodKey, string> = {
  '7d': 'آخر ٧ أيام (أسبوعي)',
  '30d': 'آخر ٣٠ يوماً (شهري)',
  all: 'كل السجل المحفوظ',
};

const SUMMARY_MASTHEAD_TITLES: Record<SummaryPeriodKey, string> = {
  '7d': 'التقرير الأسبوعي',
  '30d': 'التقرير الشهري',
  all: 'التقرير الدوري',
};

function normalizeStudentKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function formatMistakeContextSummary(m: CapturedAyahMistake): string | null {
  if (m.prevAyahNum && m.nextAyahNum) {
    return `مع قبلها وبعدها (${toArabicDigits(m.prevAyahNum)} – ${toArabicDigits(m.nextAyahNum)})`;
  }
  if (m.prevAyahNum) {
    return `مع الآية قبلها (${toArabicDigits(m.prevAyahNum)})`;
  }
  if (m.nextAyahNum) {
    return `مع الآية بعدها (${toArabicDigits(m.nextAyahNum)})`;
  }
  return null;
}

function formatArabicCountLabel(count: number, singular: string, dual: string, plural: string): string {
  if (count === 1) return singular;
  if (count === 2) return dual;
  return `${toArabicDigits(count)} ${plural}`;
}

function formatArabicReportDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return toArabicDigits(isoDate);
  const [y, m, d] = parts;
  return `${toArabicDigits(d)} / ${toArabicDigits(m)} / ${toArabicDigits(y)}`;
}

function buildReportFilename(
  studentName: string,
  sessionDate: string,
  format: ExportFileFormat,
  isSummary = false
): string {
  const cleanStudent = studentName
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]/g, '');
  const cleanDate = (sessionDate || 'session').replace(/[^0-9-]/g, '');
  const prefix = isSummary ? 'تقرير-دوري' : 'تقرير-حصة';
  const base = cleanStudent ? `${prefix}-${cleanStudent}-${cleanDate}` : `${prefix}-${cleanDate}`;
  return `${base}.${format}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below when iframe permissions restrict Clipboard API
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1080,
  quality = 0.86
): Promise<{ imageDataUrl: string; aspectRatio: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذّرت قراءة ملف الصورة.'));
      el.src = objectUrl;
    });

    const srcW = Math.max(1, img.naturalWidth || img.width);
    const srcH = Math.max(1, img.naturalHeight || img.height);
    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذّرت معالجة الصورة.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    const imageDataUrl = canvas.toDataURL('image/jpeg', quality);
    canvas.width = 0;
    canvas.height = 0;
    return {
      imageDataUrl,
      aspectRatio: outW / outH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function buildSessionWhatsAppText(draft: SessionReportData): string {
  const lines: string[] = [];
  lines.push('*تقرير متابعة الحصة — منصة حَقَّ تِلَاوَتِهِ*');
  lines.push(`• *الطالب:* ${draft.studentName.trim() || '—'}`);
  lines.push(`• *التاريخ:* ${formatArabicReportDate(draft.sessionDate)}`);
  if (draft.teacherName.trim()) {
    lines.push(`• *المعلم:* ${draft.teacherName.trim()}`);
  }
  if (draft.surahSummary.trim()) {
    lines.push(`• *المقرر:* ${draft.surahSummary.trim()}`);
  }

  const formatEntryScoreSuffix = (entry: SurahProgressEntry, includeScore: boolean): string => {
    if (!includeScore) return '';
    if (typeof entry.score === 'number') {
      return ` (${toArabicDigits(entry.score)}/١٠ · ${SURAH_RATING_LABELS[scoreToSurahRating(entry.score)]})`;
    }
    if (entry.rating) {
      return ` (${SURAH_RATING_LABELS[entry.rating]})`;
    }
    return '';
  };

  const formatSurahWhatsAppItem = (
    field: ReportSurahListField,
    title: string,
    includeRating: boolean
  ): string[] => {
    const filled = getSurahEntries(draft, field).filter((e) => e.text.trim().length > 0);
    if (filled.length === 0) return [];
    if (filled.length === 1) {
      const only = filled[0];
      return [`- ${title}: ${only.text.trim()}${formatEntryScoreSuffix(only, includeRating)}`];
    }
    return [
      `- ${title}:`,
      ...filled.map((e) => `  • ${e.text.trim()}${formatEntryScoreSuffix(e, includeRating)}`),
    ];
  };

  const completedLines: string[] = [
    ...formatSurahWhatsAppItem('newHifzToday', 'الحفظ الجديد', true),
    ...formatSurahWhatsAppItem('reviewToday', 'المراجعة', true),
  ];
  if (draft.tajweedLesson.trim()) completedLines.push(`- التجويد: ${draft.tajweedLesson.trim()}`);
  if (draft.islamicLesson.trim()) completedLines.push(`- التربية الإسلامية: ${draft.islamicLesson.trim()}`);
  if (draft.readingLesson.trim()) completedLines.push(`- التأسيس القرائي: ${draft.readingLesson.trim()}`);
  if (completedLines.length > 0) {
    lines.push('');
    lines.push('*ما تم إنجازه اليوم:*');
    lines.push(...completedLines);
  }

  const nextLines: string[] = [
    ...formatSurahWhatsAppItem('nextHifz', 'الحفظ القادم', false),
    ...formatSurahWhatsAppItem('nextReview', 'المراجعة القادمة', false),
  ];
  if (nextLines.length > 0) {
    lines.push('');
    lines.push('*المطلوب للحصة القادمة:*');
    lines.push(...nextLines);
  }

  if (draft.teacherNote.trim()) {
    lines.push('');
    lines.push(`*ملاحظات المعلم:* ${draft.teacherNote.trim()}`);
  }

  if (draft.mistakes.length > 0) {
    const surahGroups = groupMistakesBySurah(draft.mistakes);
    lines.push('');
    lines.push(
      `*مواضع التركيز (${formatArabicCountLabel(
        draft.mistakes.length,
        'موضع واحد',
        'موضعان',
        'مواضع'
      )}${
        surahGroups.length > 1
          ? ` في ${formatArabicCountLabel(surahGroups.length, 'سورة', 'سورتين', 'سور')}`
          : ''
      }):*`
    );
    surahGroups.forEach((group) => {
      const countText = formatArabicCountLabel(group.mistakes.length, 'موضع واحد', 'موضعان', 'مواضع');
      lines.push(`*• سورة ${group.surahName} (${countText}):*`);
      group.mistakes.forEach((m, idx) => {
        const notePart = m.note.trim() ? ` — ${m.note.trim()}` : '';
        const ctxLabel = formatMistakeContextSummary(m);
        const ctxPart = ctxLabel ? ` · ${ctxLabel}` : '';
        lines.push(
          `  ${toArabicDigits(idx + 1)}. آية ${toArabicDigits(m.ayahNum)}${ctxPart} [${MISTAKE_CATEGORY_LABELS[m.category]}]${notePart}`
        );
      });
    });
  }

  if (draft.whiteboardAttachments.length > 0) {
    lines.push('');
    lines.push(`*لقطات الشرح المرفقة في ملف PDF:* ${toArabicDigits(draft.whiteboardAttachments.length)}`);
  }

  return lines.join('\n');
}

interface SessionScoreSummary {
  avgScore: number | null;
  scoredCount: number;
  effectiveRating: ReportOverallRating;
  newHifzEntries: SurahProgressEntry[];
  reviewEntries: SurahProgressEntry[];
}

interface AggregatedStudentSummary {
  studentName: string;
  sessions: SessionReportData[];
  sessionStatsById: Record<string, SessionScoreSummary>;
  totalSessions: number;
  dateRangeLabel: string;
  dominantRating: ReportOverallRating;
  overallSurahScoreAvg: number | null;
  scoredSurahsCount: number;
  newHifzScoreAvg: number | null;
  reviewScoreAvg: number | null;
  totalMistakes: number;
  mistakeCounts: Record<ReportMistakeCategory, number>;
  topMistakeCategory: ReportMistakeCategory | null;
  skillAverages: Partial<Record<ReportSkillKey, { avg: number; count: number }>>;
  overallSkillAvg: number | null;
  tajweedTopics: string[];
  readingUnits: string[];
  latestNextHifz: string;
  latestNextReview: string;
  latestTeacherName: string;
  latestTeacherNote: string;
}

function parseIsoDayMs(isoDate: string): number {
  if (!isoDate) return 0;
  const parsed = Date.parse(`${isoDate}T12:00:00`);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildAggregatedStudentSummary(
  studentName: string,
  allReports: SessionReportData[],
  period: SummaryPeriodKey
): AggregatedStudentSummary | null {
  const key = normalizeStudentKey(studentName);
  if (!key) return null;

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const cutoffMs =
    period === '7d'
      ? todayMidnight - 6 * 86_400_000
      : period === '30d'
      ? todayMidnight - 29 * 86_400_000
      : 0;

  const matched = allReports
    .filter((rep) => {
      if (normalizeStudentKey(rep.studentName) !== key) return false;
      if (cutoffMs === 0) return true;
      const dayMs = parseIsoDayMs(rep.sessionDate) || rep.updatedAt;
      return dayMs >= cutoffMs;
    })
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.updatedAt - a.updatedAt);

  if (matched.length === 0) {
    return {
      studentName: key,
      sessions: [],
      sessionStatsById: {},
      totalSessions: 0,
      dateRangeLabel: SUMMARY_PERIOD_LABELS[period],
      dominantRating: 'very_good',
      overallSurahScoreAvg: null,
      scoredSurahsCount: 0,
      newHifzScoreAvg: null,
      reviewScoreAvg: null,
      totalMistakes: 0,
      mistakeCounts: { memorization: 0, recitation: 0, tajweed: 0 },
      topMistakeCategory: null,
      skillAverages: {},
      overallSkillAvg: null,
      tajweedTopics: [],
      readingUnits: [],
      latestNextHifz: '',
      latestNextReview: '',
      latestTeacherName: '',
      latestTeacherNote: '',
    };
  }

  const ratingScore: Record<ReportOverallRating, number> = {
    excellent: 4,
    very_good: 3,
    good: 2,
    needs_focus: 1,
  };
  let ratingSum = 0;
  let totalSurahScoreSum = 0;
  let totalSurahScoreCount = 0;
  let newHifzScoreSum = 0;
  let newHifzScoreCount = 0;
  let reviewScoreSum = 0;
  let reviewScoreCount = 0;
  const sessionStatsById: Record<string, SessionScoreSummary> = {};
  const mistakeCounts: Record<ReportMistakeCategory, number> = {
    memorization: 0,
    recitation: 0,
    tajweed: 0,
  };
  const skillTotals: Record<ReportSkillKey, { sum: number; count: number }> = {
    hifz: { sum: 0, count: 0 },
    recitation: { sum: 0, count: 0 },
    tajweed: { sum: 0, count: 0 },
    focus: { sum: 0, count: 0 },
  };
  const tajweedSet = new Set<string>();
  const readingSet = new Set<string>();

  for (const rep of matched) {
    const newHifzEntries = getSurahEntries(rep, 'newHifzToday').filter((e) => e.text.trim().length > 0);
    const reviewEntries = getSurahEntries(rep, 'reviewToday').filter((e) => e.text.trim().length > 0);
    let repScoreSum = 0;
    let repScoreCount = 0;
    let repRatingSum = 0;
    let repRatingCount = 0;

    for (const entry of newHifzEntries) {
      if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
        repScoreSum += entry.score;
        repScoreCount += 1;
        newHifzScoreSum += entry.score;
        newHifzScoreCount += 1;
        totalSurahScoreSum += entry.score;
        totalSurahScoreCount += 1;
      } else if (entry.rating) {
        repRatingSum += ratingScore[entry.rating];
        repRatingCount += 1;
      }
    }
    for (const entry of reviewEntries) {
      if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
        repScoreSum += entry.score;
        repScoreCount += 1;
        reviewScoreSum += entry.score;
        reviewScoreCount += 1;
        totalSurahScoreSum += entry.score;
        totalSurahScoreCount += 1;
      } else if (entry.rating) {
        repRatingSum += ratingScore[entry.rating];
        repRatingCount += 1;
      }
    }

    const avgScore =
      repScoreCount > 0 ? Math.round((repScoreSum / repScoreCount) * 10) / 10 : null;
    let effectiveRating: ReportOverallRating = rep.overallRating;
    if (avgScore !== null) {
      effectiveRating = scoreToSurahRating(Math.round(avgScore));
    } else if (repRatingCount > 0) {
      const rAvg = repRatingSum / repRatingCount;
      effectiveRating =
        rAvg >= 3.5 ? 'excellent' : rAvg >= 2.5 ? 'very_good' : rAvg >= 1.75 ? 'good' : 'needs_focus';
    }

    sessionStatsById[rep.id] = {
      avgScore,
      scoredCount: repScoreCount,
      effectiveRating,
      newHifzEntries,
      reviewEntries,
    };

    ratingSum += ratingScore[effectiveRating];
    for (const m of rep.mistakes) {
      mistakeCounts[m.category] += 1;
    }
    for (const sk of REPORT_SKILL_ORDER) {
      const val = rep.skillRatings[sk];
      if (typeof val === 'number' && Number.isFinite(val)) {
        skillTotals[sk].sum += val;
        skillTotals[sk].count += 1;
      }
    }
    if (rep.tajweedLesson.trim()) tajweedSet.add(rep.tajweedLesson.trim());
    if (rep.readingLesson.trim()) readingSet.add(rep.readingLesson.trim());
  }

  const overallSurahScoreAvg =
    totalSurahScoreCount > 0
      ? Math.round((totalSurahScoreSum / totalSurahScoreCount) * 10) / 10
      : null;
  const newHifzScoreAvg =
    newHifzScoreCount > 0
      ? Math.round((newHifzScoreSum / newHifzScoreCount) * 10) / 10
      : null;
  const reviewScoreAvg =
    reviewScoreCount > 0
      ? Math.round((reviewScoreSum / reviewScoreCount) * 10) / 10
      : null;

  const avgRatingVal = ratingSum / matched.length;
  const dominantRating: ReportOverallRating =
    overallSurahScoreAvg !== null
      ? scoreToSurahRating(Math.round(overallSurahScoreAvg))
      : avgRatingVal >= 3.5
      ? 'excellent'
      : avgRatingVal >= 2.5
      ? 'very_good'
      : avgRatingVal >= 1.75
      ? 'good'
      : 'needs_focus';

  const totalMistakes =
    mistakeCounts.memorization + mistakeCounts.recitation + mistakeCounts.tajweed;
  let topMistakeCategory: ReportMistakeCategory | null = null;
  let topCount = 0;
  for (const cat of CATEGORY_ORDER) {
    if (mistakeCounts[cat] > topCount) {
      topCount = mistakeCounts[cat];
      topMistakeCategory = cat;
    }
  }

  const skillAverages: Partial<Record<ReportSkillKey, { avg: number; count: number }>> = {};
  let allSkillsSum = 0;
  let allSkillsCount = 0;
  for (const sk of REPORT_SKILL_ORDER) {
    const entry = skillTotals[sk];
    if (entry.count > 0) {
      skillAverages[sk] = {
        avg: Math.round((entry.sum / entry.count) * 10) / 10,
        count: entry.count,
      };
      allSkillsSum += entry.sum;
      allSkillsCount += entry.count;
    }
  }

  const oldest = matched[matched.length - 1];
  const newest = matched[0];
  const dateRangeLabel =
    matched.length === 1
      ? formatArabicReportDate(newest.sessionDate)
      : `${formatArabicReportDate(oldest.sessionDate)} — ${formatArabicReportDate(newest.sessionDate)}`;

  return {
    studentName: key,
    sessions: matched,
    sessionStatsById,
    totalSessions: matched.length,
    dateRangeLabel,
    dominantRating,
    overallSurahScoreAvg,
    scoredSurahsCount: totalSurahScoreCount,
    newHifzScoreAvg,
    reviewScoreAvg,
    totalMistakes,
    mistakeCounts,
    topMistakeCategory,
    skillAverages,
    overallSkillAvg: allSkillsCount > 0 ? Math.round((allSkillsSum / allSkillsCount) * 10) / 10 : null,
    tajweedTopics: Array.from(tajweedSet),
    readingUnits: Array.from(readingSet),
    latestNextHifz: matched.find((s) => s.nextHifz.trim())?.nextHifz.trim() ?? '',
    latestNextReview: matched.find((s) => s.nextReview.trim())?.nextReview.trim() ?? '',
    latestTeacherName: matched.find((s) => s.teacherName.trim())?.teacherName.trim() ?? '',
    latestTeacherNote: matched.find((s) => s.teacherNote.trim())?.teacherNote.trim() ?? '',
  };
}

function buildSummaryWhatsAppText(
  summary: AggregatedStudentSummary,
  period: SummaryPeriodKey,
  customNote: string
): string {
  const lines: string[] = [];
  lines.push(`*التقرير الدوري المجمّع — منصة حَقَّ تِلَاوَتِهِ*`);
  lines.push(`• *الطالب:* ${summary.studentName}`);
  lines.push(`• *الفترة:* ${SUMMARY_PERIOD_LABELS[period]} (${summary.dateRangeLabel})`);
  lines.push(`• *عدد الحصص:* ${toArabicDigits(summary.totalSessions)}`);
  if (summary.overallSurahScoreAvg !== null) {
    lines.push(
      `• *متوسط درجات التسميع:* ${toArabicDigits(summary.overallSurahScoreAvg.toFixed(1))} / ١٠ (${RATING_LABELS[summary.dominantRating]})`
    );
  } else {
    lines.push(`• *المستوى الغالب:* ${RATING_LABELS[summary.dominantRating]}`);
  }
  if (summary.overallSurahScoreAvg === null && summary.overallSkillAvg !== null) {
    lines.push(`• *متوسط المهارات:* ${toArabicDigits(summary.overallSkillAvg.toFixed(1))} / ٥`);
  }

  if (summary.sessions.length > 0) {
    lines.push('');
    lines.push('*ملخص الحصص خلال الفترة:*');
    summary.sessions.slice(0, 8).forEach((s) => {
      const stats = summary.sessionStatsById[s.id];
      const mainPart =
        s.newHifzToday.split('\n')[0]?.trim() ||
        s.reviewToday.split('\n')[0]?.trim() ||
        s.surahSummary.trim() ||
        s.tajweedLesson.trim() ||
        s.islamicLesson.trim() ||
        'حصة متابعة';
      const scoreBadge =
        stats && stats.avgScore !== null
          ? `${toArabicDigits(stats.avgScore.toFixed(1))}/١٠ · ${RATING_LABELS[stats.effectiveRating]}`
          : RATING_LABELS[stats?.effectiveRating ?? s.overallRating];
      lines.push(`- ${formatArabicReportDate(s.sessionDate)}: ${mainPart} (${scoreBadge})`);
    });
  }

  if (summary.totalMistakes > 0) {
    lines.push('');
    lines.push(
      `*إجمالي مواضع التركيز:* ${toArabicDigits(summary.totalMistakes)} (حفظ: ${toArabicDigits(
        summary.mistakeCounts.memorization
      )} · تلاوة: ${toArabicDigits(summary.mistakeCounts.recitation)} · تجويد: ${toArabicDigits(
        summary.mistakeCounts.tajweed
      )})`
    );
  }

  if (summary.latestNextHifz || summary.latestNextReview) {
    lines.push('');
    lines.push('*خطة الفترة القادمة:*');
    if (summary.latestNextHifz) lines.push(`- الحفظ المطلوب: ${summary.latestNextHifz}`);
    if (summary.latestNextReview) lines.push(`- المراجعة المطلوبة: ${summary.latestNextReview}`);
  }

  const finalAdvice = customNote.trim() || summary.latestTeacherNote;
  if (finalAdvice) {
    lines.push('');
    lines.push(`*ملاحظات المعلم:* ${finalAdvice}`);
  }

  return lines.join('\n');
}

const SafaraFooterMark: React.FC = () => (
  <svg
    className="report-sheet-footer-mark"
    viewBox="0 0 96 60"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M 48 11 C 33 3, 17 5, 7 11 C 4.5 12.5, 4 15.2, 4 18.5 L 4 49.5 C 4 52.8, 6.5 55, 9.5 53.5 C 19.5 48.5, 33 47, 48 52 C 63 47, 76.5 48.5, 86.5 53.5 C 89.5 55, 92 52.8, 92 49.5 L 92 18.5 C 92 15.2, 91.5 12.5, 89 11 C 79 5, 63 3, 48 11 Z"
      stroke="#002294"
      strokeWidth="6.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="rgba(0, 50, 196, 0.08)"
    />
    <path d="M 48 11 L 48 52" stroke="#002294" strokeWidth="5.2" strokeLinecap="round" />
  </svg>
);

const ReportGoldSlantedLines: React.FC<{ tone?: 'gold' | 'ice' }> = ({ tone = 'gold' }) => {
  const strokeColor = tone === 'ice' ? '#DBEAFE' : '#F5BE3F';
  return (
    <svg
      className="report-title-slanted-lines"
      width="148"
      height="12"
      viewBox="0 0 156 13"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M 6 7.0 Q 78 2.4 150 5.0"
        stroke={strokeColor}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M 24 11.0 Q 82 6.8 138 9.0"
        stroke={strokeColor}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
    </svg>
  );
};

const ReportMastheadWatermarks: React.FC<{ tone?: 'gold' | 'ice' }> = ({ tone = 'gold' }) => {
  const uid = `svg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const patternId = `${uid}-doodle-bg`;
  const accentColor = tone === 'ice' ? '#BFDBFE' : '#FDE68A';

  return (
    <div className="report-masthead-watermarks" aria-hidden="true">
      <svg
        className="report-masthead-doodle-svg"
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={patternId}
            width="180"
            height="180"
            patternUnits="userSpaceOnUse"
          >
            {/* Mini Open Mushaf #1 (top-left) */}
            <g transform="translate(28 30) rotate(-12)" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <path d="M 0 -7 C -5 -10 -11 -9 -15 -6 V 9 C -11 6 -5 5 0 8 C 5 5 11 6 15 9 V -6 C 11 -9 5 -10 0 -7 Z" />
              <line x1="0" y1="-7" x2="0" y2="8" />
              <line x1="-11" y1="-2" x2="-4" y2="-3" stroke={accentColor} strokeWidth="1.1" />
              <line x1="-11" y1="2" x2="-4" y2="1" stroke={accentColor} strokeWidth="1.1" />
              <line x1="4" y1="-3" x2="11" y2="-2" stroke={accentColor} strokeWidth="1.1" />
              <line x1="4" y1="1" x2="11" y2="2" stroke={accentColor} strokeWidth="1.1" />
            </g>

            {/* Arabic Letter: ن */}
            <text
              x="92"
              y="32"
              transform="rotate(12 92 26)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              fontFamily="'Amiri', 'Cairo', serif"
              fontSize="24"
              fontWeight="700"
              textAnchor="middle"
            >
              ن
            </text>

            {/* Mini Calligraphy Pen (top-right) */}
            <g transform="translate(148 34) rotate(32)" stroke={accentColor} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <rect x="-3" y="-12" width="6" height="19" rx="2" />
              <path d="M -3 7 L 0 14 L 3 7" />
              <line x1="-3" y1="-7" x2="3" y2="-7" stroke="#FFFFFF" strokeWidth="1.1" />
            </g>

            {/* Quranic Maddah Wave (~) */}
            <path
              d="M 8 88 C 13 82 18 82 22 87 C 26 92 31 92 36 86"
              transform="rotate(-8 22 87)"
              fill="none"
              stroke={accentColor}
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Arabic Letter: ض */}
            <text
              x="62"
              y="84"
              transform="rotate(-14 62 76)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.95"
              fontFamily="'Amiri', 'Cairo', serif"
              fontSize="25"
              fontWeight="700"
              textAnchor="middle"
            >
              ض
            </text>

            {/* Mini Crescent */}
            <path
              d="M 122 65 A 10 10 0 1 0 122 85 A 7.8 7.8 0 1 1 122 65 Z"
              transform="rotate(-18 118 75)"
              fill="none"
              stroke={accentColor}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />

            {/* Arabic Letter: ق */}
            <text
              x="160"
              y="98"
              transform="rotate(10 160 90)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              fontFamily="'Amiri', 'Cairo', serif"
              fontSize="23"
              fontWeight="700"
              textAnchor="middle"
            >
              ق
            </text>

            {/* Arabic Letter: ع */}
            <text
              x="36"
              y="138"
              transform="rotate(14 36 130)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              fontFamily="'Amiri', 'Cairo', serif"
              fontSize="23"
              fontWeight="700"
              textAnchor="middle"
            >
              ع
            </text>

            {/* Mini Bookmark Ribbon */}
            <path
              d="M 86 112 H 100 V 135 L 93 129 L 86 135 Z"
              transform="rotate(-10 93 124)"
              fill="none"
              stroke={accentColor}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />

            {/* Mini Open Mushaf #2 (bottom-right) */}
            <g transform="translate(144 148) rotate(10) scale(0.88)" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <path d="M 0 -7 C -5 -10 -11 -9 -15 -6 V 9 C -11 6 -5 5 0 8 C 5 5 11 6 15 9 V -6 C 11 -9 5 -10 0 -7 Z" />
              <line x1="0" y1="-7" x2="0" y2="8" />
              <line x1="-10" y1="-1" x2="-4" y2="-2" stroke={accentColor} strokeWidth="1.1" />
              <line x1="4" y1="-2" x2="10" y2="-1" stroke={accentColor} strokeWidth="1.1" />
            </g>

            {/* Cute Shadda diacritic */}
            <path
              d="M 10 156 C 10 163 18 163 18 156 C 18 163 26 163 26 156"
              transform="rotate(8 18 159)"
              fill="none"
              stroke={accentColor}
              strokeWidth="1.6"
              strokeLinecap="round"
            />

            {/* Arabic Letter: م */}
            <text
              x="76"
              y="168"
              transform="rotate(-8 76 160)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              fontFamily="'Amiri', 'Cairo', serif"
              fontSize="22"
              fontWeight="700"
              textAnchor="middle"
            >
              م
            </text>

            {/* Subtle Tajweed marks: Fatha dashes, Sukun rings & 4-point sparkles */}
            <line x1="58" y1="22" x2="68" y2="17" stroke={accentColor} strokeWidth="1.6" strokeLinecap="round" />
            <line x1="120" y1="45" x2="129" y2="41" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="130" y1="112" x2="139" y2="108" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="84" cy="56" r="3" fill="none" stroke="#FFFFFF" strokeWidth="1.25" />
            <circle cx="166" cy="60" r="2.6" fill="none" stroke={accentColor} strokeWidth="1.2" />
            <circle cx="116" cy="158" r="2.8" fill="none" stroke="#FFFFFF" strokeWidth="1.2" />
            <path d="M 22 57 L 23.5 61 L 27.5 62.5 L 23.5 64 L 22 68 L 20.5 64 L 16.5 62.5 L 20.5 61 Z" fill={accentColor} />
            <path d="M 60 112 L 61.2 115 L 64.2 116.2 L 61.2 117.4 L 60 120.4 L 58.8 117.4 L 55.8 116.2 L 58.8 115 Z" fill="#FFFFFF" />
            <circle cx="118" cy="14" r="1.4" fill="#FFFFFF" />
            <circle cx="166" cy="126" r="1.4" fill={accentColor} />
            <circle cx="48" cy="166" r="1.3" fill="#FFFFFF" />
            <circle cx="96" cy="96" r="1.3" fill={accentColor} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};

interface AutoGrowSheetTextareaProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel: string;
  isExporting: boolean;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  minRows?: number;
}

function syncTextareaHeight(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = 'auto';
  const nextH = el.scrollHeight + 4;
  if (nextH > 4) {
    el.style.height = `${nextH}px`;
  }
}

function observeTextareaWidthResize(
  elements: Array<HTMLTextAreaElement | null | undefined>,
  onWidthChange: () => void
): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const validEls = elements.filter((el): el is HTMLTextAreaElement => Boolean(el));
  if (validEls.length === 0) return () => {};

  const lastWidths = new WeakMap<Element, number>();
  let rafId = 0;

  const ro = new ResizeObserver((observerEntries) => {
    let widthChanged = false;
    for (const entry of observerEntries) {
      const nextWidth = Math.round(entry.contentRect.width);
      const prevWidth = lastWidths.get(entry.target);
      if (prevWidth === undefined) {
        lastWidths.set(entry.target, nextWidth);
      } else if (Math.abs(nextWidth - prevWidth) >= 1) {
        lastWidths.set(entry.target, nextWidth);
        widthChanged = true;
      }
    }
    if (!widthChanged) return;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      onWidthChange();
    });
  });

  for (const el of validEls) {
    ro.observe(el);
  }

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    ro.disconnect();
  };
}

const AutoGrowSheetTextarea: React.FC<AutoGrowSheetTextareaProps> = ({
  value,
  onChange,
  placeholder = 'اكتب هنا...',
  ariaLabel,
  isExporting,
  className = '',
  onFocus,
  onBlur,
  minRows = 1,
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isExporting) return;
    const el = ref.current;
    if (!el) return;
    syncTextareaHeight(el);
    const rafId = window.requestAnimationFrame(() => syncTextareaHeight(el));
    let alive = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (alive) syncTextareaHeight(ref.current);
      });
    }
    const stopObserving = observeTextareaWidthResize([el], () => {
      if (alive) syncTextareaHeight(ref.current);
    });
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      stopObserving();
    };
  }, [value, isExporting]);

  if (isExporting) {
    const trimmed = value.trim();
    return (
      <p className={`report-ledger-value ${trimmed ? '' : 'is-placeholder'} ${className}`}>
        {trimmed || '—'}
      </p>
    );
  }

  return (
    <textarea
      ref={ref}
      rows={minRows}
      className={`report-inline-textarea ${className}`}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        syncTextareaHeight(e.currentTarget);
      }}
      onFocus={onFocus}
      onBlur={onBlur}
      placeholder={placeholder}
      aria-label={ariaLabel}
    />
  );
};

interface TeacherNotesBulletEditorProps {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}

const stripLeadingBulletChars = (line: string): string =>
  line.replace(/^\s*[•\-*▪▫·]+\s*/, '');

const TeacherNotesBulletEditor: React.FC<TeacherNotesBulletEditorProps> = ({
  value,
  onChange,
  ariaLabel,
}) => {
  const lines = useMemo(() => {
    const raw = value.split(/\r?\n/);
    return raw.length > 0 ? raw : [''];
  }, [value]);

  const textareaRefs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const pendingFocusRef = useRef<{ index: number; caret?: number } | null>(null);

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const el = textareaRefs.current[pending.index];
    if (el) {
      el.focus();
      const pos = pending.caret ?? el.value.length;
      try {
        el.setSelectionRange(pos, pos);
      } catch {
        // Ignore selection errors on unsupported elements
      }
      pendingFocusRef.current = null;
    }
  }, [lines]);

  useEffect(() => {
    const syncAll = () => {
      for (let i = 0; i < lines.length; i += 1) {
        syncTextareaHeight(textareaRefs.current[i]);
      }
    };
    syncAll();
    const rafId = window.requestAnimationFrame(syncAll);
    let alive = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (alive) syncAll();
      });
    }
    const stopObserving = observeTextareaWidthResize(
      lines.map((_, idx) => textareaRefs.current[idx]),
      () => {
        if (alive) syncAll();
      }
    );
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      stopObserving();
    };
  }, [lines]);

  const commitLines = (nextLines: string[]) => {
    const safe = nextLines.length > 0 ? nextLines : [''];
    if (safe.length === 1 && safe[0] === '') {
      onChange('');
      return;
    }
    onChange(safe.join('\n'));
  };

  const isMulti = lines.length > 1;
  const isSingleEmpty = lines.length === 1 && lines[0].trim() === '';

  return (
    <ol className="report-inst-memo-bullets is-editable">
      {lines.map((line, idx) => (
        <li key={idx} className="report-inst-memo-bullet-item is-editable">
          <span
            className={`report-inst-memo-num ${isSingleEmpty ? 'is-muted' : ''}`}
            aria-hidden="true"
          >
            {toArabicDigits(idx + 1)}
          </span>
          <textarea
            ref={(node) => {
              textareaRefs.current[idx] = node;
            }}
            rows={1}
            className="report-inline-textarea is-memo-bullet-input"
            value={line}
            aria-label={isMulti ? `${ariaLabel} - نقطة ${idx + 1}` : ariaLabel}
            placeholder={
              idx === 0
                ? 'اكتب توجيه المعلم... (اضغط Enter لإضافة نقطة جديدة)'
                : 'اكتب نقطة أخرى...'
            }
            onChange={(e) => {
              const rawVal = e.target.value;
              if (rawVal.includes('\n')) {
                const splitParts = rawVal
                  .split(/\r?\n/)
                  .map((part, pIdx) => (pIdx === 0 ? part : stripLeadingBulletChars(part)));
                const next = [...lines.slice(0, idx), ...splitParts, ...lines.slice(idx + 1)];
                pendingFocusRef.current = { index: idx + splitParts.length - 1 };
                commitLines(next);
              } else {
                const next = [...lines];
                next[idx] = rawVal;
                commitLines(next);
                syncTextareaHeight(e.currentTarget);
              }
            }}
            onKeyDown={(e) => {
              const el = e.currentTarget;
              const selStart = el.selectionStart ?? 0;
              const selEnd = el.selectionEnd ?? 0;

              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const before = line.slice(0, selStart);
                const after = stripLeadingBulletChars(line.slice(selEnd));
                const next = [...lines.slice(0, idx), before, after, ...lines.slice(idx + 1)];
                pendingFocusRef.current = { index: idx + 1, caret: 0 };
                commitLines(next);
              } else if (e.key === 'Backspace' && selStart === 0 && selEnd === 0 && idx > 0) {
                e.preventDefault();
                const prevText = lines[idx - 1];
                const merged = prevText + line;
                const next = [...lines.slice(0, idx - 1), merged, ...lines.slice(idx + 1)];
                pendingFocusRef.current = { index: idx - 1, caret: prevText.length };
                commitLines(next);
              } else if (e.key === 'ArrowUp' && selStart === 0 && selEnd === 0 && idx > 0) {
                const prevEl = textareaRefs.current[idx - 1];
                if (prevEl) {
                  e.preventDefault();
                  prevEl.focus();
                  prevEl.setSelectionRange(prevEl.value.length, prevEl.value.length);
                }
              } else if (
                e.key === 'ArrowDown' &&
                selStart === line.length &&
                selEnd === line.length &&
                idx < lines.length - 1
              ) {
                const nextEl = textareaRefs.current[idx + 1];
                if (nextEl) {
                  e.preventDefault();
                  nextEl.focus();
                  nextEl.setSelectionRange(0, 0);
                }
              }
            }}
          />
          {isMulti && (
            <button
              type="button"
              className="report-inst-memo-bullet-remove"
              data-export-hide="true"
              title="حذف هذه النقطة"
              aria-label="حذف هذه النقطة"
              onClick={() => {
                const next = lines.filter((_, i) => i !== idx);
                pendingFocusRef.current = { index: Math.max(0, idx - 1) };
                commitLines(next);
              }}
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ol>
  );
};

interface SurahScorePickerChipProps {
  score?: number;
  rating?: ReportOverallRating;
  ariaLabel: string;
  onSelectScore: (score: number | undefined) => void;
}

function parseTypedSurahScore(raw: string): number | undefined {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^0-9]/g, '');
  if (!normalized) return undefined;
  if (normalized === '10' || normalized.endsWith('10')) return 10;
  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  if (parsed <= 10) return parsed;
  const lastDigit = Number.parseInt(normalized.slice(-1), 10);
  if (lastDigit >= 1 && lastDigit <= 9) return lastDigit;
  return 10;
}

const SurahScorePickerChip: React.FC<SurahScorePickerChipProps> = ({
  score,
  rating,
  ariaLabel,
  onSelectScore,
}) => {
  const chipRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    left: number;
    top: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const hasScore = typeof score === 'number';
  const liveTone = hasScore ? scoreToSurahRating(score as number) : rating;
  const displayScore = hasScore ? toArabicDigits(score as number) : '';

  const computePosition = () => {
    const el = chipRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const popoverW = 238;
    const popoverH = 30;
    const margin = 12;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      margin,
      Math.min(window.innerWidth - popoverW - margin, centerX - popoverW / 2)
    );
    const placement: 'top' | 'bottom' = rect.top >= popoverH + 10 ? 'top' : 'bottom';
    const top = placement === 'top' ? rect.top - 6 : rect.bottom + 6;
    return { left: clampedLeft, top, placement };
  };

  const toggleStrip = () => {
    if (open) {
      setOpen(false);
      return;
    }
    inputRef.current?.blur();
    const nextPos = computePosition();
    if (nextPos) {
      setPos(nextPos);
      setOpen(true);
    }
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (chipRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };

    const handleViewportShift = () => {
      setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportShift, true);
    window.addEventListener('resize', handleViewportShift);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportShift, true);
      window.removeEventListener('resize', handleViewportShift);
    };
  }, [open]);

  return (
    <>
      <div
        ref={chipRef}
        className={`report-inst-eval-chip is-editable ${
          liveTone ? `is-rating-${liveTone}` : 'is-unscored'
        } ${open ? 'is-open' : ''}`}
      >
        <button
          type="button"
          className="report-inst-eval-word report-inst-eval-word-btn"
          aria-live="polite"
          aria-haspopup="listbox"
          aria-expanded={open}
          title="اضغط لاختيار الدرجة من الشريط"
          onClick={toggleStrip}
        >
          {liveTone ? SURAH_RATING_LABELS[liveTone] : 'التقييم'}
        </button>
        <span
          className={`report-inst-eval-num is-input-slot ${hasScore ? '' : 'is-muted'}`}
          title="اضغط لكتابة الدرجة من ١ إلى ١٠"
          onClick={(e) => {
            setOpen(false);
            if (e.target !== inputRef.current) {
              inputRef.current?.focus();
              inputRef.current?.select();
            }
          }}
        >
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            maxLength={3}
            className="report-inst-eval-inline-input"
            aria-label={ariaLabel}
            value={displayScore}
            placeholder="—"
            onFocus={(e) => {
              setOpen(false);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              onSelectScore(parseTypedSurahScore(e.target.value));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          <span className="report-inst-eval-inline-denom" aria-hidden="true">
            /١٠
          </span>
        </span>
      </div>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            className={`report-score-popover is-placement-${pos.placement}`}
            role="listbox"
            aria-label="اختيار الدرجة من ١ إلى ١٠"
            dir="rtl"
            style={{
              left: `${pos.left}px`,
              top: `${pos.top}px`,
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="report-score-popover-strip">
              {SURAH_SCORE_OPTIONS.map((num) => {
                const isSelected = score === num;
                return (
                  <button
                    key={num}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    title={isSelected ? 'اضغط لإزالة الدرجة' : `${toArabicDigits(num)}/١٠`}
                    className={`report-score-popover-btn ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      onSelectScore(isSelected ? undefined : num);
                      setOpen(false);
                    }}
                  >
                    {toArabicDigits(num)}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface SurahEntriesTableRowProps {
  field: ReportSurahListField;
  label: string;
  report: SessionReportData;
  placeholder: string;
  ariaLabel: string;
  isExporting: boolean;
  showEvalCol: boolean;
}

const SurahEntriesTableRow: React.FC<SurahEntriesTableRowProps> = ({
  field,
  label,
  report,
  placeholder,
  ariaLabel,
  isExporting,
  showEvalCol,
}) => {
  const entries = getSurahEntries(report, field);
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    const el = inputRefs.current[targetId];
    if (el) {
      el.focus();
      pendingFocusIdRef.current = null;
    }
  }, [entries]);

  useEffect(() => {
    if (isExporting) return;
    const syncAll = () => {
      for (const entry of entries) {
        syncTextareaHeight(inputRefs.current[entry.id]);
      }
    };
    syncAll();
    const rafId = window.requestAnimationFrame(syncAll);
    let alive = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (alive) syncAll();
      });
    }
    const stopObserving = observeTextareaWidthResize(
      entries.map((entry) => inputRefs.current[entry.id]),
      () => {
        if (alive) syncAll();
      }
    );
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      stopObserving();
    };
  }, [entries, isExporting]);

  const handleAdd = () => {
    const newId = addSurahEntry(field);
    pendingFocusIdRef.current = newId;
  };

  const getEntryTone = (entry: SurahProgressEntry): ReportOverallRating | undefined => {
    if (typeof entry.score === 'number') return scoreToSurahRating(entry.score);
    return entry.rating;
  };

  const getEntryEvalDisplay = (
    entry: SurahProgressEntry
  ): { scorePart: string | null; labelPart: string | null } => {
    if (typeof entry.score === 'number') {
      return {
        scorePart: `${toArabicDigits(entry.score)}/١٠`,
        labelPart: SURAH_RATING_LABELS[scoreToSurahRating(entry.score)],
      };
    }
    if (entry.rating) {
      return {
        scorePart: null,
        labelPart: SURAH_RATING_LABELS[entry.rating],
      };
    }
    return { scorePart: null, labelPart: null };
  };

  const isHifzField = field === 'newHifzToday' || field === 'nextHifz';
  const toneClass = isHifzField ? 'is-tone-hifz' : 'is-tone-review';

  if (isExporting) {
    const filled = entries.filter((e) => e.text.trim().length > 0);
    return (
      <div className={`report-inst-row is-quran-row ${toneClass}`}>
        <div className={`report-inst-track-cell ${showEvalCol ? 'has-eval' : ''}`}>
          <div className="report-inst-track-main-col">
            <span className="report-inst-track-label">{label}</span>
          </div>
          {showEvalCol && (
            <div className="report-inst-track-eval-head">
              <span className="report-inst-track-eval-label">التقييم</span>
            </div>
          )}
        </div>
        <div className="report-inst-surah-stack">
          {filled.length === 0 ? (
            <div className={`report-inst-surah-line ${showEvalCol ? 'has-eval' : ''}`}>
              <div className="report-inst-surah-main">
                <span className="report-ledger-value is-placeholder">—</span>
              </div>
              {showEvalCol && (
                <div className="report-inst-surah-eval">
                  <span className="report-inst-eval-empty">—</span>
                </div>
              )}
            </div>
          ) : (
            filled.map((entry, idx) => {
              const tone = getEntryTone(entry);
              const { scorePart, labelPart } = getEntryEvalDisplay(entry);
              return (
                <div
                  key={entry.id}
                  className={`report-inst-surah-line has-idx ${showEvalCol ? 'has-eval' : ''}`}
                >
                  <span className="report-inst-surah-idx" aria-hidden="true">
                    {toArabicDigits(idx + 1)}
                  </span>
                  <div className="report-inst-surah-main">
                    <span className="report-ledger-value report-surah-entry-text">
                      {entry.text.trim()}
                    </span>
                  </div>
                  {showEvalCol && (
                    <div className="report-inst-surah-eval">
                      {scorePart || labelPart ? (
                        <span
                          className={`report-inst-eval-chip ${tone ? `is-rating-${tone}` : ''}`}
                        >
                          {labelPart && <span className="report-inst-eval-word">{labelPart}</span>}
                          {scorePart && <strong className="report-inst-eval-num">{scorePart}</strong>}
                        </span>
                      ) : (
                        <span className="report-inst-eval-empty">—</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const isMulti = entries.length > 1;

  return (
    <div className={`report-inst-row is-quran-row is-editable-row ${toneClass}`}>
      <div className={`report-inst-track-cell ${showEvalCol ? 'has-eval' : ''}`}>
        <div className="report-inst-track-main-col">
          <div className="report-inst-track-head">
            <span className="report-inst-track-label">{label}</span>
            <button
              type="button"
              className="report-inline-add-surah-btn"
              onClick={handleAdd}
              title={`إضافة سورة أخرى في ${label}`}
              data-export-hide="true"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>سورة</span>
            </button>
          </div>
        </div>
        {showEvalCol && (
          <div className="report-inst-track-eval-head">
            <span className="report-inst-track-eval-label">التقييم</span>
          </div>
        )}
      </div>

      <div className="report-inst-surah-stack">
        {entries.map((entry, idx) => (
            <div
              key={entry.id}
              className={`report-inst-surah-line has-idx is-editable ${showEvalCol ? 'has-eval' : ''}`}
            >
              <span className="report-inst-surah-idx" aria-hidden="true">
                {toArabicDigits(idx + 1)}
              </span>
              <div className="report-inst-surah-main">
                <textarea
                  ref={(node) => {
                    inputRefs.current[entry.id] = node;
                  }}
                  rows={1}
                  className="report-inline-textarea is-surah-row"
                  value={entry.text}
                  onChange={(e) => {
                    updateSurahEntry(field, entry.id, { text: e.target.value });
                    syncTextareaHeight(e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAdd();
                    } else if (e.key === 'Backspace' && entry.text === '' && isMulti) {
                      e.preventDefault();
                      const prev = entries[idx - 1] ?? entries[idx + 1];
                      if (prev) pendingFocusIdRef.current = prev.id;
                      removeSurahEntry(field, entry.id);
                    }
                  }}
                  placeholder={idx === 0 ? placeholder : 'سورة أخرى...'}
                  aria-label={`${ariaLabel} ${isMulti ? idx + 1 : ''}`.trim()}
                />
                {isMulti && (
                  <button
                    type="button"
                    className="report-surah-remove-btn"
                    onClick={() => removeSurahEntry(field, entry.id)}
                    title="حذف هذا السطر"
                    aria-label="حذف هذا السطر"
                    data-export-hide="true"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              {showEvalCol && (
                <div className="report-inst-surah-eval is-editable" data-export-hide="true">
                  <SurahScorePickerChip
                    score={entry.score}
                    rating={entry.rating}
                    ariaLabel={`درجة السورة ${entry.text || idx + 1} من 10`}
                    onSelectScore={(nextScore) =>
                      updateSurahEntry(field, entry.id, { score: nextScore })
                    }
                  />
                </div>
              )}
            </div>
        ))}
      </div>
    </div>
  );
};

interface SurahEntriesPlanColumnProps {
  field: ReportSurahListField;
  label: string;
  report: SessionReportData;
  placeholder: string;
  ariaLabel: string;
  isExporting: boolean;
}

const SurahEntriesPlanColumn: React.FC<SurahEntriesPlanColumnProps> = ({
  field,
  label,
  report,
  placeholder,
  ariaLabel,
  isExporting,
}) => {
  const entries = getSurahEntries(report, field);
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    const el = inputRefs.current[targetId];
    if (el) {
      el.focus();
      pendingFocusIdRef.current = null;
    }
  }, [entries]);

  useEffect(() => {
    if (isExporting) return;
    const syncAll = () => {
      for (const entry of entries) {
        syncTextareaHeight(inputRefs.current[entry.id]);
      }
    };
    syncAll();
    const rafId = window.requestAnimationFrame(syncAll);
    let alive = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (alive) syncAll();
      });
    }
    const stopObserving = observeTextareaWidthResize(
      entries.map((entry) => inputRefs.current[entry.id]),
      () => {
        if (alive) syncAll();
      }
    );
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      stopObserving();
    };
  }, [entries, isExporting]);

  const handleAdd = () => {
    const newId = addSurahEntry(field);
    pendingFocusIdRef.current = newId;
  };

  if (isExporting) {
    const filled = entries.filter((e) => e.text.trim().length > 0);
    return (
      <div className="report-inst-row is-plan-row">
        <div className="report-inst-track-cell">
          <span className="report-inst-track-label">{label}</span>
        </div>
        <div className="report-inst-surah-stack">
          {filled.length === 0 ? (
            <div className="report-inst-surah-line">
              <div className="report-inst-surah-main">
                <span className="report-ledger-value is-placeholder">—</span>
              </div>
            </div>
          ) : (
            filled.map((entry, idx) => (
              <div key={entry.id} className="report-inst-surah-line has-idx">
                <span className="report-inst-surah-idx is-plan-num-cell" aria-hidden="true">
                  {toArabicDigits(idx + 1)}
                </span>
                <div className="report-inst-surah-main">
                  <span className="report-ledger-value report-surah-entry-text">
                    {entry.text.trim()}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  const isMulti = entries.length > 1;

  return (
    <div className="report-inst-row is-plan-row is-editable-row">
      <div className="report-inst-track-cell">
        <div className="report-inst-track-head">
          <span className="report-inst-track-label">{label}</span>
          <button
            type="button"
            className="report-inline-add-surah-btn"
            onClick={handleAdd}
            title={`إضافة سورة أخرى في ${label}`}
            data-export-hide="true"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>سورة</span>
          </button>
        </div>
      </div>
      <div className="report-inst-surah-stack">
        {entries.map((entry, idx) => {
          const isMutedNum = !isMulti && entry.text.trim().length === 0;
          return (
            <div key={entry.id} className="report-inst-surah-line has-idx is-editable">
              <span
                className={`report-inst-surah-idx is-plan-num-cell ${isMutedNum ? 'is-muted' : ''}`}
                aria-hidden="true"
              >
                {toArabicDigits(idx + 1)}
              </span>
              <div className="report-inst-surah-main">
                <textarea
                  ref={(node) => {
                    inputRefs.current[entry.id] = node;
                  }}
                  rows={1}
                  className="report-inline-textarea is-surah-row"
                  value={entry.text}
                  onChange={(e) => {
                    updateSurahEntry(field, entry.id, { text: e.target.value });
                    syncTextareaHeight(e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAdd();
                    } else if (e.key === 'Backspace' && entry.text === '' && isMulti) {
                      e.preventDefault();
                      const prev = entries[idx - 1] ?? entries[idx + 1];
                      if (prev) pendingFocusIdRef.current = prev.id;
                      removeSurahEntry(field, entry.id);
                    }
                  }}
                  placeholder={idx === 0 ? placeholder : 'سورة أخرى...'}
                  aria-label={`${ariaLabel} ${isMulti ? idx + 1 : ''}`.trim()}
                />
              </div>
              {isMulti && (
                <div className="report-inst-plan-row-actions" data-export-hide="true">
                  <button
                    type="button"
                    className="report-surah-remove-btn"
                    onClick={() => removeSurahEntry(field, entry.id)}
                    title="حذف هذا السطر"
                    aria-label="حذف هذا السطر"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ReportsProgram: React.FC<ReportsProgramProps> = ({
  isActive = true,
  onOpenMushaf,
  onOpenWhiteboard,
}) => {
  const { setFallbackSurfaceId, setActiveTool } = useAnnotationActions();
  const { draft, history } = useSessionReport();
  const studentsDirectory = useStudentsDirectory();

  const reportSheetRef = useRef<HTMLDivElement>(null);
  const uploadBoardInputRef = useRef<HTMLInputElement>(null);
  const studentInputRef = useRef<HTMLInputElement>(null);
  const statusTimerRef = useRef<number | null>(null);
  const emptyExportArmTimerRef = useRef<number | null>(null);

  const [viewMode, setViewMode] = useState<ReportsWorkspaceMode>(() => {
    if (typeof window === 'undefined') return 'session';
    try {
      const raw = window.localStorage.getItem('talakah_reports_ui_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.viewMode === 'session' || parsed?.viewMode === 'summary') {
          return parsed.viewMode;
        }
      }
    } catch {
      // Ignore storage issues
    }
    return 'session';
  });
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const [showOptionalReadingField, setShowOptionalReadingField] = useState(false);
  const [openMistakeNoteId, setOpenMistakeNoteId] = useState<string | null>(null);
  const [isQuickNotesOpen, setIsQuickNotesOpen] = useState(false);
  const quickNotesMenuRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState<ExportFileFormat | 'preview' | null>(null);
  const [previewPages, setPreviewPages] = useState<string[] | null>(null);
  const [previewIsSession, setPreviewIsSession] = useState(true);
  const [previewZoomStep, setPreviewZoomStep] = useState<0 | 1 | 2 | 3 | 4>(2);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);
  const [exportStatusTone, setExportStatusTone] = useState<'info' | 'warn'>('info');
  const [emptyStudentExportArmed, setEmptyStudentExportArmed] = useState(false);

  useEffect(() => {
    if (!previewPages) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewPages(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewPages]);

  // Summary mode state
  const [summaryStudentName, setSummaryStudentName] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('talakah_reports_ui_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.summaryStudentName === 'string') return parsed.summaryStudentName;
      }
    } catch {
      // Ignore storage issues
    }
    return '';
  });
  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriodKey>(() => {
    if (typeof window === 'undefined') return '30d';
    try {
      const raw = window.localStorage.getItem('talakah_reports_ui_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.summaryPeriod === '7d' || parsed?.summaryPeriod === '30d' || parsed?.summaryPeriod === 'all') {
          return parsed.summaryPeriod;
        }
      }
    } catch {
      // Ignore storage issues
    }
    return '30d';
  });
  const [summaryIncludeDraft, setSummaryIncludeDraft] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const raw = window.localStorage.getItem('talakah_reports_ui_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.summaryIncludeDraft === 'boolean') return parsed.summaryIncludeDraft;
      }
    } catch {
      // Ignore storage issues
    }
    return true;
  });
  const [summaryTeacherNote, setSummaryTeacherNote] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('talakah_reports_ui_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.summaryTeacherNote === 'string') return parsed.summaryTeacherNote;
      }
    } catch {
      // Ignore storage issues
    }
    return '';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'talakah_reports_ui_state_v1',
        JSON.stringify({
          viewMode,
          summaryStudentName,
          summaryPeriod,
          summaryIncludeDraft,
          summaryTeacherNote,
        })
      );
    } catch {
      // Ignore storage issues
    }
  }, [viewMode, summaryStudentName, summaryPeriod, summaryIncludeDraft, summaryTeacherNote]);

  const showStatus = (msg: string, tone: 'info' | 'warn' = 'info', durationMs = 3600) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setExportStatusTone(tone);
    setExportStatusMsg(msg);
    statusTimerRef.current = window.setTimeout(() => {
      setExportStatusMsg(null);
      setExportStatusTone('info');
      statusTimerRef.current = null;
    }, durationMs);
  };

  useEffect(() => {
    if (!isActive) return;
    setFallbackSurfaceId('view:reports');
    setActiveTool('cursor');
  }, [isActive, setFallbackSurfaceId, setActiveTool]);

  useEffect(() => {
    if (draft.studentName.trim() && emptyStudentExportArmed) {
      setEmptyStudentExportArmed(false);
    }
  }, [draft.studentName, emptyStudentExportArmed]);

  useEffect(() => {
    if (!isToolsMenuOpen && !isQuickNotesOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (isToolsMenuOpen && toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
      if (
        isQuickNotesOpen &&
        quickNotesMenuRef.current &&
        !quickNotesMenuRef.current.contains(e.target as Node)
      ) {
        setIsQuickNotesOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsToolsMenuOpen(false);
        setIsQuickNotesOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isToolsMenuOpen, isQuickNotesOpen]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
      if (emptyExportArmTimerRef.current !== null) {
        window.clearTimeout(emptyExportArmTimerRef.current);
      }
    };
  }, []);

  // Unique student list combining directory + report history
  const knownStudentNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    const addName = (raw: string) => {
      const clean = normalizeStudentKey(raw);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      names.push(clean);
    };
    if (draft.studentName) addName(draft.studentName);
    for (const s of studentsDirectory) addName(s.name);
    for (const rep of history) addName(rep.studentName);
    return names;
  }, [draft.studentName, studentsDirectory, history]);

  // Keep summaryStudentName initialized cleanly
  useEffect(() => {
    if (summaryStudentName && knownStudentNames.includes(summaryStudentName)) return;
    if (draft.studentName.trim()) {
      setSummaryStudentName(normalizeStudentKey(draft.studentName));
    } else if (knownStudentNames.length > 0) {
      setSummaryStudentName(knownStudentNames[0]);
    }
  }, [draft.studentName, knownStudentNames, summaryStudentName]);

  const matchedStudentEntry = useMemo(() => {
    const key = normalizeStudentKey(draft.studentName);
    if (!key) return null;
    return studentsDirectory.find((s) => normalizeStudentKey(s.name) === key) ?? null;
  }, [draft.studentName, studentsDirectory]);

  const matchedSummaryStudentEntry = useMemo(() => {
    const key = normalizeStudentKey(summaryStudentName);
    if (!key) return null;
    return studentsDirectory.find((s) => normalizeStudentKey(s.name) === key) ?? null;
  }, [summaryStudentName, studentsDirectory]);

  const sessionTrackSubtitle =
    matchedStudentEntry?.profile.level === 'foundation'
      ? 'متابعة التأسيس والقراءة'
      : 'متابعة القرآن الكريم';

  const summaryTrackSubtitle =
    matchedSummaryStudentEntry?.profile.level === 'foundation'
      ? 'متابعة التأسيس والقراءة'
      : 'متابعة القرآن الكريم';

  const summaryAllReports = useMemo(() => {
    const list: SessionReportData[] = [];
    if (summaryIncludeDraft && hasSubstantiveReportContent(draft)) {
      list.push(draft);
    }
    for (const h of history) {
      if (h.id !== draft.id) list.push(h);
    }
    return list;
  }, [draft, history, summaryIncludeDraft]);

  const aggregatedSummary = useMemo(
    () => buildAggregatedStudentSummary(summaryStudentName, summaryAllReports, summaryPeriod),
    [summaryStudentName, summaryAllReports, summaryPeriod]
  );

  const handleAutoFillStudent = (targetName?: string, overwriteFilled = false) => {
    const cleanName = normalizeStudentKey(targetName ?? draft.studentName);
    const entry = studentsDirectory.find((s) => normalizeStudentKey(s.name) === cleanName);
    const result = applyStudentContextToReport(cleanName, {
      overwriteFilled,
      seed: entry
        ? {
            tajweedTopicId: entry.profile.tajweed.topicId,
            readingUnitId: entry.profile.reading.unitId,
            whiteboardNextAssignment: entry.profile.whiteboard.nextAssignment,
            goal: entry.profile.goal,
          }
        : undefined,
    });
    showStatus(result.message);
  };

  const buildReportRenderOptions = (element: HTMLElement) => ({
    element,
    backgroundHex: '#FFFFFF',
    runningHeader: undefined,
    perPageFooter:
      viewMode === 'session'
        ? {
            brandText: 'حَقَّ تِلَاوَتِهِ',
            showPageNumbers: true,
          }
        : undefined,
    skipFirstPageFooter: viewMode === 'session',
  });

  const handlePreviewPages = async () => {
    const sheetEl = reportSheetRef.current;
    if (!sheetEl || isExporting) return;

    setIsExporting('preview');
    setExportStatusMsg(null);
    setExportStatusTone('info');
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const { renderReportPreviewPages } = await import('../annotation/pdfExport');
      const pages = await renderReportPreviewPages(buildReportRenderOptions(sheetEl));
      setPreviewIsSession(viewMode === 'session');
      setPreviewZoomStep(2);
      setPreviewPages(pages);
    } catch (err) {
      console.error('[ReportsProgram] Report preview failed:', err);
      showStatus('تعذّر تجهيز معاينة الصفحات حالياً، يرجى المحاولة مرة أخرى.', 'warn');
    } finally {
      setIsExporting(null);
    }
  };

  const handleExport = async (format: ExportFileFormat) => {
    const sheetEl = reportSheetRef.current;
    if (!sheetEl || isExporting) return;

    if (viewMode === 'session' && !draft.studentName.trim() && !emptyStudentExportArmed) {
      setEmptyStudentExportArmed(true);
      if (emptyExportArmTimerRef.current !== null) {
        window.clearTimeout(emptyExportArmTimerRef.current);
      }
      emptyExportArmTimerRef.current = window.setTimeout(() => {
        setEmptyStudentExportArmed(false);
        emptyExportArmTimerRef.current = null;
      }, 5000);
      studentInputRef.current?.focus();
      studentInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showStatus(
        'لم تكتب اسم الطالب بعد — اكتبه الآن، أو اضغط زر التنزيل مرة أخرى للتصدير بدونه.',
        'warn',
        5000
      );
      return;
    }

    setEmptyStudentExportArmed(false);
    if (emptyExportArmTimerRef.current !== null) {
      window.clearTimeout(emptyExportArmTimerRef.current);
      emptyExportArmTimerRef.current = null;
    }

    setIsExporting(format);
    setExportStatusMsg(null);
    setExportStatusTone('info');
    try {
      // Wait for React to swap inline inputs/controls into pure static print markup
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const targetName =
        viewMode === 'summary' ? summaryStudentName : draft.studentName;
      const targetDate =
        viewMode === 'summary'
          ? new Date().toISOString().slice(0, 10)
          : draft.sessionDate;
      const filename = buildReportFilename(
        targetName,
        targetDate,
        format,
        viewMode === 'summary'
      );
      const { exportReportElementToFile } = await import('../annotation/pdfExport');
      await exportReportElementToFile({
        ...buildReportRenderOptions(sheetEl),
        filename,
        format,
      });
      let autoSaved = false;
      if (viewMode === 'session' && hasSubstantiveReportContent(draft)) {
        autoSaved = saveCurrentReportToHistory().saved;
      }
      showStatus(
        format === 'pdf'
          ? autoSaved
            ? 'تم تنزيل التقرير PDF وحفظ نسخة منه في السجل تلقائياً'
            : 'تم تنزيل التقرير بصيغة PDF بنجاح'
          : autoSaved
          ? 'تم حفظ التقرير كصورة PNG وحفظ نسخة منه في السجل تلقائياً'
          : 'تم حفظ التقرير كصورة PNG بنجاح'
      );
    } catch (err) {
      console.error('[ReportsProgram] Report export failed:', err);
      showStatus('تعذّر تصدير التقرير حالياً، يرجى المحاولة مرة أخرى.', 'warn');
    } finally {
      setIsExporting(null);
    }
  };

  const handleCopyWhatsApp = async () => {
    const text =
      viewMode === 'summary'
        ? aggregatedSummary && aggregatedSummary.totalSessions > 0
          ? buildSummaryWhatsAppText(aggregatedSummary, summaryPeriod, summaryTeacherNote)
          : ''
        : buildSessionWhatsAppText(draft);

    if (!text.trim()) {
      showStatus('لا توجد بيانات كافية لنسخ الملخص بعد.');
      return;
    }

    const ok = await copyTextToClipboard(text);
    showStatus(
      ok
        ? 'تم نسخ ملخص التقرير الجاهز للإرسال عبر واتساب'
        : 'تعذّر النسخ التلقائي — يمكنك استخدام تصدير PDF أو PNG.'
    );
  };

  const handleUploadBoardImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file);
      const baseTitle = file.name.replace(/\.[^.]+$/, '').trim() || 'صورة شرح مرفقة';
      addWhiteboardAttachment({
        title: baseTitle,
        imageDataUrl: compressed.imageDataUrl,
        imageAspectRatio: compressed.aspectRatio,
      });
      showStatus('تم إرفاق صورة الشرح بالتقرير بنجاح');
    } catch (err) {
      console.error('[ReportsProgram] Image upload failed:', err);
      showStatus('تعذّرت إضافة الصورة، تأكد من اختيار ملف صورة صالح.');
    }
  };

  const handleJumpToMushafAyah = (pageNum: number, surahId: number, ayahNum: number) => {
    requestJumpToMushafAyah(pageNum, surahId, ayahNum);
    onOpenMushaf();
  };

  const handleAppendTeacherNote = (note: string) => {
    const current = draft.teacherNote.trim();
    if (current.includes(note)) return;
    updateReportDraft({
      teacherNote: current ? `${current}\n${note}` : note,
    });
  };

  const handleApplyMistakeQuickNote = (mistakeId: string, currentNote: string, phrase: string) => {
    const trimmed = currentNote.trim();
    if (trimmed.includes(phrase)) return;
    updateCapturedMistake(mistakeId, {
      note: trimmed ? `${trimmed} · ${phrase}` : phrase,
    });
  };

  const surahMistakeGroups = useMemo(
    () => groupMistakesBySurah(draft.mistakes),
    [draft.mistakes]
  );

  const readingFoundationValue = draft.readingLesson.trim();
  const hasWhiteboardAttachments = draft.whiteboardAttachments.length > 0;
  const sessionHasTeacher = Boolean(draft.teacherName.trim());
  const summaryTeacherName = aggregatedSummary?.latestTeacherName || draft.teacherName.trim();
  const summaryHasTeacher = Boolean(summaryTeacherName);

  return (
    <main id="reports-program-shell" className="reports-shell" dir="rtl" aria-label="تقارير الحصص والمتابعة">
      {/* Compact Top Action Bar */}
      <header className="reports-topbar">
        <div className="reports-topbar-start">
          <div className="reports-topbar-title-group">
            <div className="reports-topbar-icon" aria-hidden="true">
              <ClipboardCheck className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div>
              <h2 className="reports-topbar-title">تقارير المتابعة القرآنية</h2>
            </div>
          </div>

          <div className="reports-mode-switcher" role="tablist" aria-label="نوع التقرير">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'session'}
              className={`reports-mode-tab ${viewMode === 'session' ? 'is-active' : ''}`}
              onClick={() => setViewMode('session')}
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>الحصة</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'summary'}
              className={`reports-mode-tab ${viewMode === 'summary' ? 'is-active' : ''}`}
              onClick={() => setViewMode('summary')}
            >
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
              <span>المجمّع</span>
            </button>
          </div>
        </div>

        <div className="reports-topbar-actions">
          {viewMode === 'session' ? (
            <>
              {studentsDirectory.length > 0 && (
                <select
                  className="report-topbar-student-select"
                  aria-label="اختيار سريع لطالب"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleAutoFillStudent(e.target.value, false);
                  }}
                >
                  <option value="">اختيار طالب...</option>
                  {studentsDirectory.map((stu) => (
                    <option key={stu.key} value={stu.name}>
                      {stu.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className="report-action-btn is-quiet"
                onClick={() => {
                  const res = saveCurrentReportToHistory();
                  showStatus(res.message, res.saved ? 'info' : 'warn');
                }}
                title="حفظ نسخة في سجل التقارير"
              >
                <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                <span>حفظ</span>
              </button>

              <button
                type="button"
                className="report-action-btn is-quiet"
                onClick={() => {
                  archiveAndStartNewReport();
                  showStatus('تم حفظ التقرير في السجل وفتح مسودة حصة جديدة');
                }}
                title="حفظ التقرير الحالي وبدء تقرير جديد"
              >
                <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                <span>جديد</span>
              </button>

              <button
                type="button"
                className="report-action-btn is-whatsapp"
                onClick={() => void handleCopyWhatsApp()}
                title="نسخ ملخص منسق جاهز للإرسال الفوري في واتساب"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>واتساب</span>
              </button>

              <div className="report-tools-menu-wrap" ref={toolsMenuRef}>
                <button
                  type="button"
                  className={`report-action-btn is-quiet ${isToolsMenuOpen ? 'is-menu-open' : ''}`}
                  onClick={() => setIsToolsMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isToolsMenuOpen}
                  title="أدوات إضافية للتقرير"
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                  <span>أدوات</span>
                </button>

                {isToolsMenuOpen && (
                  <div className="report-tools-popover" role="menu" aria-label="أدوات التقرير">
                    <button
                      type="button"
                      role="menuitem"
                      className="report-tools-item"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        onOpenMushaf();
                      }}
                    >
                      <BookOpen className="w-4 h-4" aria-hidden="true" />
                      <span>فتح المصحف لالتقاط آية</span>
                    </button>

                    {draft.studentName.trim() && (
                      <button
                        type="button"
                        role="menuitem"
                        className="report-tools-item"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleAutoFillStudent(draft.studentName, false);
                        }}
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>سحب خطة آخر حصة</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      className={`report-tools-item ${
                        showOptionalReadingField || readingFoundationValue.length > 0 ? 'is-checked' : ''
                      }`}
                      onClick={() => {
                        setShowOptionalReadingField((prev) => !prev);
                        setIsToolsMenuOpen(false);
                      }}
                    >
                      <Layers className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {showOptionalReadingField || readingFoundationValue.length > 0
                          ? 'إخفاء خانة التأسيس القرائي'
                          : 'إضافة خانة التأسيس القرائي'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="report-tools-item"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        uploadBoardInputRef.current?.click();
                      }}
                    >
                      <ImagePlus className="w-4 h-4" aria-hidden="true" />
                      <span>إرفاق صورة شرح</span>
                    </button>

                    {onOpenWhiteboard && (
                      <button
                        type="button"
                        role="menuitem"
                        className="report-tools-item"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          onOpenWhiteboard();
                        }}
                      >
                        <PenTool className="w-4 h-4" aria-hidden="true" />
                        <span>فتح السبورة التفاعلية</span>
                      </button>
                    )}

                    {history.length > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        className="report-tools-item"
                        onClick={() => {
                          setIsHistoryOpen((prev) => !prev);
                          setIsToolsMenuOpen(false);
                        }}
                      >
                        <History className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {isHistoryOpen
                            ? 'إخفاء السجل المحفوظ'
                            : `السجل المحفوظ (${toArabicDigits(history.length)})`}
                        </span>
                      </button>
                    )}

                    <div className="report-tools-divider" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      className="report-tools-item"
                      disabled={isExporting !== null}
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        void handleExport('png');
                      }}
                    >
                      <FileImage className="w-4 h-4" aria-hidden="true" />
                      <span>حفظ كصورة PNG</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="report-action-btn"
                disabled={isExporting !== null}
                onClick={() => void handlePreviewPages()}
                title="معاينة تقسيم صفحات التقرير كما ستظهر تماماً في ملف PDF"
              >
                {isExporting === 'preview' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isExporting === 'preview' ? 'جارٍ المعاينة...' : 'معاينة الصفحات'}</span>
              </button>

              <button
                type="button"
                className="report-action-btn is-primary"
                disabled={isExporting !== null}
                onClick={() => void handleExport('pdf')}
                title="تنزيل التقرير كملف PDF جاهز للإرسال لولي الأمر"
              >
                {isExporting === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isExporting === 'pdf' ? 'جارٍ التجهيز...' : 'تنزيل PDF'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="report-action-btn is-whatsapp"
                onClick={() => void handleCopyWhatsApp()}
                title="نسخ ملخص منسق جاهز للإرسال الفوري في واتساب"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>نسخ للواتساب</span>
              </button>

              <button
                type="button"
                className="report-action-btn"
                disabled={isExporting !== null}
                onClick={() => void handleExport('png')}
                title="حفظ التقرير كصورة PNG"
              >
                {isExporting === 'png' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileImage className="w-4 h-4" aria-hidden="true" />
                )}
                <span>صورة PNG</span>
              </button>

              <button
                type="button"
                className="report-action-btn"
                disabled={isExporting !== null}
                onClick={() => void handlePreviewPages()}
                title="معاينة تقسيم صفحات التقرير كما ستظهر تماماً في ملف PDF"
              >
                {isExporting === 'preview' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isExporting === 'preview' ? 'جارٍ المعاينة...' : 'معاينة الصفحات'}</span>
              </button>

              <button
                type="button"
                className="report-action-btn is-primary"
                disabled={isExporting !== null}
                onClick={() => void handleExport('pdf')}
                title="تنزيل التقرير كملف PDF جاهز للإرسال لولي الأمر"
              >
                {isExporting === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isExporting === 'pdf' ? 'جارٍ التجهيز...' : 'تنزيل التقرير PDF'}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {exportStatusMsg && (
        <div
          className={`reports-status-banner ${exportStatusTone === 'warn' ? 'is-warn' : ''}`}
          role="status"
          aria-live="polite"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{exportStatusMsg}</span>
        </div>
      )}

      {viewMode === 'session' ? (
        /* ==============================================================
           SESSION REPORT MODE (Full-Width Direct Inline-Editable A4 Canvas)
           ============================================================== */
        <div className="reports-canvas-layout">
          {/* Hidden file input for attaching explanation images */}
          <input
            ref={uploadBoardInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleUploadBoardImage(e)}
          />

          {/* Collapsible History Drawer (toggled from Tools menu) */}
          {isHistoryOpen && history.length > 0 && (
            <div className="report-canvas-history-drawer" aria-label="التقارير المحفوظة">
              <div className="report-history-drawer-head">
                <span>التقارير المحفوظة ({toArabicDigits(history.length)})</span>
                <button
                  type="button"
                  className="report-inline-text-btn"
                  onClick={() => setIsHistoryOpen(false)}
                >
                  إغلاق
                </button>
              </div>
              <div className="reports-history-list">
                {history.map((item) => (
                  <div key={item.id} className="reports-history-item">
                    <button
                      type="button"
                      className="reports-history-load-btn"
                      onClick={() => {
                        loadReportFromHistory(item.id);
                        setIsHistoryOpen(false);
                        showStatus(
                          `تم فتح تقرير «${item.studentName.trim() || 'الطالب'}» من السجل`
                        );
                      }}
                    >
                      <strong>{item.studentName.trim() || 'تقرير بدون اسم طالب'}</strong>
                      <span>
                        {item.surahSummary.trim() || item.newHifzToday.split('\n')[0]?.trim() || 'بدون تفاصيل'} ·{' '}
                        {formatArabicReportDate(item.sessionDate)} ·{' '}
                        {toArabicDigits(item.mistakes.length)} مواضع
                      </span>
                    </button>
                    <button
                      type="button"
                      className="reports-icon-mini-btn is-danger"
                      onClick={() => deleteReportFromHistory(item.id)}
                      title="حذف من السجل"
                      aria-label="حذف التقرير من السجل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Datalist for student autocomplete inside the sheet */}
          <datalist id="reports-student-names-list">
            {knownStudentNames.map((stuName) => (
              <option key={stuName} value={stuName} />
            ))}
          </datalist>

          {/* Centered Full-Width Print-Ready A4 Direct-Edit Canvas */}
          <div className="reports-a4-scroll-wrap is-canvas-centered">
            <div
              ref={reportSheetRef}
              className={`report-sheet-paper is-direct-edit is-institutional-sheet ${isExporting ? 'is-exporting' : ''}`}
            >
              {/* Full-Page Editorial Royal Cobalt Cover Page (Page 1) */}
              <header className="report-sheet-header is-cover-header" data-report-block="true">
                <div className="report-sheet-masthead is-hero-student is-full-cover">
                  <ReportMastheadWatermarks tone="ice" />

                  <div className="report-cover-top">
                    <SafaraTypographyLogo
                      size="lg"
                      showTagline={false}
                      interactive={false}
                      className="report-masthead-brand-logo"
                      instanceId="safara-report-session-logo"
                    />
                  </div>

                  <div className="report-cover-center">
                    <div className="report-hero-focus-title is-cover-title">
                      <h1 className="report-sheet-masthead-motto">تقرير الحصة</h1>
                      <ReportGoldSlantedLines tone="ice" />
                    </div>

                    <div className="report-cover-identity-card">
                      {(() => {
                        const stuLen = (draft.studentName.trim() || 'اسم الطالب').length;
                        const stuSizeClass =
                          stuLen > 34 ? 'is-name-xs' : stuLen > 24 ? 'is-name-sm' : '';
                        return (
                          <>
                            <span className="report-cover-field-label">الطالب</span>
                            <h2 className={`report-hero-student-name is-inline-edit-row is-cover-student ${stuSizeClass}`}>
                              {isExporting ? (
                                <span>{draft.studentName.trim() || 'اسم الطالب'}</span>
                              ) : (
                                <input
                                  ref={studentInputRef}
                                  type="text"
                                  className={`report-hero-inline-input is-cover-input ${stuSizeClass}`}
                                  list="reports-student-names-list"
                                  value={draft.studentName}
                                  onChange={(e) => updateReportDraft({ studentName: e.target.value })}
                                  placeholder="اكتب اسم الطالب"
                                  aria-label="اسم الطالب"
                                  size={Math.max(12, Math.min(34, (draft.studentName || 'اكتب اسم الطالب').length + 2))}
                                />
                              )}
                            </h2>
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="report-cover-bottom">
                    {(() => {
                      const teaLen = (draft.teacherName.trim() || 'اسم المعلم').length;
                      const teaSizeClass = teaLen > 30 ? 'is-meta-sm' : '';
                      const showTeacherInCover = !isExporting || sessionHasTeacher;
                      return (
                        <div className={`report-cover-meta-bar ${showTeacherInCover ? '' : 'is-date-only'}`}>
                          {showTeacherInCover && (
                            <div className="report-cover-meta-cell is-teacher-cell">
                              <span className="report-cover-meta-label">المعلم</span>
                              <div className={`report-cover-meta-val ${teaSizeClass}`}>
                                {isExporting ? (
                                  <span>{draft.teacherName.trim()}</span>
                                ) : (
                                  <input
                                    type="text"
                                    className={`report-hero-inline-input is-meta is-cover-meta-input ${teaSizeClass}`}
                                    value={draft.teacherName}
                                    onChange={(e) => updateReportDraft({ teacherName: e.target.value })}
                                    placeholder="اسم المعلم (اختياري)"
                                    aria-label="اسم المعلم"
                                    size={Math.max(12, Math.min(30, (draft.teacherName || 'اسم المعلم (اختياري)').length + 2))}
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {showTeacherInCover && (
                            <span className="report-cover-meta-sep" aria-hidden="true" />
                          )}

                          <div
                            className={`report-cover-meta-cell is-date-cell ${isExporting ? '' : 'is-editable'}`}
                            title={isExporting ? undefined : 'انقر لتغيير تاريخ الحصة'}
                          >
                            <span className="report-cover-meta-label">تاريخ الحصة</span>
                            <span className="report-cover-meta-val">
                              {formatArabicReportDate(draft.sessionDate)}
                            </span>
                            {!isExporting && (
                              <input
                                type="date"
                                className="report-date-overlay-input"
                                aria-label="تغيير تاريخ الحصة"
                                value={draft.sessionDate}
                                onChange={(e) => updateReportDraft({ sessionDate: e.target.value })}
                                data-export-hide="true"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="report-cover-footer">
                      <span>منصة حَقَّ تِلَاوَتِهِ لتعليم القرآن الكريم</span>
                    </div>
                  </div>
                </div>
              </header>

              <div className="report-sheet-body" data-report-page-break-before="true">
                {(() => {
                  const exportingNow = Boolean(isExporting);
                  const filledNewHifz = getSurahEntries(draft, 'newHifzToday').filter(
                    (e) => e.text.trim().length > 0
                  );
                  const filledReview = getSurahEntries(draft, 'reviewToday').filter(
                    (e) => e.text.trim().length > 0
                  );
                  const hasNewHifzToday = filledNewHifz.length > 0;
                  const hasReviewToday = filledReview.length > 0;
                  const hasTajweedToday = draft.tajweedLesson.trim().length > 0;
                  const hasIslamicToday = draft.islamicLesson.trim().length > 0;
                  const hasReadingToday = readingFoundationValue.length > 0;

                  const hasNextHifz = getSurahEntries(draft, 'nextHifz').some(
                    (e) => e.text.trim().length > 0
                  );
                  const hasNextReview = getSurahEntries(draft, 'nextReview').some(
                    (e) => e.text.trim().length > 0
                  );
                  const hasTeacherNote = draft.teacherNote.trim().length > 0;

                  // Section 1 visibility (Unified Institutional Performance Table)
                  const hasQuranToday = hasNewHifzToday || hasReviewToday;
                  const hasLessonsToday = hasTajweedToday || hasIslamicToday || hasReadingToday;
                  const hasSec2Export = hasNextHifz || hasNextReview || hasTeacherNote;
                  const hasOtherContentForSec1 =
                    hasSec2Export || draft.mistakes.length > 0 || hasWhiteboardAttachments;
                  const showSec1 =
                    !exportingNow || hasQuranToday || hasLessonsToday || !hasOtherContentForSec1;
                  const sec1FallbackEmpty = exportingNow && !hasQuranToday && !hasLessonsToday;

                  const showSec1Hifz = !exportingNow || hasNewHifzToday || sec1FallbackEmpty;
                  const showSec1Review = !exportingNow || hasReviewToday || sec1FallbackEmpty;
                  const showSec1Tajweed = !exportingNow || hasTajweedToday;
                  const showSec1Islamic = !exportingNow || hasIslamicToday;
                  const showSec1Reading = exportingNow
                    ? hasReadingToday
                    : showOptionalReadingField || hasReadingToday;

                  const anyFilledSurahHasScore = [...filledNewHifz, ...filledReview].some(
                    (e) => typeof e.score === 'number' || Boolean(e.rating)
                  );
                  const hasQuranRowsVisible = showSec1Hifz || showSec1Review;
                  const showEvalCol =
                    hasQuranRowsVisible && (!exportingNow || anyFilledSurahHasScore);

                  // Section 2 visibility (Structured Next-Session Plan)
                  const showSec2NextHifz = !exportingNow || hasNextHifz;
                  const showSec2NextReview = !exportingNow || hasNextReview;
                  const showSec2PlanBox = showSec2NextHifz || showSec2NextReview;
                  const showSec2 = !exportingNow || showSec2PlanBox;

                  // Independent Teacher Memo Section visibility
                  const showSecMemo = !exportingNow || hasTeacherNote;

                  // Section 3 visibility (Visual Ayah Mistakes)
                  const hasMistakes = draft.mistakes.length > 0;
                  const teacherNoteLines = draft.teacherNote
                    .split(/\r?\n/)
                    .map((line) => line.replace(/^\s*[•\-*▪▫·]+\s*/, '').trim())
                    .filter((line) => line.length > 0);

                  // Dynamic sequential editorial chapter numbers (٠١, ٠٢, ٠٣, ٠٤, ٠٥)
                  let chapterCounter = 0;
                  const nextChapterNum = () => {
                    chapterCounter += 1;
                    return toArabicDigits(String(chapterCounter).padStart(2, '0'));
                  };
                  const sec2Num = showSec2 ? nextChapterNum() : '';
                  const sec1Num = showSec1 ? nextChapterNum() : '';
                  const secMistakesNum = hasMistakes ? nextChapterNum() : '';
                  const secBoardNum = hasWhiteboardAttachments ? nextChapterNum() : '';

                  return (
                    <>
                      {/* Section 1: Next-Session Plan — Focal Elevated Action Card */}
                      {showSec2 && (
                        <section className="report-sheet-section is-inst-section">
                          <div
                            className="report-inst-chap-head"
                            data-report-block="true"
                            data-report-keep-next="true"
                          >
                            <div className="report-inst-chap-head-main">
                              <span className="report-inst-chap-num" aria-hidden="true">
                                {sec2Num}
                              </span>
                              <h3 className="report-inst-chap-title">المطلوب للحصة القادمة</h3>
                            </div>
                          </div>

                          {showSec2PlanBox && (() => {
                            const planColCount =
                              (showSec2NextHifz ? 1 : 0) + (showSec2NextReview ? 1 : 0);
                            return (
                              <div
                                className="report-inst-table is-plan-card is-plan-grid-card"
                                role="region"
                                aria-label="خطة الحصة القادمة"
                                data-report-block="true"
                              >
                                <div className={`report-inst-plan-grid is-cols-${planColCount}`}>
                                  {showSec2NextHifz && (
                                    <div className="report-inst-plan-col">
                                      <SurahEntriesPlanColumn
                                        field="nextHifz"
                                        label="الحفظ الجديد"
                                        report={draft}
                                        placeholder="اكتب الحفظ المطلوب..."
                                        ariaLabel="الحفظ الجديد المطلوب للحصة القادمة"
                                        isExporting={exportingNow}
                                      />
                                    </div>
                                  )}

                                  {showSec2NextReview && (
                                    <div className="report-inst-plan-col">
                                      <SurahEntriesPlanColumn
                                        field="nextReview"
                                        label="المراجعة"
                                        report={draft}
                                        placeholder="اكتب المراجعة المطلوبة..."
                                        ariaLabel="المراجعة المطلوبة للحصة القادمة"
                                        isExporting={exportingNow}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </section>
                      )}

                      {/* Section 2: Session Accomplishments — Frosted Ice-Glass Card + Twin Lesson Cards */}
                      {showSec1 && (() => {
                        const visibleLessonCols = [
                          showSec1Tajweed ? 'tajweed' : null,
                          showSec1Islamic ? 'islamic' : null,
                          showSec1Reading ? 'reading' : null,
                        ].filter(Boolean) as Array<'tajweed' | 'islamic' | 'reading'>;
                        return (
                          <section className="report-sheet-section is-inst-section">
                            <div
                              className="report-inst-chap-head"
                              data-report-block="true"
                              data-report-keep-next="true"
                            >
                              <div className="report-inst-chap-head-main">
                                <span className="report-inst-chap-num" aria-hidden="true">
                                  {sec1Num}
                                </span>
                                <h3 className="report-inst-chap-title">ما تم إنجازه في الحصة</h3>
                              </div>
                            </div>

                            {(showSec1Hifz || showSec1Review) && (
                              <div
                                className="report-inst-sec1-stack"
                                role="region"
                                aria-label="جدول إنجاز الحصة"
                              >
                                {showSec1Hifz && (
                                  <div
                                    className={`report-inst-table is-solo-card ${
                                      showEvalCol ? 'has-eval-col' : 'is-no-eval-col'
                                    }`}
                                    data-report-block="true"
                                  >
                                    <SurahEntriesTableRow
                                      field="newHifzToday"
                                      label="الحفظ الجديد"
                                      report={draft}
                                      placeholder="اكتب السورة والآيات..."
                                      ariaLabel="الحفظ الجديد اليوم"
                                      isExporting={exportingNow}
                                      showEvalCol={showEvalCol}
                                    />
                                  </div>
                                )}

                                {showSec1Review && (
                                  <div
                                    className={`report-inst-table is-solo-card ${
                                      showEvalCol ? 'has-eval-col' : 'is-no-eval-col'
                                    }`}
                                    data-report-block="true"
                                  >
                                    <SurahEntriesTableRow
                                      field="reviewToday"
                                      label="المراجعة"
                                      report={draft}
                                      placeholder="اكتب السورة والآيات..."
                                      ariaLabel="المراجعة اليوم"
                                      isExporting={exportingNow}
                                      showEvalCol={showEvalCol}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            {visibleLessonCols.length > 0 && (
                              <div
                                className="report-inst-table is-lessons-grid-card"
                                data-report-block="true"
                              >
                                <div
                                  className={`report-inst-lessons-grid is-cols-${visibleLessonCols.length}`}
                                >
                                  {showSec1Tajweed && (
                                    <div
                                      className={`report-inst-lesson-col ${
                                        exportingNow ? '' : 'is-editable-row'
                                      }`}
                                    >
                                      <div className="report-inst-lesson-col-head">
                                        <span className="report-inst-track-label">التجويد</span>
                                      </div>
                                      <div className="report-inst-lesson-col-body">
                                        <AutoGrowSheetTextarea
                                          value={draft.tajweedLesson}
                                          onChange={(val) => updateReportDraft({ tajweedLesson: val })}
                                          placeholder="اكتب درس التجويد..."
                                          ariaLabel="درس التجويد"
                                          isExporting={exportingNow}
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {showSec1Islamic && (
                                    <div
                                      className={`report-inst-lesson-col ${
                                        exportingNow ? '' : 'is-editable-row'
                                      }`}
                                    >
                                      <div className="report-inst-lesson-col-head">
                                        <span className="report-inst-track-label">
                                          التربية الإسلامية
                                        </span>
                                      </div>
                                      <div className="report-inst-lesson-col-body">
                                        <AutoGrowSheetTextarea
                                          value={draft.islamicLesson}
                                          onChange={(val) => updateReportDraft({ islamicLesson: val })}
                                          placeholder="اكتب درس التربية الإسلامية..."
                                          ariaLabel="التربية الإسلامية"
                                          isExporting={exportingNow}
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {showSec1Reading && (
                                    <div
                                      className={`report-inst-lesson-col ${
                                        exportingNow ? '' : 'is-editable-row'
                                      }`}
                                    >
                                      <div className="report-inst-lesson-col-head is-with-tools">
                                        <span className="report-inst-track-label">
                                          التأسيس القرائي
                                        </span>
                                        {!isExporting && (
                                          <div
                                            className="report-inst-track-tools"
                                            data-export-hide="true"
                                          >
                                            <select
                                              className="report-inline-mini-select"
                                              aria-label="اختيار سريع لوحدة القراءة"
                                              value=""
                                              onChange={(e) => {
                                                if (e.target.value) {
                                                  updateReportDraft({ readingLesson: e.target.value });
                                                }
                                              }}
                                            >
                                              <option value="">+ وحدة</option>
                                              {READING_UNITS.map((u) => (
                                                <option key={u.id} value={u.title}>
                                                  {u.title}
                                                </option>
                                              ))}
                                            </select>
                                            <button
                                              type="button"
                                              className="report-inline-text-btn is-danger"
                                              onClick={() => {
                                                updateReportDraft({ readingLesson: '' });
                                                setShowOptionalReadingField(false);
                                              }}
                                            >
                                              إزالة
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                      <div className="report-inst-lesson-col-body">
                                        <AutoGrowSheetTextarea
                                          value={draft.readingLesson}
                                          onChange={(val) => updateReportDraft({ readingLesson: val })}
                                          placeholder="اكتب درس التأسيس القرائي..."
                                          ariaLabel="التأسيس القرائي"
                                          isExporting={exportingNow}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </section>
                        );
                      })()}

                      {/* Teacher Guidance & Notes — Quiet Editorial Sub-Heading + Open Margin-Rule Letter */}
                      {showSecMemo && (
                        <section
                          className={`report-sheet-section is-inst-section is-inst-memo-section ${
                            isQuickNotesOpen ? 'is-menu-open' : ''
                          }`}
                        >
                          <div className="report-inst-memo-card">
                            <div
                              className="report-inst-memo-card-head"
                              data-report-block="true"
                              data-report-keep-next="true"
                            >
                              <div className="report-inst-memo-card-head-title-group">
                                <span className="report-inst-memo-head-icon" aria-hidden="true">
                                  <MessageSquareQuote size={14} strokeWidth={2.2} />
                                </span>
                                <h4 className="report-inst-memo-card-title">توجيه وملاحظات المعلم</h4>
                              </div>
                              {!isExporting && (
                                <div className="report-inst-memo-toolbar" data-export-hide="true">
                                  <button
                                    type="button"
                                    className="report-quick-notes-btn"
                                    title="إضافة نقطة توجيهية جديدة"
                                    onClick={() => {
                                      const current = draft.teacherNote;
                                      updateReportDraft({
                                        teacherNote: current.length > 0 ? `${current}\n` : '\n',
                                      });
                                    }}
                                  >
                                    + نقطة
                                  </button>
                                  <div className="report-quick-notes-wrap" ref={quickNotesMenuRef}>
                                    <button
                                      type="button"
                                      className={`report-quick-notes-btn ${isQuickNotesOpen ? 'is-open' : ''}`}
                                      aria-expanded={isQuickNotesOpen}
                                      aria-haspopup="menu"
                                      onClick={() => setIsQuickNotesOpen((prev) => !prev)}
                                    >
                                      جمل جاهزة
                                    </button>
                                    {isQuickNotesOpen && (
                                      <div
                                        className="report-quick-notes-popover"
                                        role="menu"
                                        aria-label="جمل توجيهية جاهزة"
                                      >
                                        {QUICK_TEACHER_NOTES.map((phrase) => (
                                          <button
                                            key={phrase}
                                            type="button"
                                            role="menuitem"
                                            className="report-quick-notes-item"
                                            onClick={() => handleAppendTeacherNote(phrase)}
                                          >
                                            + {phrase}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="report-inst-memo-body" data-report-block="true">
                              {exportingNow ? (
                                teacherNoteLines.length > 0 ? (
                                  <ol className="report-inst-memo-bullets">
                                    {teacherNoteLines.map((line, lineIdx) => (
                                      <li key={lineIdx} className="report-inst-memo-bullet-item">
                                        <span className="report-inst-memo-num" aria-hidden="true">
                                          {toArabicDigits(lineIdx + 1)}
                                        </span>
                                        <span className="report-inst-memo-bullet-text">{line}</span>
                                      </li>
                                    ))}
                                  </ol>
                                ) : (
                                  <p className="report-ledger-value is-placeholder">—</p>
                                )
                              ) : (
                                <TeacherNotesBulletEditor
                                  value={draft.teacherNote}
                                  onChange={(val) => updateReportDraft({ teacherNote: val })}
                                  ariaLabel="ملاحظات المعلم"
                                />
                              )}
                            </div>
                          </div>
                        </section>
                      )}

                      {/* Section 4 (Page 2 when present): Visual Ayah Mistakes — Sky-Blue Surah Banner + Individual Royal-Blue Ayah Cards */}
                      {!hasMistakes ? (
                        exportingNow ? null : (
                          <div className="report-inst-empty-mistakes-bar" data-export-hide="true">
                            <span className="report-inst-empty-mistakes-text">
                              لا توجد مواضع أخطاء مسجّلة من المصحف خلال هذه الحصة
                            </span>
                            <button
                              type="button"
                              className="report-inline-text-btn"
                              onClick={onOpenMushaf}
                            >
                              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>+ التقاط آية من المصحف</span>
                            </button>
                          </div>
                        )
                      ) : (
                        <>
                          <section
                            className="report-sheet-section is-featured-mistakes is-inst-section"
                            data-report-page-break-before={
                              showSec1 || showSec2 || showSecMemo ? 'true' : undefined
                            }
                          >
                            <div
                              className="report-inst-chap-head is-with-meta"
                              data-report-block="true"
                              data-report-keep-next="true"
                            >
                              <div className="report-inst-chap-head-main">
                                <span className="report-inst-chap-num" aria-hidden="true">
                                  {secMistakesNum}
                                </span>
                                <h3 className="report-inst-chap-title">مواضع تحتاج إلى تركيز ومراجعة</h3>
                              </div>
                              {!isExporting && (
                                <div className="report-inst-chap-submeta" data-export-hide="true">
                                  <span className="report-sheet-count-inline">
                                    {formatArabicCountLabel(draft.mistakes.length, 'موضع واحد', 'موضعان', 'مواضع')}
                                    {surahMistakeGroups.length > 1
                                      ? ` · ${formatArabicCountLabel(surahMistakeGroups.length, 'سورة', 'سورتين', 'سور')}`
                                      : ''}
                                  </span>
                                  <span className="report-section-meta-actions">
                                    <span className="report-section-meta-sep" aria-hidden="true">·</span>
                                    <button
                                      type="button"
                                      className="report-inline-text-btn"
                                      onClick={onOpenMushaf}
                                      title="الانتقال للمصحف لالتقاط آية"
                                    >
                                      + من المصحف
                                    </button>
                                    <button
                                      type="button"
                                      className="report-inline-text-btn is-danger"
                                      onClick={clearReportMistakes}
                                      title="حذف جميع الآيات الملتقطة من هذا التقرير"
                                    >
                                      تفريغ
                                    </button>
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="report-sheet-surah-groups">
                              {surahMistakeGroups.map((group, groupIdx) => (
                                <div key={group.surahId} className="report-inst-surah-cluster">
                                  <div
                                    className="report-inst-surah-banner"
                                    data-report-block="true"
                                    data-report-keep-next="true"
                                  >
                                    <span className="report-inst-surah-banner-title">
                                      سورة {group.surahName}
                                    </span>
                                    {!isExporting && (
                                      <div
                                        className="report-surah-hover-tools is-inst-banner-tools"
                                        data-export-hide="true"
                                      >
                                        {surahMistakeGroups.length > 1 && (
                                          <>
                                            <button
                                              type="button"
                                              className="report-micro-icon-btn"
                                              disabled={groupIdx === 0}
                                              onClick={() => moveSurahMistakesGroup(group.surahId, -1)}
                                              title="تقديم السورة للأعلى"
                                              aria-label="تقديم السورة للأعلى"
                                            >
                                              <ArrowUp className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              className="report-micro-icon-btn"
                                              disabled={groupIdx === surahMistakeGroups.length - 1}
                                              onClick={() => moveSurahMistakesGroup(group.surahId, 1)}
                                              title="تأخير السورة للأسفل"
                                              aria-label="تأخير السورة للأسفل"
                                            >
                                              <ArrowDown className="w-3 h-3" />
                                            </button>
                                          </>
                                        )}
                                        <button
                                          type="button"
                                          className="report-micro-icon-btn is-danger"
                                          onClick={() => removeSurahMistakesGroup(group.surahId)}
                                          title={`إزالة جميع مواضع سورة ${group.surahName}`}
                                          aria-label={`إزالة جميع مواضع سورة ${group.surahName}`}
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {group.mistakes.map((mistake) => {
                                    const hasPrevVisual = Boolean(
                                      mistake.prevImageDataUrl && !mistake.prevInImage
                                    );
                                    const hasNextVisual = Boolean(
                                      mistake.nextImageDataUrl && !mistake.nextInImage
                                    );
                                    const showPrevFallbackText = Boolean(
                                      !hasPrevVisual && mistake.prevAyahText && !mistake.prevInImage
                                    );
                                    const showNextFallbackText = Boolean(
                                      !hasNextVisual && mistake.nextAyahText && !mistake.nextInImage
                                    );
                                    const isNoteOpen = !isExporting && openMistakeNoteId === mistake.id;
                                    return (
                                      <article
                                        key={mistake.id}
                                        className="report-inst-ayah-card is-editable-mistake"
                                        data-report-block="true"
                                      >
                                        <div className="report-inst-ayah-head">
                                          <span className="report-inst-ayah-ref">
                                            الآية {toArabicDigits(mistake.ayahNum)}
                                          </span>

                                          <div className="report-mistake-head-actions">
                                            {!isExporting && (
                                              <div
                                                className="report-mistake-hover-tools is-on-blue"
                                                data-export-hide="true"
                                              >
                                                <button
                                                  type="button"
                                                  className="report-inline-text-btn"
                                                  onClick={() =>
                                                    setOpenMistakeNoteId((prev) =>
                                                      prev === mistake.id ? null : mistake.id
                                                    )
                                                  }
                                                >
                                                  {mistake.note.trim() ? 'تعديل الملاحظة' : '+ ملاحظة'}
                                                </button>
                                                <button
                                                  type="button"
                                                  className="report-micro-icon-btn"
                                                  onClick={() =>
                                                    handleJumpToMushafAyah(
                                                      mistake.pageNum,
                                                      mistake.surahId,
                                                      mistake.ayahNum
                                                    )
                                                  }
                                                  title="فتح هذه الآية في المصحف لتعديل العلامات"
                                                  aria-label="عرض الآية في المصحف"
                                                >
                                                  <ExternalLink className="w-3 h-3" />
                                                </button>
                                                <button
                                                  type="button"
                                                  className="report-micro-icon-btn is-danger"
                                                  onClick={() => removeCapturedMistake(mistake.id)}
                                                  title="إزالة هذه الآية من التقرير"
                                                  aria-label="إزالة هذه الآية من التقرير"
                                                >
                                                  <Trash2 className="w-3 h-3" />
                                                </button>
                                              </div>
                                            )}

                                            {isExporting ? (
                                              <span
                                                className={`report-inst-ayah-cat-pill is-cat-${mistake.category}`}
                                              >
                                                {MISTAKE_CATEGORY_LABELS[mistake.category]}
                                              </span>
                                            ) : (
                                              <span
                                                className="report-cat-select-wrap"
                                                title="انقر لتغيير تصنيف الملاحظة"
                                              >
                                                <span
                                                  className={`report-inst-ayah-cat-pill is-editable is-cat-${mistake.category}`}
                                                >
                                                  {MISTAKE_CATEGORY_LABELS[mistake.category]}
                                                </span>
                                                <select
                                                  className="report-rating-overlay-select"
                                                  aria-label="تصنيف الملاحظة"
                                                  value={mistake.category}
                                                  onChange={(e) =>
                                                    updateCapturedMistake(mistake.id, {
                                                      category: e.target.value as ReportMistakeCategory,
                                                    })
                                                  }
                                                  data-export-hide="true"
                                                >
                                                  {CATEGORY_ORDER.map((cat) => (
                                                    <option key={cat} value={cat}>
                                                      {MISTAKE_CATEGORY_LABELS[cat]}
                                                    </option>
                                                  ))}
                                                </select>
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="report-inst-ayah-body">
                                          {showPrevFallbackText && (
                                            <div className="report-sheet-context-ayah is-prev">
                                              <span className="report-sheet-context-badge">
                                                الآية السابقة ({toArabicDigits(mistake.prevAyahNum ?? 0)})
                                              </span>
                                              <span className="report-sheet-context-text">
                                                {mistake.prevAyahText}
                                              </span>
                                            </div>
                                          )}

                                          <div className="report-sheet-mistake-visual">
                                            {hasPrevVisual && mistake.prevImageDataUrl && (
                                              <div className="report-sheet-visual-slice is-adjacent-prev">
                                                <span className="report-sheet-visual-slice-tag">
                                                  {mistake.prevPageNum
                                                    ? `من صفحة ${toArabicDigits(mistake.prevPageNum)}`
                                                    : 'الآية السابقة'}
                                                </span>
                                                <img
                                                  src={mistake.prevImageDataUrl}
                                                  alt={`سورة ${mistake.surahName} الآية السابقة ${mistake.prevAyahNum ?? ''}`}
                                                />
                                              </div>
                                            )}
                                            <img
                                              src={mistake.imageDataUrl}
                                              alt={`سورة ${mistake.surahName} الآية ${mistake.ayahNum}`}
                                            />
                                            {hasNextVisual && mistake.nextImageDataUrl && (
                                              <div className="report-sheet-visual-slice is-adjacent-next">
                                                <span className="report-sheet-visual-slice-tag">
                                                  {mistake.nextPageNum
                                                    ? `تكملة من صفحة ${toArabicDigits(mistake.nextPageNum)}`
                                                    : 'الآية التالية'}
                                                </span>
                                                <img
                                                  src={mistake.nextImageDataUrl}
                                                  alt={`سورة ${mistake.surahName} الآية التالية ${mistake.nextAyahNum ?? ''}`}
                                                />
                                              </div>
                                            )}
                                          </div>

                                          {showNextFallbackText && (
                                            <div className="report-sheet-context-ayah is-next">
                                              <span className="report-sheet-context-badge">
                                                الآية التالية ({toArabicDigits(mistake.nextAyahNum ?? 0)})
                                              </span>
                                              <span className="report-sheet-context-text">
                                                {mistake.nextAyahText}
                                              </span>
                                            </div>
                                          )}
                                        </div>

                                        {isNoteOpen ? (
                                          <div
                                            className="report-inst-ayah-note-strip is-editing"
                                            data-export-hide="true"
                                          >
                                            <div className="report-inline-mistake-note-row">
                                              <input
                                                type="text"
                                                autoFocus
                                                className="report-inline-note-input"
                                                value={mistake.note}
                                                onChange={(e) =>
                                                  updateCapturedMistake(mistake.id, {
                                                    note: e.target.value,
                                                  })
                                                }
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter' || e.key === 'Escape') {
                                                    setOpenMistakeNoteId(null);
                                                  }
                                                }}
                                                placeholder="اكتب ملاحظة المعلم على هذا الموضع..."
                                                aria-label="ملاحظة المعلم على الموضع"
                                              />
                                              <button
                                                type="button"
                                                className="report-inline-text-btn"
                                                onClick={() => setOpenMistakeNoteId(null)}
                                              >
                                                تم
                                              </button>
                                            </div>
                                            <div className="report-inline-chips-row">
                                              {QUICK_MISTAKE_NOTES.map((phrase) => (
                                                <button
                                                  key={phrase}
                                                  type="button"
                                                  className="report-inline-quick-chip"
                                                  onClick={() =>
                                                    handleApplyMistakeQuickNote(
                                                      mistake.id,
                                                      mistake.note,
                                                      phrase
                                                    )
                                                  }
                                                >
                                                  + {phrase}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                        ) : (
                                          mistake.note.trim() && (
                                            <p
                                              className={`report-inst-ayah-note-strip ${
                                                isExporting ? '' : 'is-clickable'
                                              }`}
                                              onClick={
                                                isExporting
                                                  ? undefined
                                                  : () => setOpenMistakeNoteId(mistake.id)
                                              }
                                              title={isExporting ? undefined : 'انقر لتعديل الملاحظة'}
                                            >
                                              <strong className="report-inst-ayah-note-label">
                                                ملاحظة المعلم:
                                              </strong>{' '}
                                              {mistake.note.trim()}
                                            </p>
                                          )
                                        )}
                                      </article>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </section>
                        </>
                      )}

                      {/* Section 5: Whiteboard & Visual Explanation Snapshots */}
                      {hasWhiteboardAttachments && (
                        <section className="report-sheet-section is-inst-section">
                          <div
                            className="report-inst-chap-head"
                            data-report-block="true"
                            data-report-keep-next="true"
                          >
                            <div className="report-inst-chap-head-main">
                              <span className="report-inst-chap-num" aria-hidden="true">
                                {secBoardNum}
                              </span>
                              <h3 className="report-inst-chap-title">
                                لقطات الشرح من السبورة التفاعلية
                              </h3>
                            </div>
                          </div>

                          <div className="report-sheet-surah-groups">
                            {draft.whiteboardAttachments.map((att) => (
                              <article
                                key={att.id}
                                className="report-inst-ayah-card is-board-rail-card"
                                data-report-block="true"
                              >
                                <div className="report-inst-ayah-head">
                                  {isExporting ? (
                                    <span className="report-inst-ayah-ref is-rail-wrap">
                                      {att.title.trim() || 'لقطة شرح'}
                                    </span>
                                  ) : (
                                    <input
                                      type="text"
                                      className="report-inst-rail-title-input is-board-head-input"
                                      value={att.title}
                                      onChange={(e) =>
                                        updateWhiteboardAttachment(att.id, { title: e.target.value })
                                      }
                                      placeholder="عنوان اللقطة"
                                      aria-label="عنوان لقطة السبورة"
                                    />
                                  )}
                                  {!isExporting && (
                                    <div
                                      className="report-mistake-hover-tools is-on-blue"
                                      data-export-hide="true"
                                    >
                                      <button
                                        type="button"
                                        className="report-micro-icon-btn is-danger"
                                        onClick={() => removeWhiteboardAttachment(att.id)}
                                        title="حذف المرفق"
                                        aria-label="حذف المرفق"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <div className="report-inst-ayah-body is-board-panel">
                                  <div className="report-sheet-mistake-visual is-board">
                                    <img src={att.imageDataUrl} alt={att.title} />
                                  </div>
                                </div>
                                {isExporting ? (
                                  att.note.trim() && (
                                    <p className="report-inst-ayah-note-strip">
                                      <strong className="report-inst-ayah-note-label">
                                        ملاحظة المعلم:
                                      </strong>{' '}
                                      {att.note.trim()}
                                    </p>
                                  )
                                ) : (
                                  <div className="report-inst-ayah-note-strip is-editing" data-export-hide="true">
                                    <AutoGrowSheetTextarea
                                      value={att.note}
                                      onChange={(val) =>
                                        updateWhiteboardAttachment(att.id, { note: val })
                                      }
                                      placeholder="أضف شرحاً مختصراً تحت اللوحة (اختياري)..."
                                      ariaLabel="شرح تحت لقطة السبورة"
                                      isExporting={false}
                                      className="is-board-note"
                                    />
                                  </div>
                                )}
                              </article>
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  );
                })()}
              </div>

              <footer
                className="report-sheet-footer is-minimal-footer"
                data-report-block="true"
                data-report-dom-footer="true"
              >
                <span className="report-sheet-footer-page-hint">
                  صفحة ٢ من {draft.mistakes.length > 0 || hasWhiteboardAttachments ? '٣' : '٢'}
                </span>
                <span className="report-footer-brand-name">حَقَّ تِلَاوَتِهِ</span>
              </footer>
            </div>
          </div>
        </div>
      ) : (
        /* ==============================================================
           AGGREGATED WEEKLY / MONTHLY STUDENT SUMMARY MODE
           ============================================================== */
        <div className="reports-workspace-grid">
          <section className="reports-editor-column" aria-label="إعدادات التقرير المجمّع">
            <div className="reports-form-section">
              <h2 className="reports-section-heading">نطاق التقرير المجمّع</h2>

              <label className="reports-field">
                <span className="reports-field-label">اختر الطالب</span>
                <select
                  className="reports-input"
                  value={summaryStudentName}
                  onChange={(e) => setSummaryStudentName(e.target.value)}
                >
                  {knownStudentNames.length === 0 && (
                    <option value="">لا توجد تقارير بأسماء طلاب بعد</option>
                  )}
                  {knownStudentNames.map((stuName) => (
                    <option key={stuName} value={stuName}>
                      {stuName}
                    </option>
                  ))}
                </select>
              </label>

              <div className="reports-field">
                <span className="reports-field-label">الفترة الزمنية</span>
                <div className="reports-segmented-group is-compact" role="group" aria-label="الفترة الزمنية">
                  {(['7d', '30d', 'all'] as SummaryPeriodKey[]).map((periodKey) => {
                    const active = summaryPeriod === periodKey;
                    return (
                      <button
                        key={periodKey}
                        type="button"
                        className={`reports-seg-btn ${active ? 'is-active is-rating-excellent' : ''}`}
                        aria-pressed={active}
                        onClick={() => setSummaryPeriod(periodKey)}
                      >
                        {periodKey === '7d'
                          ? 'أسبوعي (٧ أيام)'
                          : periodKey === '30d'
                          ? 'شهري (٣٠ يوماً)'
                          : 'كل السجل'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="reports-checkbox-row">
                <input
                  type="checkbox"
                  checked={summaryIncludeDraft}
                  onChange={(e) => setSummaryIncludeDraft(e.target.checked)}
                />
                <span>تضمين مسودة الحصة المفتوحة حالياً إن كانت لنفس الطالب</span>
              </label>
            </div>

            <div className="reports-form-section">
              <h2 className="reports-section-heading">خلاصة المعلم للفترة (اختياري)</h2>
              <textarea
                className="reports-textarea"
                rows={4}
                value={summaryTeacherNote}
                onChange={(e) => setSummaryTeacherNote(e.target.value)}
                placeholder="اكتب خلاصة تقييم مستوى الطالب خلال الأسبوع أو الشهر وتوجيهات المرحلة القادمة..."
              />
              <div className="reports-quick-chips">
                {QUICK_TEACHER_NOTES.slice(0, 3).map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    className="reports-quick-chip"
                    onClick={() =>
                      setSummaryTeacherNote((prev) =>
                        prev.includes(phrase) ? prev : prev.trim() ? `${prev.trim()}\n${phrase}` : phrase
                      )
                    }
                  >
                    + {phrase}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="reports-preview-column" aria-label="معاينة التقرير المجمّع">
            <div className="reports-preview-toolbar">
              <span>معاينة التقرير المجمّع الجاهز للتصدير (A4)</span>
            </div>

            <div className="reports-a4-scroll-wrap">
              <div
                ref={reportSheetRef}
                className={`report-sheet-paper is-direct-edit is-summary-sheet ${isExporting ? 'is-exporting' : ''}`}
              >
                <header className="report-sheet-header" data-report-block="true">
                  <div className="report-sheet-masthead is-hero-student">
                    <ReportMastheadWatermarks />
                    <div className="report-hero-top-row">
                      <SafaraTypographyLogo
                        size="md"
                        showTagline={false}
                        interactive={false}
                        className="report-masthead-brand-logo"
                        instanceId="safara-report-summary-logo"
                      />
                      <div className="report-hero-date-card is-range">
                        <span className="report-hero-date-label">فترة التقرير</span>
                        <span className="report-hero-date-value is-range">
                          {aggregatedSummary?.dateRangeLabel || SUMMARY_PERIOD_LABELS[summaryPeriod]}
                        </span>
                      </div>
                    </div>

                    <div className="report-hero-focus-title">
                      <h1 className="report-sheet-masthead-motto">
                        {SUMMARY_MASTHEAD_TITLES[summaryPeriod]}
                      </h1>
                      <ReportGoldSlantedLines />
                    </div>

                    <div className="report-hero-student-block is-centered">
                      {(() => {
                        const sumStuName = aggregatedSummary?.studentName || 'اسم الطالب';
                        const sumStuSizeClass =
                          sumStuName.length > 34 ? 'is-name-xs' : sumStuName.length > 24 ? 'is-name-sm' : '';
                        const sumTeaSizeClass = summaryTeacherName.length > 30 ? 'is-meta-sm' : '';
                        return (
                          <>
                            <h2 className={`report-hero-student-name is-inline-edit-row ${sumStuSizeClass}`}>
                              <span className="report-hero-student-inline-label">الطالب:</span>
                              <span>{sumStuName}</span>
                            </h2>
                            {summaryHasTeacher && (
                              <div className="report-hero-meta-inline">
                                <span className={`report-hero-meta-item is-inline-edit-row ${sumTeaSizeClass}`}>
                                  <span className="report-hero-meta-key">المعلم:</span>
                                  <span>{summaryTeacherName}</span>
                                </span>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </header>

                <div className="report-sheet-body">
                  {!aggregatedSummary || aggregatedSummary.totalSessions === 0 ? (
                    <div className="report-sheet-no-mistakes is-neutral" data-report-block="true">
                      لا توجد حصص مسجلة لهذا الطالب ضمن الفترة المحددة بعد. جرّب اختيار «كل السجل» أو حفظ تقارير الحصص أولاً.
                    </div>
                  ) : (
                    <>
                      {/* Section 1: KPI Summary & Breakdown */}
                      <section className="report-sheet-section is-editorial-section" data-report-block="true">
                        <div className="report-sheet-section-head-wrap" data-report-block="true" data-report-keep-next="true">
                          <div className="report-sheet-section-head-line is-centered-editorial">
                            <span className="report-section-head-rule" aria-hidden="true" />
                            <div className="report-sheet-section-title-group">
                              <h3 className="report-sheet-section-title">مؤشرات الأداء خلال الفترة</h3>
                            </div>
                            <span className="report-section-head-rule" aria-hidden="true" />
                          </div>
                        </div>

                        <div className="report-summary-kpi-grid">
                          <div className="report-summary-kpi-cell">
                            <span className="report-summary-kpi-label">عدد الحصص</span>
                            <strong className="report-summary-kpi-val">
                              {toArabicDigits(aggregatedSummary.totalSessions)}
                            </strong>
                          </div>
                          <div className="report-summary-kpi-cell">
                            <span className="report-summary-kpi-label">
                              {aggregatedSummary.overallSurahScoreAvg !== null
                                ? 'متوسط درجات التسميع'
                                : aggregatedSummary.overallSkillAvg !== null
                                ? 'متوسط المهارات'
                                : 'المستوى الغالب'}
                            </span>
                            <strong className="report-summary-kpi-val">
                              {aggregatedSummary.overallSurahScoreAvg !== null
                                ? `${toArabicDigits(aggregatedSummary.overallSurahScoreAvg.toFixed(1))} / ١٠`
                                : aggregatedSummary.overallSkillAvg !== null
                                ? `${toArabicDigits(aggregatedSummary.overallSkillAvg.toFixed(1))} / ٥`
                                : RATING_LABELS[aggregatedSummary.dominantRating]}
                            </strong>
                            {aggregatedSummary.overallSurahScoreAvg !== null && (
                              <span
                                className={`report-summary-kpi-sub is-rating-${aggregatedSummary.dominantRating}`}
                              >
                                {RATING_LABELS[aggregatedSummary.dominantRating]}
                              </span>
                            )}
                          </div>
                          <div className="report-summary-kpi-cell">
                            <span className="report-summary-kpi-label">مواضع التركيز</span>
                            <strong className="report-summary-kpi-val">
                              {toArabicDigits(aggregatedSummary.totalMistakes)}
                            </strong>
                          </div>
                          <div className="report-summary-kpi-cell">
                            <span className="report-summary-kpi-label">أكثر مجال للتركيز</span>
                            <strong className="report-summary-kpi-val is-text">
                              {aggregatedSummary.topMistakeCategory
                                ? MISTAKE_CATEGORY_LABELS[aggregatedSummary.topMistakeCategory]
                                : 'إتقان بلا أخطاء'}
                            </strong>
                          </div>
                        </div>

                        {(() => {
                          const hasSurahScoreBreakdown =
                            aggregatedSummary.newHifzScoreAvg !== null ||
                            aggregatedSummary.reviewScoreAvg !== null;
                          const hasLegacySkillBreakdown =
                            !hasSurahScoreBreakdown &&
                            Object.keys(aggregatedSummary.skillAverages).length > 0;
                          const hasLeftCard = hasSurahScoreBreakdown || hasLegacySkillBreakdown;
                          const hasRightCard = aggregatedSummary.totalMistakes > 0;
                          if (!hasLeftCard && !hasRightCard) return null;
                          const isSingleCard = hasLeftCard !== hasRightCard;

                          return (
                            <div className="report-ledger report-summary-breakdown-ledger">
                              {hasSurahScoreBreakdown && (
                                <div
                                  className={`report-ledger-cell is-tone-review ${isSingleCard ? 'is-full' : ''}`}
                                  data-report-block="true"
                                >
                                  <div className="report-ledger-label-row">
                                    <span className="report-ledger-label-inner">
                                      <BarChart3 className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                      <span className="report-ledger-label">متوسط درجات التسميع</span>
                                    </span>
                                  </div>
                                  <div className="report-ledger-cell-body">
                                    <div className="report-summary-bars-list">
                                      {aggregatedSummary.newHifzScoreAvg !== null && (
                                        <div className="report-summary-bar-row">
                                          <div className="report-summary-bar-label-line">
                                            <span>الحفظ الجديد</span>
                                            <strong>
                                              {toArabicDigits(aggregatedSummary.newHifzScoreAvg.toFixed(1))} / ١٠
                                            </strong>
                                          </div>
                                          <div className="report-sheet-skill-bar" aria-hidden="true">
                                            <span
                                              className="report-sheet-skill-fill"
                                              style={{ width: `${(aggregatedSummary.newHifzScoreAvg / 10) * 100}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                      {aggregatedSummary.reviewScoreAvg !== null && (
                                        <div className="report-summary-bar-row">
                                          <div className="report-summary-bar-label-line">
                                            <span>المراجعة</span>
                                            <strong>
                                              {toArabicDigits(aggregatedSummary.reviewScoreAvg.toFixed(1))} / ١٠
                                            </strong>
                                          </div>
                                          <div className="report-sheet-skill-bar" aria-hidden="true">
                                            <span
                                              className="report-sheet-skill-fill is-cat-tajweed"
                                              style={{ width: `${(aggregatedSummary.reviewScoreAvg / 10) * 100}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {hasLegacySkillBreakdown && (
                                <div
                                  className={`report-ledger-cell is-tone-review ${isSingleCard ? 'is-full' : ''}`}
                                  data-report-block="true"
                                >
                                  <div className="report-ledger-label-row">
                                    <span className="report-ledger-label-inner">
                                      <BarChart3 className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                      <span className="report-ledger-label">متوسط المهارات التفصيلي</span>
                                    </span>
                                  </div>
                                  <div className="report-ledger-cell-body">
                                    <div className="report-summary-bars-list">
                                      {REPORT_SKILL_ORDER.map((sk) => {
                                        const stat = aggregatedSummary.skillAverages[sk];
                                        if (!stat) return null;
                                        return (
                                          <div key={sk} className="report-summary-bar-row">
                                            <div className="report-summary-bar-label-line">
                                              <span>{REPORT_SKILL_LABELS[sk]}</span>
                                              <strong>{toArabicDigits(stat.avg.toFixed(1))} / ٥</strong>
                                            </div>
                                            <div className="report-sheet-skill-bar" aria-hidden="true">
                                              <span
                                                className="report-sheet-skill-fill"
                                                style={{ width: `${(stat.avg / 5) * 100}%` }}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {hasRightCard && (
                                <div
                                  className={`report-ledger-cell is-tone-tajweed ${isSingleCard ? 'is-full' : ''}`}
                                  data-report-block="true"
                                >
                                  <div className="report-ledger-label-row">
                                    <span className="report-ledger-label-inner">
                                      <Sparkles className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                      <span className="report-ledger-label">توزيع الملاحظات حسب النوع</span>
                                    </span>
                                  </div>
                                  <div className="report-ledger-cell-body">
                                    <div className="report-summary-bars-list">
                                      {CATEGORY_ORDER.map((cat) => {
                                        const count = aggregatedSummary.mistakeCounts[cat];
                                        const pct = Math.round(
                                          (count / Math.max(1, aggregatedSummary.totalMistakes)) * 100
                                        );
                                        return (
                                          <div key={cat} className="report-summary-bar-row">
                                            <div className="report-summary-bar-label-line">
                                              <span>{MISTAKE_CATEGORY_LABELS[cat]}</span>
                                              <strong>
                                                {toArabicDigits(count)} ({toArabicDigits(pct)}٪)
                                              </strong>
                                            </div>
                                            <div className="report-sheet-skill-bar" aria-hidden="true">
                                              <span
                                                className={`report-sheet-skill-fill is-cat-${cat}`}
                                                style={{ width: `${pct}%` }}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </section>

                      {/* Section 2: Chronological Session Log */}
                      <section className="report-sheet-section is-editorial-section">
                        <div className="report-sheet-section-head-wrap" data-report-block="true" data-report-keep-next="true">
                          <div className="report-sheet-section-head-line is-centered-editorial">
                            <span className="report-section-head-rule" aria-hidden="true" />
                            <div className="report-sheet-section-title-group">
                              <h3 className="report-sheet-section-title">سجل الحصص والإنجاز</h3>
                            </div>
                            <span className="report-section-head-rule" aria-hidden="true" />
                          </div>
                          <div className="report-section-head-meta">
                            <span className="report-sheet-count-inline">
                              {formatArabicCountLabel(aggregatedSummary.totalSessions, 'حصة واحدة', 'حصتان', 'حصص')}
                            </span>
                          </div>
                        </div>

                        <div className="report-summary-sessions-stack">
                          {aggregatedSummary.sessions.map((session, idx) => {
                            const stats = aggregatedSummary.sessionStatsById[session.id];
                            const effectiveRating = stats?.effectiveRating ?? session.overallRating;
                            const formatEntriesInline = (items: SurahProgressEntry[]) =>
                              items
                                .map((e) =>
                                  typeof e.score === 'number'
                                    ? `${e.text.trim()} (${toArabicDigits(e.score)}/١٠)`
                                    : e.text.trim()
                                )
                                .join(' · ');

                            return (
                              <article
                                key={session.id}
                                className="report-summary-session-card"
                                data-report-block="true"
                              >
                                <div className="report-summary-session-head">
                                  <div className="report-summary-session-title">
                                    <strong>
                                      {toArabicDigits(idx + 1)}. {formatArabicReportDate(session.sessionDate)}
                                    </strong>
                                    {session.surahSummary.trim() && (
                                      <span> · {session.surahSummary.trim()}</span>
                                    )}
                                  </div>
                                  <div className="report-summary-session-meta">
                                    <span className={`report-surah-entry-rating is-rating-${effectiveRating}`}>
                                      {stats && stats.avgScore !== null
                                        ? `${toArabicDigits(stats.avgScore.toFixed(1))} / ١٠ · ${RATING_LABELS[effectiveRating]}`
                                        : RATING_LABELS[effectiveRating]}
                                    </span>
                                    <span className="report-section-meta-sep" aria-hidden="true">·</span>
                                    <span>
                                      {session.mistakes.length > 0
                                        ? formatArabicCountLabel(
                                            session.mistakes.length,
                                            'موضع واحد',
                                            'موضعان',
                                            'مواضع'
                                          )
                                        : 'بلا أخطاء'}
                                    </span>
                                  </div>
                                </div>

                                <div className="report-summary-session-body">
                                  {stats && stats.newHifzEntries.length > 0 && (
                                    <div className="report-summary-session-row">
                                      <span className="report-summary-inline-label">الحفظ الجديد:</span>
                                      <span>{formatEntriesInline(stats.newHifzEntries)}</span>
                                    </div>
                                  )}
                                  {stats && stats.reviewEntries.length > 0 && (
                                    <div className="report-summary-session-row">
                                      <span className="report-summary-inline-label">المراجعة:</span>
                                      <span>{formatEntriesInline(stats.reviewEntries)}</span>
                                    </div>
                                  )}
                                  {(session.tajweedLesson.trim() || session.islamicLesson.trim() || session.readingLesson.trim()) && (
                                    <div className="report-summary-session-row">
                                      <span className="report-summary-inline-label">الدروس:</span>
                                      <span>
                                        {[session.tajweedLesson.trim(), session.islamicLesson.trim(), session.readingLesson.trim()]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>

                      {/* Section 3: Closing Plan & Advice */}
                      {(aggregatedSummary.latestNextHifz ||
                        aggregatedSummary.latestNextReview ||
                        summaryTeacherNote.trim() ||
                        aggregatedSummary.latestTeacherNote) && (
                        <section className="report-sheet-section is-editorial-section" data-report-block="true">
                          <div className="report-sheet-section-head-wrap" data-report-block="true" data-report-keep-next="true">
                            <div className="report-sheet-section-head-line is-centered-editorial">
                              <span className="report-section-head-rule" aria-hidden="true" />
                              <div className="report-sheet-section-title-group">
                                <h3 className="report-sheet-section-title">
                                  الخطة والتوجيه للفترة القادمة
                                </h3>
                              </div>
                              <span className="report-section-head-rule" aria-hidden="true" />
                            </div>
                          </div>

                          <div className="report-ledger">
                            {aggregatedSummary.latestNextHifz && (
                              <div
                                className={`report-ledger-cell is-tone-hifz ${!aggregatedSummary.latestNextReview ? 'is-full' : ''}`}
                                data-report-block="true"
                              >
                                <div className="report-ledger-label-row">
                                  <span className="report-ledger-label-inner">
                                    <BookmarkCheck className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                    <span className="report-ledger-label">الحفظ الجديد القادم</span>
                                  </span>
                                </div>
                                <div className="report-ledger-cell-body">
                                  <p className="report-ledger-value">{aggregatedSummary.latestNextHifz}</p>
                                </div>
                              </div>
                            )}

                            {aggregatedSummary.latestNextReview && (
                              <div
                                className={`report-ledger-cell is-tone-review ${!aggregatedSummary.latestNextHifz ? 'is-full' : ''}`}
                                data-report-block="true"
                              >
                                <div className="report-ledger-label-row">
                                  <span className="report-ledger-label-inner">
                                    <Repeat className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                    <span className="report-ledger-label">المراجعة القادمة</span>
                                  </span>
                                </div>
                                <div className="report-ledger-cell-body">
                                  <p className="report-ledger-value">{aggregatedSummary.latestNextReview}</p>
                                </div>
                              </div>
                            )}

                            {(summaryTeacherNote.trim() || aggregatedSummary.latestTeacherNote) && (
                              <div className="report-ledger-cell is-full is-note" data-report-block="true">
                                <div className="report-ledger-label-row">
                                  <span className="report-ledger-label-inner">
                                    <MessageSquareQuote className="report-ledger-label-icon" strokeWidth={2.2} aria-hidden="true" />
                                    <span className="report-ledger-label">خلاصة وتوجيه المعلم</span>
                                  </span>
                                </div>
                                <div className="report-ledger-cell-body">
                                  <p className="report-ledger-value">
                                    {summaryTeacherNote.trim() || aggregatedSummary.latestTeacherNote}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </div>

                <footer className="report-sheet-footer" data-report-block="true">
                  <span className="report-sheet-footer-brand">
                    <SafaraFooterMark />
                    <span>منصة حَقَّ تِلَاوَتِهِ لتعليم القرآن الكريم</span>
                  </span>
                  <span className="report-sheet-footer-date">
                    ملخص متابعة الأداء الدوري
                  </span>
                </footer>
              </div>
            </div>
          </section>
        </div>
      )}

      {previewPages &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="report-preview-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="معاينة صفحات التقرير"
            dir="rtl"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPreviewPages(null);
              }
            }}
          >
            <div className="report-preview-topbar">
              <div className="report-preview-title-group">
                <h2 className="report-preview-title">معاينة صفحات التقرير</h2>
                <span className="report-preview-count-chip">
                  {formatArabicCountLabel(previewPages.length, 'صفحة واحدة', 'صفحتان', 'صفحات')}
                </span>
              </div>

              <div className="report-preview-actions">
                <div className="report-preview-zoom-group" aria-label="التحكم في التكبير">
                  <button
                    type="button"
                    className="report-preview-icon-btn"
                    disabled={previewZoomStep <= 0}
                    onClick={() =>
                      setPreviewZoomStep((prev) => Math.max(0, prev - 1) as 0 | 1 | 2 | 3 | 4)
                    }
                    title="تصغير"
                    aria-label="تصغير"
                  >
                    <ZoomOut className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="report-preview-zoom-label">
                    {toArabicDigits([60, 80, 100, 120, 140][previewZoomStep])}٪
                  </span>
                  <button
                    type="button"
                    className="report-preview-icon-btn"
                    disabled={previewZoomStep >= 4}
                    onClick={() =>
                      setPreviewZoomStep((prev) => Math.min(4, prev + 1) as 0 | 1 | 2 | 3 | 4)
                    }
                    title="تكبير"
                    aria-label="تكبير"
                  >
                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  className="report-action-btn is-primary"
                  disabled={isExporting !== null}
                  onClick={() => void handleExport('pdf')}
                >
                  {isExporting === 'pdf' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isExporting === 'pdf' ? 'جارٍ التجهيز...' : 'تنزيل PDF'}</span>
                </button>

                <button
                  type="button"
                  className="report-preview-close-btn"
                  onClick={() => setPreviewPages(null)}
                  title="إغلاق المعاينة"
                  aria-label="إغلاق المعاينة"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className={`report-preview-stage is-zoom-${previewZoomStep}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setPreviewPages(null);
                }
              }}
            >
              {previewPages.map((pageSrc, idx) => (
                <figure key={idx} className="report-preview-page-card">
                  <figcaption className="report-preview-page-label">
                    {`صفحة ${toArabicDigits(idx + 1)} من ${toArabicDigits(previewPages.length)}`}
                    {previewIsSession && idx === 0 ? ' — الغلاف' : ''}
                  </figcaption>
                  <div className="report-preview-sheet-frame">
                    <img
                      src={pageSrc}
                      alt={`صفحة ${idx + 1} من ${previewPages.length}`}
                      className="report-preview-sheet-img"
                      draggable={false}
                    />
                  </div>
                </figure>
              ))}
            </div>
          </div>,
          document.body
        )}
    </main>
  );
};

export default ReportsProgram;
