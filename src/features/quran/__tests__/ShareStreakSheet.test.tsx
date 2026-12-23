import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import { StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';
import { DARK_TOKENS, LIGHT_TOKENS } from '@/shared/theme';

import { ShareStreakSheet } from '../components/ShareStreakSheet';
import { useQuranStore } from '../useQuranStore';
import { shiftDateKey, type TrackerSummary } from '../trackerEngine';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

const { mockCapture } = jest.requireMock('react-native-view-shot') as { mockCapture: jest.Mock };
const isAvailable = jest.mocked(Sharing.isAvailableAsync);
const shareAsync = jest.mocked(Sharing.shareAsync);

const SUMMARY: TrackerSummary = {
  todayDateKey: '2026-12-23',
  todayPages: [1, 2],
  todayPagesCount: 2,
  todayGoal: 2,
  todayStatus: 'completed',
  currentStreak: 7,
  isPausedToday: false,
  activePause: null,
};

const URI = 'file:///tmp/iwkz-streak.png';

function sheet(props: Partial<{ visible: boolean; onClose: () => void }> = {}) {
  return <ShareStreakSheet visible onClose={() => {}} {...props} />;
}

function deferredCapture() {
  let resolve!: (uri: string) => void;
  let reject!: (error: Error) => void;
  mockCapture.mockImplementationOnce(
    () =>
      new Promise<string>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  return { resolve: (uri: string) => resolve(uri), reject: (error: Error) => reject(error) };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z') });
  jest.clearAllMocks();
  useQuranStore.getState().reset();
  useQuranStore.setState({
    trackerSummary: SUMMARY,
    readingLogs: Array.from({ length: 7 }, (_, index) =>
      [1, 2].map((pageNumber) => ({
        dateKey: shiftDateKey(SUMMARY.todayDateKey, -index), pageNumber, loggedAt: 1,
      })),
    ).flat(),
  });
  useSettingsStore.getState().resetSettings();
  useSettingsStore.getState().setThemePreference('light');
  await i18n.changeLanguage('id');
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ShareStreakSheet', () => {
  it('refreshes stale totals on open and updates them at the next Berlin midnight', async () => {
    jest.setSystemTime(new Date('2026-12-24T22:59:58Z'));
    const view = await render(sheet({ visible: false }));
    expect(useQuranStore.getState().trackerSummary.todayDateKey).toBe('2026-12-23');

    await view.rerender(sheet());
    expect(view.getByText('24 Desember 2026')).toBeTruthy();
    expect(view.getByText('0 halaman hari ini')).toBeTruthy();

    await act(() => jest.advanceTimersByTimeAsync(2000));
    expect(view.getByText('25 Desember 2026')).toBeTruthy();
    expect(view.getByText('0 halaman hari ini')).toBeTruthy();
  });

  it('renders the progress card with streak, pages today, date and brand in a 4:5 frame', async () => {
    const view = await render(sheet());
    const card = view.getByTestId('share-card-progress');
    expect(within(card).getByText('7 hari berturut-turut')).toBeTruthy();
    expect(within(card).getByText('2 halaman hari ini')).toBeTruthy();
    expect(within(card).getByText('23 Desember 2026')).toBeTruthy();
    expect(within(card).getByText('IWKZ Berlin · Masjid Al-Falah')).toBeTruthy();
    expect(StyleSheet.flatten(card.props.style)).toMatchObject({ aspectRatio: 4 / 5 });
  });

  it('switches to the invite card, persists the style and shows no streak or page numbers', async () => {
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-style-invite'));

    expect(useSettingsStore.getState().quranShareStyle).toBe('invite');
    expect(view.queryByTestId('share-card-progress')).toBeNull();
    const card = within(view.getByTestId('share-card-invite'));
    expect(card.getByText('QS. Al-Baqarah: 148')).toBeTruthy();
    expect(card.getByText(/Fastabiqul khairat/)).toBeTruthy();
    expect(card.getByText(/yuk berlomba-lomba dalam kebaikan/)).toBeTruthy();
    expect(card.queryByText(/7 hari/)).toBeNull();
    expect(card.queryByText(/2 halaman/)).toBeNull();
    expect(card.queryByText(/2026/)).toBeNull();
  });

  it('captures the card and shares the PNG', async () => {
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    await waitFor(() =>
      expect(shareAsync).toHaveBeenCalledWith(URI, {
        mimeType: 'image/png',
        dialogTitle: 'Bagikan kartu tilawah',
      }),
    );
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId('share-error-message')).toBeNull();
  });

  it('shows an inline error when sharing is unavailable and clears it on style change', async () => {
    isAvailable.mockResolvedValueOnce(false);
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    await waitFor(() => expect(view.getByTestId('share-error-message')).toBeTruthy());
    expect(shareAsync).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('share-style-invite'));
    expect(view.queryByTestId('share-error-message')).toBeNull();
  });

  it('shows an inline error when capture throws and clears it on reopen', async () => {
    mockCapture.mockRejectedValueOnce(new Error('boom'));
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    await waitFor(() => expect(view.getByTestId('share-error-message')).toBeTruthy());
    expect(shareAsync).not.toHaveBeenCalled();

    await view.rerender(sheet({ visible: false }));
    await view.rerender(sheet());
    expect(view.queryByTestId('share-error-message')).toBeNull();
  });

  it('ignores a second press while a share is in flight', async () => {
    const capture = deferredCapture();
    const view = await render(sheet());
    const button = view.getByTestId('share-streak-submit');
    await fireEvent.press(button);
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(view.getByText('Menyiapkan gambar...')).toBeTruthy();

    await act(async () => capture.resolve(URI));
    await waitFor(() => expect(view.getByText('Bagikan gambar')).toBeTruthy());
    expect(shareAsync).toHaveBeenCalledTimes(1);
  });

  it('drops a stale capture when the sheet is closed and reopened mid-capture', async () => {
    const capture = deferredCapture();
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    await view.rerender(sheet({ visible: false }));
    await view.rerender(sheet());
    await act(async () => capture.reject(new Error('late')));

    expect(view.queryByTestId('share-error-message')).toBeNull();
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('does not open the share dialog after unmounting mid-capture', async () => {
    const capture = deferredCapture();
    const view = await render(sheet());
    await fireEvent.press(view.getByTestId('share-streak-submit'));

    await view.unmount();
    await act(async () => capture.resolve(URI));

    expect(shareAsync).not.toHaveBeenCalled();
  });

  const abandonActions = {
    'switching style': async (view: Awaited<ReturnType<typeof render>>) => {
      await fireEvent.press(view.getByTestId('share-style-invite'));
    },
    'closing and reopening': async (view: Awaited<ReturnType<typeof render>>) => {
      await view.rerender(sheet({ visible: false }));
      await view.rerender(sheet());
    },
  };

  it.each(Object.keys(abandonActions) as (keyof typeof abandonActions)[])(
    're-enables sharing after %s while the capture never settles',
    async (action) => {
      deferredCapture();
      const view = await render(sheet());
      await fireEvent.press(view.getByTestId('share-streak-submit'));

      await abandonActions[action](view);
      expect(view.getByText('Bagikan gambar')).toBeTruthy();
      await fireEvent.press(view.getByTestId('share-streak-submit'));

      await waitFor(() => expect(shareAsync).toHaveBeenCalledTimes(1));
      expect(mockCapture).toHaveBeenCalledTimes(2);
    },
  );

  it.each(Object.keys(abandonActions) as (keyof typeof abandonActions)[])(
    'keeps the newer share in flight when the capture abandoned by %s resolves late',
    async (action) => {
      const older = deferredCapture();
      const newer = deferredCapture();
      const view = await render(sheet());
      await fireEvent.press(view.getByTestId('share-streak-submit'));
      await abandonActions[action](view);
      await fireEvent.press(view.getByTestId('share-streak-submit'));

      await act(async () => older.resolve('file:///tmp/old.png'));

      expect(isAvailable).not.toHaveBeenCalled();
      expect(shareAsync).not.toHaveBeenCalled();
      expect(view.getByText('Menyiapkan gambar...')).toBeTruthy();
      await fireEvent.press(view.getByTestId('share-streak-submit'));
      expect(mockCapture).toHaveBeenCalledTimes(2);

      await act(async () => newer.resolve(URI));
      await waitFor(() => expect(view.getByText('Bagikan gambar')).toBeTruthy());
      expect(shareAsync).toHaveBeenCalledTimes(1);
      expect(shareAsync).toHaveBeenCalledWith(URI, expect.objectContaining({ mimeType: 'image/png' }));
    },
  );

  it('keeps card text and chip borders above WCAG AA contrast', async () => {
    for (const style of ['progress', 'invite'] as const) {
      useSettingsStore.getState().setQuranShareStyle(style);
      const view = await render(sheet());
      const card = view.getByTestId(`share-card-${style}`);
      const background = StyleSheet.flatten(card.props.style).backgroundColor as string;
      for (const node of within(card).getAllByText(/./)) {
        const text = StyleSheet.flatten(node.props.style);
        expect(contrast(text.color as string, background)).toBeGreaterThanOrEqual(4.5);
        expect(text.fontSize).toBeGreaterThanOrEqual(12);
      }
      await view.unmount();
    }
    for (const tokens of [LIGHT_TOKENS, DARK_TOKENS]) {
      expect(contrast(tokens.iconMuted, tokens.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(tokens.iconMuted, tokens.surfaceElevated)).toBeGreaterThanOrEqual(3);
    }
  });

  it('outlines the unselected style chip with iconMuted', async () => {
    const view = await render(sheet());
    const chip = view.getByTestId('share-style-invite');
    expect(StyleSheet.flatten(chip.props.style).borderColor).toBe(LIGHT_TOKENS.iconMuted);
  });
});
