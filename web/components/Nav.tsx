"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PopoverClose } from "@radix-ui/react-popover";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowLeftRightIcon, ChevronDownIcon, ChevronRightIcon, CodeXmlIcon, HomeIcon, MenuIcon, TrendingUpIcon, UsersIcon, XIcon,
} from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { link, REGION_INFO, type Region, REGIONS, regionFromPath, stripRegion } from "@/lib/region";

// Menus : les pages Ligues, Ladder et Analyses n'existent que pour l'Europe ;
// global : même page pour toutes les régions (pas de version /na)
type Item = { path: string; label: string; hint: string; eu_only?: boolean; global?: boolean };
const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Accueil",
    items: [
      { path: "/", label: "Indicateurs", hint: "Meilleurs prospects, niveau des régions et des ligues" },
      { path: "/ligues", label: "Ligues", hint: "Niveau de chaque ligue saison par saison", eu_only: true },
    ],
  },
  {
    label: "Joueurs",
    items: [
      { path: "/donnees", label: "Données", hint: "Classement complet, filtres, stats" },
      { path: "/comparer", label: "Comparer", hint: "Deux joueurs côte à côte, score mondial", global: true },
    ],
  },
  {
    label: "Mercato",
    items: [
      { path: "/rosters", label: "Rosters", hint: "Mercato en direct et effectifs" },
      { path: "/besoins", label: "Besoins", hint: "Postes à pourvoir et joueurs disponibles" },
      { path: "/montees", label: "Montées", hint: "Modèle de montée et montées passées" },
    ],
  },
  {
    label: "SoloQ",
    items: [
      { path: "/ladder", label: "Ladder", hint: "Ladder EUW et pros en soloQ", eu_only: true },
      { path: "/analyses", label: "Analyses", hint: "Analyse soloQ approfondie", eu_only: true },
    ],
  },
];
const SHARED = ["/", "/donnees", "/montees", "/rosters", "/besoins"];

/** Même page dans l'autre région (fiche joueur -> Données : les fiches sont propres à chaque région). */
function switchTo(pathname: string, target: Region): string {
  const path = stripRegion(pathname);
  if (SHARED.includes(path)) return link(target, path);
  if (path.startsWith("/joueurs/")) return link(target, "/donnees");
  if (path === "/comparer") return "/comparer";
  return link(target, "/");
}

export default function Nav() {
  const pathname = usePathname() ?? "/";
  const region = regionFromPath(pathname);
  const current = stripRegion(pathname);
  return (
    <>
      <div className="hidden shrink-0 rounded-full border border-border bg-surface-2/60 p-0.5 text-[11px] md:flex" role="group" aria-label="Région">
        {REGIONS.map((r) => (
          <Link
            key={r}
            href={switchTo(pathname, r)}
            title={REGION_INFO[r].name}
            aria-current={r === region ? "true" : undefined}
            className={`rounded-full px-2.5 py-1 font-semibold transition-colors ${
              r === region ? "bg-accent text-white shadow-[0_0_12px_-3px_var(--accent)]" : "text-ink-3 hover:text-ink"
            }`}
          >
            {REGION_INFO[r].short}
          </Link>
        ))}
      </div>
      <nav className="-mx-1 hidden min-w-0 items-center gap-0.5 overflow-x-auto px-1 text-sm [scrollbar-width:none] md:flex">
        {GROUPS.map((g) => {
          const items = g.items.filter((n) => region === "eu" || !n.eu_only);
          if (!items.length) return null;
          const hrefOf = (n: Item) => (n.eu_only || n.global ? n.path : link(region, n.path));
          const isActive = (n: Item) => (n.path === "/" ? current === "/" : current.startsWith(n.path));
          const active = items.some(isActive);
          const cls = `relative flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[13px] transition-colors hover:bg-surface-2 hover:text-ink sm:px-3 ${
            active ? "font-medium text-ink" : "text-ink-2"
          }`;
          const underline = active && (
            <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent shadow-[0_0_10px_var(--accent)]" />
          );
          // Un seul onglet dans la région (ex : Accueil hors Europe) : lien direct
          if (items.length === 1)
            return (
              <Link key={g.label} href={hrefOf(items[0])} aria-current={active ? "page" : undefined} className={cls}>
                {items[0].label}
                {underline}
              </Link>
            );
          const current_ = items.find(isActive);
          return (
            <Popover key={g.label}>
              <PopoverTrigger className={cls} aria-label={`Menu ${g.label}`}>
                {g.label}
                {current_ && <span className="text-ink-3">· {current_.label}</span>}
                <ChevronDownIcon className="size-3.5 text-ink-3" />
                {underline}
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-1.5">
                {items.map((n) => (
                  <PopoverClose asChild key={n.path}>
                    <Link
                      href={hrefOf(n)}
                      aria-current={isActive(n) ? "page" : undefined}
                      className={`block rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2 ${isActive(n) ? "bg-accent-soft" : ""}`}
                    >
                      <div className="text-sm font-medium text-ink">{n.label}</div>
                      <div className="text-[11px] text-ink-3">{n.hint}</div>
                    </Link>
                  </PopoverClose>
                ))}
              </PopoverContent>
            </Popover>
          );
        })}
      </nav>
    </>
  );
}

// ---------------------------------------------------------------------------
// Téléphone : région en menu déroulant dans l'en-tête, onglets en bas de l'écran

/** Choix de la région (téléphone) : bouton « EU ▾ » */
export function MobileRegion() {
  const pathname = usePathname() ?? "/";
  const region = regionFromPath(pathname);
  return (
    <Popover>
      <PopoverTrigger
        className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-surface-2/60 pl-3 pr-2 text-xs font-semibold text-ink md:hidden"
        aria-label={`Région : ${REGION_INFO[region].name}`}
      >
        {REGION_INFO[region].short}
        <ChevronDownIcon className="size-3.5 text-ink-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        {REGIONS.map((r) => (
          <PopoverClose asChild key={r}>
            <Link
              href={switchTo(pathname, r)}
              aria-current={r === region ? "true" : undefined}
              className={`flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-sm ${r === region ? "bg-accent-soft font-medium text-ink" : "text-ink-2"}`}
            >
              <span className="w-9 font-semibold">{REGION_INFO[r].short}</span>
              <span className="text-xs text-ink-3">{REGION_INFO[r].name}</span>
            </Link>
          </PopoverClose>
        ))}
      </PopoverContent>
    </Popover>
  );
}

const TABS: { path: string; label: string; icon: typeof HomeIcon; match: string[] }[] = [
  { path: "/", label: "Accueil", icon: HomeIcon, match: ["/", "/ligues"] },
  { path: "/donnees", label: "Joueurs", icon: UsersIcon, match: ["/donnees", "/joueurs", "/comparer"] },
  { path: "/rosters", label: "Mercato", icon: ArrowLeftRightIcon, match: ["/rosters", "/besoins", "/equipes"] },
  { path: "/montees", label: "Montées", icon: TrendingUpIcon, match: ["/montees"] },
];

/** Barre d'onglets en bas de l'écran (téléphone), comme une app ; « Plus » ouvre toutes les pages */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  const region = regionFromPath(pathname);
  const current = stripRegion(pathname);
  const [open, setOpen] = useState(false);
  const isOn = (m: string[]) => m.some((x) => (x === "/" ? current === "/" : current.startsWith(x)));
  const anyTab = TABS.some((t) => isOn(t.match));
  return (
    <>
      <nav
        aria-label="Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map((t) => {
            const on = isOn(t.match);
            const Icon = t.icon;
            return (
              <Link
                key={t.path}
                href={link(region, t.path)}
                aria-current={on ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium ${on ? "text-ink" : "text-ink-3"}`}
              >
                <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${on ? "bg-accent-soft text-accent" : ""}`}>
                  <Icon className="size-[19px]" strokeWidth={on ? 2.3 : 1.9} />
                </span>
                {t.label}
              </Link>
            );
          })}
          <button
            onClick={() => setOpen(true)}
            className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium ${!anyTab ? "text-ink" : "text-ink-3"}`}
            aria-label="Toutes les pages"
          >
            <span className={`grid h-7 w-12 place-items-center rounded-full ${!anyTab ? "bg-accent-soft text-accent" : ""}`}>
              <MenuIcon className="size-[19px]" />
            </span>
            Plus
          </button>
        </div>
      </nav>

      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] md:hidden" />
          <DialogPrimitive.Content
            className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-border bg-surface px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 shadow-2xl md:hidden"
            aria-describedby={undefined}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden />
            <div className="mb-2 flex items-center justify-between">
              <DialogPrimitive.Title className="text-base font-semibold">Toutes les pages</DialogPrimitive.Title>
              <DialogPrimitive.Close className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2" aria-label="Fermer">
                <XIcon className="size-5" />
              </DialogPrimitive.Close>
            </div>
            {GROUPS.map((g) => {
              const items = g.items.filter((n) => region === "eu" || !n.eu_only);
              if (!items.length) return null;
              return (
                <div key={g.label} className="mb-3">
                  <div className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{g.label}</div>
                  <div className="overflow-hidden rounded-2xl border border-border bg-surface-2/40">
                    {items.map((n) => {
                      const href = n.eu_only || n.global ? n.path : link(region, n.path);
                      const on = n.path === "/" ? current === "/" : current.startsWith(n.path);
                      return (
                        <Link
                          key={n.path}
                          href={href}
                          onClick={() => setOpen(false)}
                          className={`flex items-center gap-3 border-b border-border/60 px-3.5 py-3 last:border-0 ${on ? "bg-accent-soft" : ""}`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-medium text-ink">{n.label}</div>
                            <div className="truncate text-xs text-ink-3">{n.hint}</div>
                          </div>
                          <ChevronRightIcon className="size-4 shrink-0 text-ink-3" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <Link
              href="/technique"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2/40 px-3.5 py-3"
            >
              <CodeXmlIcon className="size-4 text-ink-3" />
              <div className="flex-1">
                <div className="text-[15px] font-medium text-ink">Technique</div>
                <div className="text-xs text-ink-3">Calcul du score, modèles, stack</div>
              </div>
              <ChevronRightIcon className="size-4 text-ink-3" />
            </Link>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
