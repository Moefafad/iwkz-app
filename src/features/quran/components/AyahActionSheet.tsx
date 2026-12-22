import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { Bookmark, BookMarked, Copy, ExternalLink, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';

import type { QuranTranslation } from '@/features/settings/types';
import { checkInternetReachable, subscribeInternetReachable } from '@/lib/network';
import { ActionButton, AppText, BottomSheet, useAppTheme } from '@/shared/components';
import { FONT_FAMILIES, MAX_FONT_SIZE_MULTIPLIER } from '@/shared/theme';

import { getAyahDisplayText } from '../bismillah';
import { getAyahTranslationText } from '../quranRepository';
import type { Ayah } from '../types';
import { useQuranStore } from '../useQuranStore';
import { MAX_BOOKMARK_NOTE_LENGTH, makeAyahKey } from '../userQuranRepository';

export interface AyahActionSheetProps {
  ayah: Ayah | null;
  surahNameLatin: string;
  translation: QuranTranslation;
  onClose: () => void;
}

export function AyahActionSheet({ ayah, ...rest }: AyahActionSheetProps) {
  const { t } = useTranslation();
  return (
    <BottomSheet visible={ayah !== null} title={t('quran.actions.title')} onClose={rest.onClose}>
      {/* Keyed per ayah so drafts and confirmations never carry over to another verse. */}
      {ayah ? <AyahActions key={makeAyahKey(ayah.surahId, ayah.ayahNumber)} ayah={ayah} {...rest} /> : null}
    </BottomSheet>
  );
}

function AyahActions({
  ayah,
  surahNameLatin,
  translation,
  onClose,
}: AyahActionSheetProps & { ayah: Ayah }) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const bookmark = useQuranStore((s) =>
    s.bookmarks.find((b) => b.surahId === ayah.surahId && b.ayahNumber === ayah.ayahNumber),
  );
  const markLastRead = useQuranStore((s) => s.markLastRead);
  const saveBookmark = useQuranStore((s) => s.saveBookmark);
  const removeBookmark = useQuranStore((s) => s.removeBookmark);

  const [draft, setDraft] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Each sheet session is its own instance (unmounted on close or verse switch).
  const sessionActive = useRef(true);
  const writePending = useRef(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'copyError'>('idle');
  const [online, setOnline] = useState(false);
  const note = draft ?? bookmark?.note ?? '';
  const reference = `${ayah.surahId}:${ayah.ayahNumber}`;

  useEffect(() => {
    let active = true;
    let eventSeen = false;
    const subscription = subscribeInternetReachable((reachable) => {
      eventSeen = true;
      setOnline(reachable);
    });
    void checkInternetReachable().then((reachable) => {
      // A live network event is newer than the initial snapshot.
      if (active && !eventSeen) setOnline(reachable);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    sessionActive.current = true;
    return () => {
      sessionActive.current = false;
    };
  }, []);

  // Close only after the write lands, so a failed save keeps the typed note.
  // A write that settles after its session ended must not close a newer sheet.
  const runMutation = async (mutation: () => Promise<void>) => {
    if (writePending.current) return;
    writePending.current = true;
    setIsSaving(true);
    setSaveFailed(false);
    try {
      await mutation();
      if (sessionActive.current) onClose();
    } catch {
      if (sessionActive.current) setSaveFailed(true);
    } finally {
      writePending.current = false;
      if (sessionActive.current) setIsSaving(false);
    }
  };

  const copyAyah = async () => {
    const parts = [getAyahDisplayText(ayah.textUthmani, ayah.bismillahPrefixLen)];
    if (translation !== 'none') parts.push(getAyahTranslationText(ayah, translation));
    parts.push(`${surahNameLatin} ${reference}`);
    try {
      const copied = await Clipboard.setStringAsync(parts.join('\n\n'));
      setCopyState(copied ? 'copied' : 'copyError');
    } catch {
      setCopyState('copyError');
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <AppText size={13} lineHeight={18} color={tokens.textSecondary}>
        {`${surahNameLatin} ${reference}`}
      </AppText>

      <ActionButton
        testID="action-mark-last-read"
        icon={BookMarked}
        label={t('quran.actions.markLastRead')}
        disabled={isSaving}
        onPress={() => void runMutation(() => markLastRead(ayah.surahId, ayah.ayahNumber, ayah.page))}
      />

      <View style={{ gap: 8, marginTop: 8 }}>
        <AppText font="sansSemiBold">{t('quran.actions.noteLabel')}</AppText>
        <TextInput
          testID="action-bookmark-note-input"
          value={note}
          onChangeText={setDraft}
          multiline
          maxLength={MAX_BOOKMARK_NOTE_LENGTH}
          placeholder={t('quran.actions.notePlaceholder')}
          placeholderTextColor={tokens.textSecondary}
          accessibilityLabel={t('quran.actions.noteLabel')}
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          style={{
            minHeight: 48,
            fontFamily: FONT_FAMILIES.sansRegular,
            fontSize: 15,
            lineHeight: 20,
            color: tokens.textPrimary,
            borderWidth: 1,
            borderColor: tokens.iconMuted,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 10,
            textAlignVertical: 'top',
          }}
        />
        <AppText size={12} lineHeight={16} color={tokens.textSecondary} style={{ textAlign: 'right' }}>
          {t('quran.actions.noteCounter', { length: note.length, max: MAX_BOOKMARK_NOTE_LENGTH })}
        </AppText>
        <ActionButton
          testID="action-bookmark-save"
          icon={Bookmark}
          label={t(bookmark ? 'quran.actions.bookmarkUpdate' : 'quran.actions.bookmarkAdd')}
          disabled={isSaving}
          onPress={() => void runMutation(() => saveBookmark(ayah.surahId, ayah.ayahNumber, note))}
        />
        {bookmark ? (
          <ActionButton
            testID="action-bookmark-remove"
            icon={Trash2}
            label={t('quran.actions.bookmarkRemove')}
            disabled={isSaving}
            onPress={() => void runMutation(() => removeBookmark(ayah.surahId, ayah.ayahNumber))}
          />
        ) : null}
        {saveFailed ? (
          <AppText testID="action-error" size={13} lineHeight={18} color={tokens.errorText} accessibilityLiveRegion="polite">
            {t('quran.errors.saveFailed')}
          </AppText>
        ) : null}
      </View>

      <View style={{ gap: 8, marginTop: 8 }}>
        <ActionButton
          testID="action-open-tafsir"
          icon={ExternalLink}
          label={t('quran.actions.tafsirCta')}
          disabled={!online}
          onPress={() => {
            Linking.openURL(`https://quran.com/${reference}/tafsirs`).catch(() => {});
          }}
        />
        {!online ? (
          <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
            {t('quran.actions.offlineRequiresInternet')}
          </AppText>
        ) : null}
        <ActionButton
          testID="action-copy-ayah"
          icon={Copy}
          label={t('quran.actions.copyAyah')}
          onPress={() => void copyAyah()}
        />
        {copyState !== 'idle' ? (
          <AppText
            size={13}
            lineHeight={18}
            color={copyState === 'copied' ? tokens.textSecondary : tokens.errorText}
            accessibilityLiveRegion="polite"
          >
            {t(`quran.actions.${copyState}`)}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
