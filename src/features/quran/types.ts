import type { QuranDailyPageGoal } from '@/features/settings/types';

export type RevelationType = 'Meccan' | 'Medinan';

export type QuranTranslationLang = 'id' | 'en' | 'de';

export type ActiveTranslationColumn = 'trans_id' | 'trans_en' | 'trans_de';

export interface Surah {
  id: number;
  nameAr: string;
  nameLatin: string;
  nameId: string;
  nameEn: string;
  nameDe: string;
  revelationType: RevelationType;
  ayahCount: number;
  hasStandaloneBismillah: boolean;
  bismillahText: string | null;
}

export interface Ayah {
  id: number;
  surahId: number;
  ayahNumber: number;
  textUthmani: string;
  bismillahPrefixLen: number;
  transId: string;
  transEn: string;
  transDe: string;
  juz: number;
  page: number;
}

export interface AyahKey {
  surahId: number;
  ayahNumber: number;
}

export interface QuranSearchHit {
  id: number;
  surahId: number;
  ayahNumber: number;
  surahNameLatin: string;
  surahNameAr: string;
  textUthmani: string;
  bismillahPrefixLen: number;
  matchedTranslation: string;
  language: QuranTranslationLang;
  juz: number;
  page: number;
}

export interface BookmarkRecord {
  surahId: number;
  ayahNumber: number;
  createdAt: number;
  note: string | null;
}

export interface ReadingProgressRecord {
  surahId: number;
  ayahNumber: number;
  updatedAt: number;
}

export type TopicCategory = 'prophets' | 'rulings' | 'character' | 'dua' | 'faith';

export type TopicReviewStatus = 'ai-draft' | 'verified';

export interface QuranTopic {
  id: string;
  category: TopicCategory;
  reviewStatus: TopicReviewStatus;
  featured: boolean;
  titleId: string;
  titleEn: string;
  titleDe: string;
  keywordsId: string[];
  keywordsEn: string[];
  keywordsDe: string[];
  sortOrder: number;
}

export interface TopicAyahRecord {
  topicId: string;
  surahId: number;
  ayahNumber: number;
  sortOrder: number;
}

export interface QuranReadingLogRecord {
  dateKey: string;
  pageNumber: number;
  loggedAt: number;
}

export interface QuranDailyGoalRecord {
  dateKey: string;
  pageGoal: QuranDailyPageGoal;
  updatedAt: number;
}

export interface QuranStreakPauseRecord {
  id: number;
  startDate: string;
  endDate: string | null;
  createdAt: number;
}
