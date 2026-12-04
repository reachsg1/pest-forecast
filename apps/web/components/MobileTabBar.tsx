"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./ui";

const TABS = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/map", label: "지도", icon: "map" },
  { href: "/farm", label: "내 농장", icon: "farm" },
  { href: "/weather", label: "날씨", icon: "cloud" },
  { href: "/pests", label: "병해충", icon: "bug" },
] as const;

/** 휴대폰 폭에서만 보이는 하단 바로가기(자주 쓰는 메뉴 5개). 나머지 메뉴는 홈 화면과 상단 메뉴 단추에 있다 */
export default function MobileTabBar() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  return (
    <nav aria-label="바로가기" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur md:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map((t) => {
          const on = active(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined} className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${on ? "font-semibold text-brand-600" : "text-slate-500"}`}>
                <Icon name={t.icon} className="h-5 w-5" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
