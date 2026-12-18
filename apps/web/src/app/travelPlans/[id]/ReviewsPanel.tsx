"use client";

import React, { useState } from "react";
import { Send } from "lucide-react";
import { JournalButton } from "@/components/journal";
import { toast } from "@/components/ui/toaster";
import { HandStar, StarRating } from "@/components/route-viewer/StarRating";

export interface GuideReview {
  id: number;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface Props {
  reviews: GuideReview[];
  avgRating: number;
  isZh: boolean;
  /** null: no form (the creator's own route) */
  canReview: boolean | null;
  /** Resolves true once the review is posted */
  onSubmit?: (rating: number, comment: string) => Promise<boolean>;
  /** Shown above the list, e.g. the creator card */
  children?: React.ReactNode;
}

/** Reviews of a route: the list first (entries written on the page, split by dashed rules), then the form for readers who redeemed it */
export function ReviewsPanel({ reviews, avgRating, isZh, canReview, onSubmit, children }: Props) {
  // No stars until the reader picks: a default 5 makes every quick review a 5
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmit) return;
    if (rating < 1) {
      toast.error(isZh ? "先选一个星级" : "Pick a star rating first");
      return;
    }
    if (comment.trim().length < 2) {
      toast.error(isZh ? "请至少输入 2 个字的评价" : "Please enter at least 2 characters");
      return;
    }
    setSubmitting(true);
    const ok = await onSubmit(rating, comment.trim());
    setSubmitting(false);
    if (ok) {
      setRating(0);
      setComment("");
    }
  };

  return (
    <div className="p-4 space-y-4">
      {children}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[18px] text-ink">{isZh ? "旅行者评价" : "Traveler reviews"}</h2>
        {avgRating > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
            <StarRating rating={avgRating} isZh={isZh} />
            <span className="font-round tabular-nums text-ink">{avgRating.toFixed(1)}</span> · {isZh ? `${reviews.length} 条` : reviews.length}
          </span>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="text-center py-6 text-xs text-ink-muted">{isZh ? "还没有评价" : "No reviews yet"}</p>
      ) : (
        <ul className="border-t-[1.5px] border-dashed border-ink/20">
          {reviews.map((rev) => (
            <li key={rev.id} className="py-3 space-y-1.5 border-b-[1.5px] border-dashed border-ink/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-ink truncate">{rev.userName}</span>
                <StarRating rating={rev.rating} isZh={isZh} className="flex-shrink-0" />
              </div>
              <p className="text-[13px] text-ink-soft leading-relaxed whitespace-pre-wrap break-words">{rev.comment}</p>
              <p className="text-micro text-ink-muted font-round tabular-nums">{new Date(rev.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}</p>
            </li>
          ))}
        </ul>
      )}

      {canReview === false && (
        <p className="rounded-card border-[1.5px] border-dashed border-ink/25 bg-paper-warm px-3 py-2.5 text-xs text-ink-soft">
          {isZh ? "兑换这条路线后就能写评价。" : "Redeem a code for this route to leave a review."}
        </p>
      )}
      {canReview && onSubmit && (
        <form onSubmit={handleSubmit} className="rounded-card border-[1.5px] border-ink/25 bg-paper-warm p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span id="review-rating-label" className="text-[13px] font-bold text-ink">
              {isZh ? "写下你的真实体验" : "Leave a review"}
            </span>
            <div role="radiogroup" aria-labelledby="review-rating-label" className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  role="radio"
                  aria-checked={star === rating}
                  onClick={() => setRating(star)}
                  aria-label={isZh ? `${star} 星` : `${star} star${star === 1 ? "" : "s"}`}
                  className="p-2.5 -my-2 md:p-1 md:my-0 rounded-md focus-visible:outline focus-visible:outline-[2.5px] focus-visible:outline-sky-deep"
                >
                  <HandStar on={star <= rating} className="w-5 h-5" />
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            aria-label={isZh ? "评价内容" : "Review"}
            placeholder={isZh ? "路线合理吗？门票和避坑信息实用吗？分享给其他旅行者…" : "Share how helpful this route was…"}
            // 16px on touch screens so iPhone Safari does not zoom on focus
            className="j-field text-base md:text-sm resize-y"
          />
          <JournalButton type="submit" variant="primary" size="sm" loading={submitting} className="w-full min-h-11">
            {!submitting && <Send className="w-3.5 h-3.5" aria-hidden="true" />}
            {isZh ? "发布评价" : "Post review"}
          </JournalButton>
        </form>
      )}
    </div>
  );
}
