import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InviteLanding } from "./InviteLanding";

const TITLE = "好友邀请你来 PlanPinGo";
const DESCRIPTION = "说一句想去哪，AI 把地点排成地图上的逐日路线，出门跟着走。";

// No `title` here: the root layout renders one, and the page renames the tab
export const metadata: Metadata = {
  metadataBase: new URL("https://www.planpingo.site"),
  robots: { index: false },
  openGraph: { title: TITLE, description: DESCRIPTION, images: ["/icons/icon-512.png"], type: "website" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: ["/icons/icon-512.png"] },
};

/** Where an invite link lands. The uid is not looked up: a public uid-to-name lookup would expose every user's name. */
export default function InvitePage({ params }: { params: { uid: string } }) {
  if (!/^\d{1,15}$/.test(params.uid)) notFound();
  return <InviteLanding inviterUid={Number(params.uid)} />;
}
