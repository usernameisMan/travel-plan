"use client";

import { useEffect, useLayoutEffect } from 'react';
import { useLanguageStore } from '@/store/languageStore';

// Layout effects do nothing on the server and React warns about them there
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export const LanguageInitializer: React.FC = () => {
  const { language, initialized, initializeLanguage } = useLanguageStore();

  useBrowserLayoutEffect(() => {
    // 在组件挂载时初始化语言
    initializeLanguage();
  }, [initializeLanguage]);

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  }, [language]);

  // The text is in the right language now; see LANGUAGE_PENDING_SCRIPT
  useBrowserLayoutEffect(() => {
    if (initialized) delete document.documentElement.dataset.languagePending;
  }, [initialized]);

  // 这个组件不渲染任何内容，只负责初始化语言
  return null;
};