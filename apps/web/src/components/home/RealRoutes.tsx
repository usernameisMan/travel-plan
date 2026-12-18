"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getCreatorName } from "@/lib/creators";
import { getStaticMapCoverUrl } from "@/lib/staticMap";
import type { RouteCardData } from "@/components/RouteCard";
import s from "./home.module.css";

const TAPES = [s.stripe, s.dots, s.mint];

function Postcard({ route, isZh, tape }: { route: RouteCardData; isZh: boolean; tape: string }) {
  const [coverFailed, setCoverFailed] = useState(false);
  const cover = route.coverImgUrl?.trim() || getStaticMapCoverUrl(route.previewCoords, { coarseCenter: route.coarseCenter });
  const length = isZh ? `${route.days} 天 · ${route.places} 站` : `${route.days} ${route.days === 1 ? "day" : "days"} · ${route.places} stops`;

  return (
    <Link href={`/travelPlans/${route.id}`} data-paper className={cn(s.paper, s.card)}>
      <span className={cn(s.washi, tape, s.ws)} aria-hidden="true" />
      <span className={s.cover}>
        {cover && !coverFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" loading="lazy" onError={() => setCoverFailed(true)} />
        ) : (
          <span className={s.coverBlank} aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="32" cy="32" r="27" />
              <path d="M32 16c-6.6 0-11 4.6-11 10.4 0 7.8 11 17.6 11 17.6s11-9.8 11-17.6C43 20.6 38.6 16 32 16z" />
              <circle cx="32" cy="26.5" r="3.4" fill="currentColor" stroke="none" />
            </svg>
          </span>
        )}
      </span>
      <span className={s.cardName}>{route.name}</span>
      <span className={s.cardMeta}>
        <span>{getCreatorName(route.creator, isZh)}</span>
        <span className={s.num}>{length}</span>
      </span>
    </Link>
  );
}

/**
 * A few real routes creators made public for free, as postcards taped to the mat. The section
 * stays out of the page until they load, and for good when there are none.
 */
export function RealRoutes({ isZh, routes }: { isZh: boolean; routes: RouteCardData[] | null }) {
  if (!routes || routes.length === 0) return null;
  return (
    <section className={s.routes} aria-labelledby="routes-h">
      <div className={s.routesHead}>
        <div>
          <h2 id="routes-h">{isZh ? "精选路线里的真实路线" : "Real routes from Routes"}</h2>
          <p>{isZh ? "创作者免费公开的路线，点开就能看完整地图和每一站。" : "Free routes creators made public. Open one to see the full map and every stop."}</p>
        </div>
        <Link href="/travelPlans" className={s.routesAll}>
          {isZh ? "看全部精选路线" : "See all routes"}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </Link>
      </div>
      <ul className={s.cards}>
        {routes.map((route, i) => (
          <li key={route.id} className={s.rv} data-rv>
            <Postcard route={route} isZh={isZh} tape={TAPES[i % TAPES.length]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
