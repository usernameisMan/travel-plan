"use client";

import { useEffect } from 'react';
import { useLanguageStore } from '@/store/languageStore';

export const LanguageInitializer: React.FC = () => {
  const { language, initializeLanguage } = useLanguageStore();

  useEffect(() => {
    // 在组件挂载时初始化语言
    initializeLanguage();
  }, [initializeLanguage]);

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  }, [language]);

  // 这个组件不渲染任何内容，只负责初始化语言
  return null;
};