import { create } from 'zustand';

export type Language = 'en' | 'zh';

// Auth0 Universal Login 的 ui_locales 参数值
export const getAuth0UiLocale = (language: Language): string =>
  language === 'zh' ? 'zh-CN' : 'en';

interface LanguageState {
  language: Language;
  initialized: boolean;
  setLanguage: (language: Language) => void;
  initializeLanguage: () => Promise<void>;
}

// 检测浏览器语言 (lib/appLoading repeats this rule before the first paint)
const detectBrowserLanguage = (): Language => {
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  // The first language the app supports wins, so "ja, zh, en" gives Chinese
  const match = preferred.find((lang) => /^(zh|en)\b/i.test(lang || ''));
  return match && /^zh/i.test(match) ? 'zh' : 'en';
};

const readSavedLanguage = (): Language | null => {
  try {
    const saved = localStorage.getItem('user-language');
    return saved === 'zh' || saved === 'en' ? saved : null;
  } catch {
    return null;
  }
};

export const useLanguageStore = create<LanguageState>((set) => ({
  language: 'zh',
  initialized: false,
  setLanguage: (language) => {
    set({ language });
    // 保存到localStorage
    if (typeof window !== 'undefined') {
      localStorage.setItem('user-language', language);
    }
  },
  /**
   * 自动初始化语言设置：用户手动选择的语言优先，其次是浏览器语言。
   * Location is not used: a traveler abroad still reads the language the phone is set to.
   */
  initializeLanguage: async () => {
    if (typeof window === 'undefined') return;
    set({ language: readSavedLanguage() ?? detectBrowserLanguage(), initialized: true });
  },
}));
