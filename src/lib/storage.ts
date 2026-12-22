import { createMMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

export const settingsStorage = createMMKV({ id: 'iwkz-settings' });

export const mmkvStateStorage: StateStorage = {
  getItem: (name: string): string | null => {
    const value = settingsStorage.getString(name);
    return value ?? null;
  },
  setItem: (name: string, value: string): void => {
    settingsStorage.set(name, value);
  },
  removeItem: (name: string): void => {
    settingsStorage.remove(name);
  },
};
