"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar, TeamLogo } from "./Images";
import { IMPORT_LIMIT, MAX_AGE } from "@/lib/needs";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { MercatoSlot, MercatoTeam } from "./MercatoBoard";
import { fmtScore } from "@/lib/format";
import type { ClubBand } from "@/lib/data";
import { contractsFromMercato, mergeSigned, type Signed, signedFromMercato } from "@/lib/mercato/signed";
import { useLiveMercato } from "@/lib/mercato/useLive";
import { isResident, originLabel, originOf } from "@/lib/origin";
import { playerLink, type Region, REGION_INFO, teamLink } from "@/lib/region";

export interface Candidate {
  id: string;
  name: string;
  role: string;
  team: string;
  league: string;
  tier: string;
  final: number;
  age?: number;
  country?: string;
  photo?: string;
  /** Joueur d'une autre région (imports possibles) */
  region?: Region;
  /** Score dans sa propre région (final est alors ramené à l'échelle de la région affichée) */
  regional?: number;
  /** Chance de montée en 1re division / d'être recruté par un top club de 2e division (modèles) */
  up?: number;
  club?: number;
  /** Chance de signer dans un club de chaque niveau (haut / reste de la 2e ou 3e division) */
  bands?: Partial<Record<ClubBand, number>>;
}

type SortKey = "fit" | "final" | "up" | "club";
const SORTS: { key: SortKey; label: string; hint: string }[] = [
  { key: "fit", label: "Recrues réalistes", hint: "Chance de signer dans un club du même niveau que ce club (haut ou reste de la 2e / 3e division), d'après les vraies arrivées 2020-2025" },
  { key: "final", label: "Score", hint: "Les meilleurs au score cette saison" },
  { key: "up", label: "Prospects 1re division", hint: "Chance de montée en 1re division (modèle de montée)" },
  { key: "club", label: "Recrue top club 2e division", hint: "Chance d'être recruté par un club du haut de la 2e division (Galions, KC Blue, Solary...)" },
];
const AGES: { value: number | null; label: string }[] = [
  { value: null, label: "tous" }, { value: 19.99, label: "≤ 19" }, { value: 21.9, label: "≤ 21" }, { value: 23.9, label: "≤ 23" }, { value: MAX_AGE, label: "≤ 26" },
];

const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
const SHORT_LIST = 5;
const LONG_LIST = 10;

type Need = "open" | "rumor" | "contract" | "official";
const NEED: Record<Need, { label: string; color: string }> = {
  open: { label: "à pourvoir", color: "var(--critical)" },
  rumor: { label: "rumeur", color: "var(--gold)" },
  contract: { label: "sous contrat, sans rumeur de départ", color: "var(--accent)" },
  official: { label: "officiel", color: "var(--good)" },
};

function needOf(s: MercatoSlot): Need {
  if (!s.after) return "open";
  if (s.right === "in" || s.status.includes("confirmé") || s.status === "manuel") return "official";
  if (s.status.includes("rumeur")) return "rumor";
  return "contract";
}

const short = (n: string) => n.replace(/\s*\(.*\)$/, "");

export default function TeamNeeds({
  region,
  season,
  generated,
  teams: baseTeams,
  pool,
  countries,
  foreign = [],
  abroad = {},
  teamBands = {},
  bandLabels,
  only,
}: {
  region: Region;
  season: number;
  generated?: string;
  teams: MercatoTeam[];
  pool: Record<string, Candidate[]>;
  countries: Record<string, string>;
  /** Meilleurs joueurs disponibles des autres régions, par poste */
  foreign?: { region: Region; label: string; byRole: Record<string, Candidate[]> }[];
  /** Signatures dans les mercatos des autres régions */
  abroad?: Record<string, Signed>;
  /** Niveau de chaque club (dernière saison) et libellés des niveaux */
  teamBands?: Record<string, ClubBand>;
  bandLabels?: Record<ClubBand, string>;
  /** Page équipe : n'afficher que cette équipe (le reste du mercato sert pour les joueurs déjà signés) */
  only?: string[];
}) {
  const R = REGION_INFO[region];
  const limit = IMPORT_LIMIT[region];

  // Mercato rafraîchi en ligne (même logique que Rosters / Données)
  const { live } = useLiveMercato(region, generated);
  const liveTeams = live?.mercato.teams ?? null;

  const all = liveTeams ?? baseTeams;
  const signed = useMemo(() => mergeSigned(signedFromMercato(all, region), abroad), [all, region, abroad]);
  const contracts = useMemo(() => contractsFromMercato(all), [all]);
  // Ligue affichée : 1re division d'abord, puis 2e, puis 3e division
  const leagues = useMemo(() => {
    const rank = (tier?: string) => ({ LEC: 0, ERL1: 1, ERL2: 2 })[tier ?? ""] ?? 3;
    const tierOf = new Map(all.map((t) => [t.league, t.tier]));
    return [...new Set(all.map((t) => t.league))].sort((a, b) =>
      a === R.top ? -1 : b === R.top ? 1 : rank(tierOf.get(a)) - rank(tierOf.get(b)) || a.localeCompare(b));
  }, [all, R.top]);
  const [league, setLeague] = useState(R.top);
  const topTeams = only
    ? all.filter((t) => only.includes(t.team) || (t.former_team && only.includes(t.former_team)))
    : all.filter((t) => t.league === league);
  const lowLeague = (topTeams[0]?.tier ?? "LEC") !== "LEC";
  // Tri et âge : prospects / score pour la 1re division, recrues de top club pour la 2e division
  const [sortBy, setSortBy] = useState<SortKey | null>(null);
  const sortKey: SortKey = sortBy ?? (lowLeague ? "fit" : "final");
  // Niveau d'un club : calculé sur la dernière saison, sinon d'après sa division
  const bandOf = (t: MercatoTeam): ClubBand | null =>
    t.tier === "LEC" ? null : teamBands[t.team] ?? (t.former_team ? teamBands[t.former_team] : undefined) ?? (t.tier === "ERL2" ? "erl2" : "erl1");
  const [ageMax, setAgeMax] = useState<number | null | undefined>(undefined);
  const maxAge = ageMax === undefined ? (lowLeague ? null : MAX_AGE) : ageMax;
  const valueOf = (c: Candidate, band: ClubBand | null) =>
    sortKey === "final" ? c.final : sortKey === "fit" ? (band ? c.bands?.[band] ?? -1 : c.up ?? -1) : (c[sortKey] ?? -1);
  const shownValue = (c: Candidate, band: ClubBand | null) =>
    sortKey === "fit" ? (band ? c.bands?.[band] : c.up) : sortKey === "final" ? undefined : c[sortKey];

  const countryOfName = (name: string): string | undefined =>
    Object.values(pool).flat().find((c) => c.name === name)?.country ?? countries[name] ?? countries[short(name)];

  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [more, setMore] = useState<Record<string, boolean>>({});

  const openCount = topTeams.reduce((n, t) => n + t.slots.filter((s) => ROLES.includes(s.role) && !s.after).length, 0);

  return (
    <div className="space-y-4">
      {!only && (
        <div className="-mx-4 px-4 md:mx-0 md:px-0">
          <div className="scroll-row md-wrap gap-1" role="tablist" aria-label="Ligue">
            {leagues.map((l) => (
              <button
                key={l}
                role="tab"
                aria-selected={l === league}
                onClick={() => setLeague(l)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors md:py-1 ${
                  l === league ? "border-accent bg-accent/15 text-ink" : "border-border text-ink-2 hover:border-accent hover:text-ink"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="scroll-row md-wrap -mx-4 items-center gap-2 px-4 text-xs text-ink-2 md:mx-0 md:px-0">
        <span className="uppercase tracking-wide text-ink-3">Proposer</span>
        {SORTS.map((o) => (
          <button
            key={o.key}
            onClick={() => setSortBy(o.key)}
            title={o.hint}
            aria-pressed={sortKey === o.key}
            className={`rounded-full border px-2.5 py-0.5 transition-colors ${
              sortKey === o.key ? "border-accent bg-accent/15 text-ink" : "border-border hover:border-accent hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
        <span className="ml-2 uppercase tracking-wide text-ink-3">Âge</span>
        {AGES.map((a) => (
          <button
            key={a.label}
            onClick={() => setAgeMax(a.value)}
            aria-pressed={maxAge === a.value}
            className={`rounded-full border px-2.5 py-0.5 transition-colors ${
              maxAge === a.value ? "border-accent bg-accent/15 text-ink" : "border-border hover:border-accent hover:text-ink"
            }`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-2">
        <span>
          <b className="text-ink">{openCount}</b> poste{openCount > 1 ? "s" : ""} à pourvoir en {only ? R.top : league}
          {liveTeams && " · mercato à jour en ligne"}
        </span>
        <label className="flex cursor-pointer items-center gap-2">
          <Checkbox checked={showAll} onCheckedChange={(v) => setShowAll(v === true)} />
          Proposer aussi des joueurs pour les postes pas encore officialisés
        </label>
        <span className="flex items-center gap-3">
          {(Object.keys(NEED) as Need[]).map((k) => (
            <span key={k} className="flex items-center gap-1 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full" style={{ background: NEED[k].color }} />
              {NEED[k].label}
            </span>
          ))}
        </span>
      </div>

      <div className={only ? "grid gap-3" : "grid gap-3 lg:grid-cols-2"}>
        {topTeams.map((t) => {
          const slots = ROLES.map((role) => t.slots.find((s) => s.role === role)).filter(Boolean) as MercatoSlot[];
          const roster = slots.flatMap((s) => [s.after, ...(s.after_extra ?? [])]).filter(Boolean).map((p) => p!.name);
          const imports = roster.filter((n) => !isResident(countryOfName(n), n, region));
          const band = bandOf(t);
          return (
            <section key={t.team} className="card p-3">
              <header className="mb-2 flex items-center gap-2">
                <TeamLogo team={t.team} src={t.logo} size={20} />
                <h2 className="font-semibold">
                  {only ? t.team : <Link href={teamLink(region, t.team)} className="hover:underline">{t.team}</Link>}
                </h2>
                {band && bandLabels && (
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink-2" title="Niveau du club (division et rang de ses joueurs au score) : les candidats « réalistes » sont ceux qui signent dans des clubs de ce niveau">
                    {bandLabels[band]}
                  </span>
                )}
                <span
                  className="ml-auto rounded border border-border px-1.5 py-0.5 text-[11px] text-ink-3"
                  title={imports.length ? `Imports : ${imports.map(short).join(", ")}` : "Aucun import"}
                >
                  {lowLeague ? `${imports.length} non-résident${imports.length > 1 ? "s" : ""}` : limit === 0 ? "aucun import autorisé" : `imports ${imports.length}/${limit}`}
                </span>
              </header>
              <ul className="divide-y divide-border">
                {slots.map((s) => {
                  const need = needOf(s);
                  const key = `${t.team}|${s.role}`;
                  const expanded = open[key] ?? (need === "open" || (showAll && need !== "official"));
                  // places d'import restantes si ce poste change de titulaire
                  const others = imports.filter((n) => !s.after || n !== s.after.name).length;
                  const importOk = limit > 0 && others < limit;
                  const taken = new Set(roster.map(short));
                  // Disponibles : pas de club pour la saison suivante dans le mercato (officiel,
                  // rumeur, ou contrat sans rumeur de départ ni remplaçant). Un joueur sous
                  // contrat mais remplacé (ex : Poby chez NAVI) reste proposé.
                  const available = (pool[s.role] ?? [])
                    .filter((c) => !taken.has(short(c.name)) && !signed[c.id])
                    .filter((c) => maxAge === null || c.age === undefined || c.age <= maxAge)
                    .filter((c) => lowLeague || importOk || isResident(c.country, c.name, region))
                    .sort((a, b) => valueOf(b, band) - valueOf(a, band));
                  const n = more[key] ? LONG_LIST : SHORT_LIST;
                  const top = available.slice(0, n);
                  // joueurs de 1re division sans club : toujours proposés, même plus bas
                  const freeTop = available.filter((c) => c.tier === "LEC" && !top.includes(c)).slice(0, 3);
                  const candidates = [...top, ...freeTop];
                  return (
                    <li key={s.role} className="py-1.5">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="w-14 shrink-0 text-xs uppercase text-ink-3">{s.role}</span>
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: NEED[need].color }} title={NEED[need].label} />
                        <span className={s.after ? "" : "text-ink-3"}>
                          {s.after ? [s.after, ...(s.after_extra ?? [])].map((p) => short(p.name)).join(" / ") : "?"}
                        </span>
                        <span className="text-xs text-ink-3">
                          {need === "contract" && s.after_end ? `contrat → ${s.after_end.slice(0, 4)}` : need !== "official" ? NEED[need].label : ""}
                        </span>
                        {s.options && <span className="truncate text-xs text-ink-3" title={s.options}>· {s.options}</span>}
                        {need !== "official" && (
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => setOpen((o) => ({ ...o, [key]: !expanded }))}
                            className="ml-auto"
                            aria-expanded={expanded}
                          >
                            {expanded ? "masquer" : "options"}
                            <ChevronDownIcon className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
                          </Button>
                        )}
                      </div>
                      {expanded && (
                        <ol className="mt-1 space-y-0.5 pl-16">
                          {candidates.map((c) => {
                            const o = originOf(c.country, c.name);
                            const ct = contracts[c.id];
                            const year = ct ? Number(ct.end.slice(0, 4)) : null;
                            return (
                              <li key={c.id} className="flex items-center gap-2 text-xs">
                                <Avatar name={c.name} src={c.photo} size={18} />
                                <Link href={playerLink(region, c.id)} className="font-medium text-ink hover:underline">
                                  {short(c.name)}
                                </Link>
                                {o && !isResident(c.country, c.name, region) && (
                                  <span
                                    className="rounded px-1 text-[10px] font-semibold"
                                    style={{ background: `var(--origin-${o.toLowerCase()})`, color: "var(--origin-ink)" }}
                                    title={`Import · ${c.country}`}
                                  >
                                    {originLabel(o, c.country)}
                                  </span>
                                )}
                                {c.tier === "LEC" && (
                                  <span className="shrink-0 rounded border border-border px-1 text-[10px] text-ink-2" title={`Joueur de ${R.top} sans club pour ${season}`}>
                                    {R.top} sans club
                                  </span>
                                )}
                                <span className="truncate text-ink-3">
                                  {c.team} · {c.league}
                                  {c.age !== undefined && ` · ${c.age} ans`}
                                </span>
                                {ct && year !== null && (
                                  <span
                                    className="shrink-0"
                                    style={year <= season - 1 ? { color: "var(--good)" } : { color: "var(--gold)" }}
                                    title={`Contrat avec ${ct.team} jusqu'au ${ct.end.split("-").reverse().join("/")}`}
                                  >
                                    {year <= season - 1 ? "fin de contrat" : `sous contrat → ${year}`}
                                  </span>
                                )}
                                {shownValue(c, band) !== undefined && (
                                  <span
                                    className="ml-auto shrink-0 rounded px-1 text-[10px] font-semibold tabular-nums"
                                    style={{ background: `color-mix(in srgb, ${sortKey === "up" || (sortKey === "fit" && !band) ? "var(--gold)" : "var(--series-3)"} 35%, transparent)` }}
                                    title={
                                      sortKey === "fit"
                                        ? band && bandLabels ? `Chance de signer dans un club du niveau « ${bandLabels[band]} »` : "Chance de montée en 1re division"
                                        : sortKey === "up" ? "Chance de montée en 1re division" : "Chance d'être recruté par un top club de 2e division"
                                    }
                                  >
                                    {Math.round(shownValue(c, band)! * 100)} %
                                  </span>
                                )}
                                <span className={`${shownValue(c, band) === undefined ? "ml-auto " : ""}shrink-0 font-semibold tabular-nums`}>{fmtScore(c.final)}</span>
                              </li>
                            );
                          })}
                          {!candidates.length && <li className="text-xs text-ink-3">Aucun joueur disponible trouvé.</li>}
                          {available.length > SHORT_LIST && (
                            <li>
                              <Button variant="link" size="sm" className="text-[11px]" onClick={() => setMore((m) => ({ ...m, [key]: !m[key] }))}>
                                {more[key] ? "voir moins" : `voir le top ${LONG_LIST}`}
                              </Button>
                            </li>
                          )}
                          {!lowLeague && limit > 0 && !importOk && (
                            <li className="text-[11px] text-ink-3">Places d&apos;import prises : imports non proposés.</li>
                          )}
                          {!lowLeague && importOk && foreign.some((f) => f.byRole[s.role]?.length) && (
                            <li className="pt-1.5">
                              <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                                Imports possibles · {limit - others} place{limit - others > 1 ? "s" : ""}
                              </div>
                              {foreign
                                .flatMap((f) => (f.byRole[s.role] ?? []).map((c) => ({ c, f })))
                                .filter(({ c }) => !taken.has(short(c.name)))
                                .sort((a, b) => b.c.final - a.c.final)
                                .slice(0, more[key] ? LONG_LIST : SHORT_LIST)
                                .map(({ c, f }) => {
                                  const o = originOf(c.country, c.name);
                                  return (
                                    <div key={`${f.region}-${c.id}`} className="flex items-center gap-2 py-0.5 text-xs">
                                      <span className="w-8 shrink-0 rounded bg-surface-2 text-center text-[10px] font-semibold text-ink-2" title={`Joueur classé en ${f.label}`}>
                                        {f.label}
                                      </span>
                                      <Avatar name={c.name} src={c.photo} size={18} />
                                      <Link href={playerLink(f.region, c.id)} className="font-medium text-ink hover:underline">
                                        {short(c.name)}
                                      </Link>
                                      {o && !isResident(c.country, c.name, region) ? (
                                        <span
                                          className="rounded px-1 text-[10px] font-semibold"
                                          style={{ background: `var(--origin-${o.toLowerCase()})`, color: "var(--origin-ink)" }}
                                          title={`Import · ${c.country}`}
                                        >
                                          {originLabel(o, c.country)}
                                        </span>
                                      ) : (
                                        <span className="rounded border border-border px-1 text-[10px] text-ink-3" title={`Nationalité ${c.country ?? "?"} : ne prend pas de place d'import`}>
                                          pas un import
                                        </span>
                                      )}
                                      <span className="truncate text-ink-3">
                                        {c.team} · {c.league}
                                        {c.age !== undefined && ` · ${c.age} ans`}
                                      </span>
                                      <span
                                        className="ml-auto shrink-0 font-semibold tabular-nums"
                                        title={c.regional !== undefined ? `${fmtScore(c.regional)} dans le classement ${f.label}, soit ${fmtScore(c.final)} à l'échelle ${R.top}` : undefined}
                                      >
                                        {fmtScore(c.final)}
                                      </span>
                                    </div>
                                  );
                                })}
                              <div className="text-[10px] text-ink-3">
                                Scores ramenés à l&apos;échelle {R.top} d&apos;après les résultats internationaux de chaque région : comparables aux joueurs ci-dessus.
                              </div>
                            </li>
                          )}
                        </ol>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
