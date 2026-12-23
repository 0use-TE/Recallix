import { AppSettings, UnitProgress, WordProgress } from '../types/vocab';

const KEYS = {
  LEGACY_UNITS: 'recallix_units_v1',
  LEGACY_CUSTOM_UNITS: 'recallix_custom_units_v2',
  UNIT_PROGRESS: 'recallix_unit_progress_v1',
  WORD_PROGRESS: 'recallix_word_progress_v1',
  SETTINGS: 'recallix_settings_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  autoPlayAudio: true,
  accent: 'en-US',
  debugDayOffset: 0,
  showStudyCardFirst: true,
  includeDerivatives: true,
  includeSynonyms: true,
  includePhrases: true,
  llm: {
    enabled: false,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
  },
};

export function loadUnitProgress(): Record<string, UnitProgress> {
  try {
    localStorage.removeItem(KEYS.LEGACY_UNITS);
    localStorage.removeItem(KEYS.LEGACY_CUSTOM_UNITS);
    const raw = localStorage.getItem(KEYS.UNIT_PROGRESS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveUnitProgress(progress: Record<string, UnitProgress>): void {
  localStorage.setItem(KEYS.UNIT_PROGRESS, JSON.stringify(progress));
}

export function loadWordProgress(): Record<string, WordProgress> {
  try {
    const raw = localStorage.getItem(KEYS.WORD_PROGRESS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveWordProgress(progress: Record<string, WordProgress>): void {
  localStorage.setItem(KEYS.WORD_PROGRESS, JSON.stringify(progress));
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      llm: { ...DEFAULT_SETTINGS.llm, ...(parsed.llm || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function clearAllLocalData(): void {
  Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
}
