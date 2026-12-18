"use client";

import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { finishAppLoading } from '@/lib/appLoading';
import { useLanguageStore } from '@/store/languageStore';
import { JournalButton, Paper, Washi } from '@/components/journal';
import { ShellStamp } from '@/components/ShellStamp';

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ComponentType<{ error?: Error; resetError: () => void }>;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    // The error may come before the first page is ready, and the message must not stay hidden
    finishAppLoading();
  }

  resetError = () => {
    this.setState({ hasError: false, error: undefined });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        const FallbackComponent = this.props.fallback;
        return <FallbackComponent error={this.state.error} resetError={this.resetError} />;
      }

      const isZh = useLanguageStore.getState().language === 'zh';

      return (
        <div className="j-mat min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
          <Paper className="max-w-md w-full text-center px-7 pt-9 pb-8 sm:px-10">
            <Washi pattern="grid" className="-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
            <ShellStamp icon={TriangleAlert} tone="peach" className="mx-auto mb-4" />
            <h2 className="font-display font-normal text-[28px] tracking-[0.03em] text-ink">
              {isZh ? '页面出错了' : 'Something went wrong'}
            </h2>
            <p className="mt-2 text-sm text-ink-soft">
              {isZh ? '请刷新页面。如果还是不行，请稍后再试。' : 'Please refresh the page. If that does not help, try again later.'}
            </p>
            {this.state.error && (
              <details className="mt-4 text-left">
                <summary className="cursor-pointer text-sm text-ink-muted hover:text-ink min-h-11 flex items-center">
                  {isZh ? '错误详情' : 'Error details'}
                </summary>
                <pre className="mt-1 text-xs text-ink-soft bg-paper-warm border-[1.5px] border-dashed border-ink/20 p-2.5 rounded-card overflow-auto">
                  {this.state.error.message}
                </pre>
              </details>
            )}
            <div className="mt-6 flex flex-col gap-2.5">
              <JournalButton variant="primary" onClick={this.resetError}>
                {isZh ? '重试' : 'Try again'}
              </JournalButton>
              <JournalButton variant="paper" onClick={() => window.location.reload()}>
                {isZh ? '刷新页面' : 'Refresh page'}
              </JournalButton>
            </div>
          </Paper>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary; 