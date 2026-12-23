import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';
import { DARK_TOKENS, LIGHT_TOKENS } from '@/shared/theme';

import { QuranTrackerCard } from '../components/QuranTrackerCard';
import type { TrackerSummary } from '../trackerEngine';

const SUMMARY: TrackerSummary = {
  todayDateKey: '2026-12-23',
  todayPages: [1],
  todayPagesCount: 1,
  todayGoal: 2,
  todayStatus: 'pending',
  currentStreak: 3,
  isPausedToday: false,
  activePause: null,
};

const onPressShare = jest.fn();
const onPressSettings = jest.fn();

function renderCard(overrides: Partial<TrackerSummary> = {}) {
  return render(
    <QuranTrackerCard
      summary={{ ...SUMMARY, ...overrides }}
      onPressShare={onPressShare}
      onPressSettings={onPressSettings}
    />,
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');
});

it.each([['light', LIGHT_TOKENS], ['dark', DARK_TOKENS]] as const)(
  'renders two compact, outlined header icon buttons in %s mode',
  async (theme, tokens) => {
    useSettingsStore.getState().setThemePreference(theme);
    const view = await renderCard();
    const share = view.getByRole('button', { name: i18n.t('quran.tracker.shareCta') });
    const settings = view.getByRole('button', { name: i18n.t('quran.tracker.goalSettingsA11y') });

    expect(share.props.testID).toBe('tracker-share-button');
    expect(settings.props.testID).toBe('tracker-settings-button');
    for (const button of [share, settings]) {
      expect(button.parent === view.getByRole('header').parent).toBe(true);
      expect(StyleSheet.flatten(button.props.style)).toMatchObject({
        width: 48,
        height: 48,
        borderWidth: 1,
        borderColor: tokens.iconMuted,
      });
      const strokes = button.queryAll((node) => node.props.strokeWidth !== undefined);
      expect(strokes.length).toBeGreaterThan(0);
      expect(strokes.map((node) => Number(node.props.strokeWidth))).toEqual(strokes.map(() => 1.75));
    }
    expect(view.queryByTestId('tracker-pause-toggle')).toBeNull();
    expect(view.getByRole('progressbar').props.accessibilityValue).toMatchObject({ min: 0, max: 2, now: 1 });

    await fireEvent.press(share);
    await fireEvent.press(settings);
    expect(onPressShare).toHaveBeenCalledTimes(1);
    expect(onPressSettings).toHaveBeenCalledTimes(1);
  },
);

it('plays the decorative flame beside a positive streak', async () => {
  const view = await renderCard();
  expect(view.getByText(i18n.t('quran.tracker.streakDays', { count: 3 }))).toBeTruthy();
  expect(view.getByTestId('tracker-streak-flame').props).toMatchObject({
    autoPlay: true,
    loop: true,
    accessible: false,
    source: expect.objectContaining({ w: 64, h: 64, fr: 60, assets: [] }),
  });
});

it('shows a still flame with reduced motion enabled', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const view = await renderCard();
  expect(view.getByTestId('tracker-streak-flame').props).toMatchObject({
    autoPlay: false,
    loop: false,
    progress: 0.5,
  });
});

it('shows the neutral zero streak badge without a flame', async () => {
  const view = await renderCard({ currentStreak: 0 });
  expect(view.getByText(i18n.t('quran.tracker.streakZero'))).toBeTruthy();
  expect(view.queryByTestId('tracker-streak-flame')).toBeNull();
});

it('shows a 48dp Settings link instead of the flame when paused with a positive streak', async () => {
  const view = await renderCard({ isPausedToday: true, todayStatus: 'paused' });
  const badge = view.getByRole('button', { name: i18n.t('quran.tracker.pausedBadge') });
  expect(badge.props.testID).toBe('tracker-paused-badge');
  expect(badge.props.accessibilityHint).toBe("Membuka Pengaturan untuk mengelola Mode Jeda");
  expect(StyleSheet.flatten(badge.props.style).minHeight).toBeGreaterThanOrEqual(48);
  expect(view.queryByTestId('tracker-streak-flame')).toBeNull();
  await fireEvent.press(badge);
  expect(onPressSettings).toHaveBeenCalledTimes(1);
});
