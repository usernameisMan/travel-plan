"use client";

import React, { useState } from "react";
import { Loader2, Send, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toaster";
import { StarRating } from "@/components/route-viewer/StarRating";
import { cn } from "@/lib/utils";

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

/** Reviews of a route: the list first, then the form for readers who redeemed it */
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
        <h2 className="text-sm font-bold text-gray-900">{isZh ? "旅行者评价" : "Traveler reviews"}</h2>
        {avgRating > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
            <StarRating rating={avgRating} isZh={isZh} />
            {avgRating.toFixed(1)} · {isZh ? `${reviews.length} 条` : reviews.length}
          </span>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="text-center py-6 text-xs text-gray-600">{isZh ? "还没有评价" : "No reviews yet"}</p>
      ) : (
        <ul className="space-y-2.5">
          {reviews.map((rev) => (
            <li key={rev.id} className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-800 truncate">{rev.userName}</span>
                <StarRating rating={rev.rating} isZh={isZh} className="flex-shrink-0" />
              </div>
              <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{rev.comment}</p>
              <p className="text-[11px] text-gray-500">{new Date(rev.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}</p>
            </li>
          ))}
        </ul>
      )}

      {canReview === false && (
        <p className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs text-gray-600">
          {isZh ? "兑换这条路线后就能写评价。" : "Redeem a code for this route to leave a review."}
        </p>
      )}
      {canReview && onSubmit && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-gray-200 p-3 space-y-2.5 bg-white">
          <div className="flex items-center justify-between gap-2">
            <span id="review-rating-label" className="text-xs font-semibold text-gray-800">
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
                  className="p-2.5 -my-2 md:p-0.5 md:my-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                >
                  <Star
                    aria-hidden="true"
                    className={cn("w-4 h-4 transition", star <= rating ? "fill-amber-400 text-amber-400" : "text-gray-300")}
                  />
                </button>
              ))}
            </div>
          </div>
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            aria-label={isZh ? "评价内容" : "Review"}
            placeholder={isZh ? "路线合理吗？门票和避坑信息实用吗？分享给其他旅行者…" : "Share how helpful this route was…"}
            className="text-xs"
          />
          <Button
            type="submit"
            size="sm"
            disabled={submitting}
            className="w-full h-11 md:h-9 rounded-xl text-xs bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" aria-hidden="true" /> : <Send className="w-3.5 h-3.5 mr-1" aria-hidden="true" />}
            {isZh ? "发布评价" : "Post review"}
          </Button>
        </form>
      )}
    </div>
  );
}
