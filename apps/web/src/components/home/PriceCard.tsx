"use client";

import type { CSSProperties, MouseEvent } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatPrice, getTestPack, type CreditPack, type CreditStore } from "@/lib/credits";
import { getCodeTypeName, type PassType } from "@/lib/access";
import { PASS_TYPES } from "@/lib/passTypeIcons";
import s from "./home.module.css";

/** Where the ticket and the packs lead: packs are chosen and paid for there */
export const CREDITS_PATH = "/credits";

/** Price of one code in the visitor's currency, as a range over the credit packs */
function codePriceRange(cost: number, packs: CreditPack[], isZh: boolean): string | null {
  if (packs.length === 0) return null;
  const units = packs.map((p) => (isZh ? p.priceCny : p.priceUsd) / p.credits);
  const lo = Math.min(...units) * cost;
  const hi = Math.max(...units) * cost;
  const fmt = (v: number) => (isZh ? (v < 10 ? v.toFixed(1) : String(Math.round(v))) : v.toFixed(2));
  if (fmt(lo) === fmt(hi)) return isZh ? `约 ¥${fmt(lo)}` : `About $${fmt(lo)}`;
  return isZh ? `约 ¥${fmt(lo)}–${fmt(hi)}` : `About $${fmt(lo)}–${fmt(hi)}`;
}

/** Price per credit across the packs, cheapest to dearest */
function perCreditRange(packs: CreditPack[], isZh: boolean): string | null {
  if (packs.length === 0) return null;
  const units = packs.map((p) => (isZh ? p.priceCny : p.priceUsd) / p.credits);
  const lo = Math.min(...units);
  const hi = Math.max(...units);
  return isZh ? `¥${lo.toFixed(1)}–${hi.toFixed(1)}` : `$${lo.toFixed(2)}–${hi.toFixed(2)}`;
}

const READER_GETS: Record<PassType, [string, string]> = {
  "7day": ["读者激活后 7 天内可查看并导航这条路线", "Readers can view and navigate the route for 7 days after activating"],
  "1day": ["读者 24 小时内可看这条路线", "Readers can view the route for 24 hours"],
  permanent: ["读者一直可看，还能保存一份副本", "Readers keep access and can save a copy"],
  creator_month: ["30 天内可看你的全部公开路线，只能看不能保存", "All your public routes for 30 days, view only"],
};

// Each code type gets its own ticket colour
const TICKET_INK: Record<PassType, string> = {
  "7day": "#5B9BD5",
  "1day": "#5B9BD5",
  permanent: "#F2836B",
  creator_month: "#3FAF8F",
};

interface PriceCardProps {
  isZh: boolean;
  /** null while loading */
  store: CreditStore | null;
  failed: boolean;
  /** Set for signed-out visitors: a click on a ticket or a pack goes to sign-up first */
  onSignUp?: () => void;
}

/**
 * Code types (as tickets) and credit packs on a wide sheet of butter paper; each one is a link to
 * the credits page. Every number comes from the backend's credit store, so this card never drifts
 * from the credits page.
 */
export function PriceCard({ isZh, store, failed, onSignUp }: PriceCardProps) {
  const L = isZh ? 0 : 1;
  const testPack = getTestPack(store, isZh);
  const perCredit = store ? perCreditRange(store.packs, isZh) : null;

  // Clicks that open a new tab keep the plain link: the credits page is public and asks for sign-in on purchase
  const handleBuyClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onSignUp || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSignUp();
  };

  return (
    <section id="pricing" className={s.pricing} aria-labelledby="pricing-h">
      <div data-paper data-rv className={cn(s.paper, s.price, s.rv)}>
        <div data-imps className={s.imps} aria-hidden="true" />
        <span className={cn(s.washi, s.stripe, s.w1)} data-par=".05" aria-hidden="true" />
        <span className={cn(s.washi, s.dots, s.w2)} data-par="-.06" aria-hidden="true" />
        <div className={s.priceHead}>
          <h2 id="pricing-h">{isZh ? "码型和价格" : "Codes and prices"}</h2>
          <p className={s.pl}>
            {isZh
              ? "自己规划、导航、免费分享都不花钱。卖路线时用积分生成分享码，你卖码的钱平台不抽成。"
              : "Planning, navigation and free sharing cost nothing. To sell, you spend credits on codes; what you earn from them is all yours."}
          </p>
        </div>
        <ul className={s.types}>
          {PASS_TYPES.map((type) => {
            const cost = store?.codeCosts[type];
            const price = store && cost != null ? codePriceRange(cost, store.packs, isZh) : null;
            return (
              <li key={type} style={{ "--c": TICKET_INK[type] } as CSSProperties}>
                <Link href={CREDITS_PATH} onClick={handleBuyClick}>
                  <span className={s.tn}>{getCodeTypeName(type, isZh)}</span>
                  <span className={s.tc}>
                    {cost != null ? (
                      <>
                        {cost}
                        <small>{isZh ? "积分" : cost === 1 ? "credit" : "credits"}</small>
                      </>
                    ) : (
                      !failed && <span className={s.skel} aria-hidden="true" />
                    )}
                  </span>
                  <span className={cn(s.tp, s.num)}>{price ?? "\u00a0"}</span>
                  <span className={s.td}>{READER_GETS[type][L]}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        {store && store.packs.length > 0 && (
          <div className={s.packsRow}>
            <p className={s.packsT}>{isZh ? "积分按包购买，生码时按码型扣" : "Credits come in packs; each code uses its own amount"}</p>
            <ul className={s.packs}>
              {store.packs.map((pack) => (
                <li key={pack.id}>
                  <Link href={CREDITS_PATH} onClick={handleBuyClick}>
                    <b>
                      {pack.credits}
                      <small>{isZh ? "积分" : "credits"}</small>
                    </b>
                    <span>{formatPrice({ cny: pack.priceCny, usd: pack.priceUsd }, isZh)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Temporary ¥0.01 test purchase (travel-plan#242); only ever set on Chinese pages */}
        {testPack && (
          <div className={s.packsRow}>
            <p className={s.packsT}>付 1 分钱走一遍支付流程，每个账号一次</p>
            <ul className={s.packs}>
              <li>
                <Link href={CREDITS_PATH} onClick={handleBuyClick}>
                  <b>测试支付</b>
                  <span>{formatPrice({ cny: testPack.priceCny, usd: 0 }, true)}</span>
                </Link>
              </li>
            </ul>
          </div>
        )}

        <p className={s.fine} role={failed ? "status" : undefined}>
          {failed
            ? isZh
              ? "价格暂时没加载出来，"
              : "Prices did not load. "
            : perCredit &&
              (isZh ? `积分包越大，每积分越便宜（约 ${perCredit} / 积分）。` : `Bigger packs cost less per credit (about ${perCredit} each). `)}
          <Link href={CREDITS_PATH}>{isZh ? "去购买积分页看看" : "See the credits page"}</Link>
        </p>
      </div>
    </section>
  );
}
