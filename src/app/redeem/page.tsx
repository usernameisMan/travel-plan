import { redirect } from "next/navigation";

// Redeeming is now a dialog. Creators have already sent this address to their readers, so it still works.
export default function RedeemPage({ searchParams }: { searchParams: { code?: string } }) {
  const code = searchParams.code ? `&code=${encodeURIComponent(searchParams.code)}` : "";
  redirect(`/travelPlans?redeem=1${code}`);
}
