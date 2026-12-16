"use client";

import React from 'react';
import { Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useLanguageStore, Language } from '@/store/languageStore';
import { cn } from '@/lib/utils';

interface LanguageSwitcherProps {
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ 
  className 
}) => {
  const { language, setLanguage } = useLanguageStore();

  const languageOptions = [
    { value: 'en', label: 'English' },
    { value: 'zh', label: '中文' },
  ] as const;

  const handleLanguageChange = (value: string) => {
    setLanguage(value as Language);
  };

  return (
    <div className={cn("flex items-center", className)}>
      <Select value={language} onValueChange={handleLanguageChange}>
        <SelectTrigger
          aria-label={language === "zh" ? "切换语言" : "Change language"}
          className="w-auto h-10 gap-1.5 px-2 sm:px-3 border-0 bg-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:ring-0 focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-ring transition-colors rounded-xl"
        >
          <div className="flex items-center gap-1.5">
            <Globe className="h-4 w-4 hidden sm:block" />
            <SelectValue />
          </div>
        </SelectTrigger>
        <SelectContent>
          {languageOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};