"use client";

import React from "react";
import Link from "next/link";
import { BookmarkPlus, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoginLink } from "@/components/LoginLink";
import { dayCount, stopCount } from "./format";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routeName: string;
  days: number;
  stops: number;
  signedIn: boolean;
  saving: boolean;
  /** Id of the saved copy once the save went through */
  savedId: number | string | null;
  onConfirm: () => void;
  isZh: boolean;
}

/**
 * The one "save a copy" confirmation, on the route page and on shared links. Saving no longer jumps
 * straight into the editor: the reader decides whether to open the copy or stay on the route.
 */
export function SaveCopyDialog({ open, onOpenChange, routeName, days, stops, signedIn, saving, savedId, onConfirm, isZh }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        {savedId != null ? (
          <div role="status" className="text-center pt-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-700 mx-auto" aria-hidden="true" />
            <DialogTitle className="text-lg font-bold text-gray-900 mt-3">{isZh ? "副本已保存" : "Copy saved"}</DialogTitle>
            <DialogDescription className="text-sm text-gray-600 mt-1.5">
              {isZh ? "这份副本只有你能看到和修改，原路线之后的改动不会影响它。" : "Only you can see and change this copy. Later changes to the original do not touch it."}
            </DialogDescription>
            <div className="mt-5 flex flex-col gap-2">
              <Button asChild className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
                <Link href={`/createTravelPlan?packetId=${savedId}`}>{isZh ? "打开副本编辑" : "Edit my copy"}</Link>
              </Button>
              <Button variant="outline" className="h-11 rounded-xl" onClick={() => onOpenChange(false)}>
                {isZh ? "留在这里" : "Stay here"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <BookmarkPlus className="h-5 w-5 text-brand-600" aria-hidden="true" />
                {signedIn ? (isZh ? "保存一份副本？" : "Save a copy?") : isZh ? "登录后保存副本" : "Sign in to save a copy"}
              </DialogTitle>
              <DialogDescription className="text-sm text-gray-600 text-left">
                {signedIn
                  ? isZh
                    ? "副本会出现在你的路线列表里，你可以随意修改，不影响原作者的路线。"
                    : "The copy goes to your routes. You can change it freely; the creator's route stays as it is."
                  : isZh
                  ? "登录后可以把这条路线存一份到自己的账号，再按你的安排修改。"
                  : "Sign in to keep a copy of this route in your account and adjust it your way."}
              </DialogDescription>
            </DialogHeader>
            <dl className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-gray-600 flex-shrink-0">{isZh ? "路线" : "Route"}</dt>
                <dd className="font-semibold text-gray-900 text-right break-words min-w-0">{routeName}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-gray-600">{isZh ? "行程" : "Length"}</dt>
                <dd className="font-semibold text-gray-900">
                  {dayCount(days, isZh)} · {stopCount(stops, isZh)}
                </dd>
              </div>
            </dl>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="h-11 rounded-xl">
                {isZh ? "取消" : "Cancel"}
              </Button>
              {signedIn ? (
                <Button onClick={onConfirm} disabled={saving} className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white border-0 font-semibold">
                  {saving && <Loader2 className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />}
                  {isZh ? "保存副本" : "Save a copy"}
                </Button>
              ) : (
                <LoginLink className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors">
                  {isZh ? "登录后保存" : "Sign in to save"}
                </LoginLink>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
