import RegionMissing from "@/components/RegionMissing";
import TeamNeeds, { type Candidate } from "@/components/TeamNeeds";
import { MAX_AGE } from "@/lib/needs";
import { getMercato, getPlayers, getPromotionModel, getRankings, hasRegion } from "@/lib/data";
import { signedFromMercato } from "@/lib/mercato/signed";
import { publishedAbroad } from "@/lib/mercato/abroad";
import { type Region, REGION_INFO, REGIONS } from "@/lib/region";
import { convertScore } from "@/lib/world";

export const metadata = { title: "Besoins · LoL Scouting" };

const POOL_PER_ROLE = 150;
const FOREIGN_PER_ROLE = 10;

/** Données de la page Besoins (réutilisées par la page équipe) */
export function needsData(region: Region) {
  const mercato = getMercato(region);
  if (!mercato) return null;
  // Viviers : joueurs de la dernière saison, par poste, les mieux classés d'abord
  const rankings = getRankings(region);
  const season = Math.max(...rankings.map((r) => r.season));
  const model = getPromotionModel();
  const upOf = model?.players[region] ?? {};
  const clubOf = model?.club?.players[region] ?? {};
  const bandModels = model?.club?.bands?.models;
  const bandsOf = (id: string) =>
    bandModels
      ? (Object.fromEntries(Object.entries(bandModels).map(([b, m]) => [b, m.players[region]?.[id]])) as Candidate["bands"])
      : undefined;
  const byRole = new Map<string, Candidate[]>();
  for (const r of rankings
    .filter((x) => x.season === season && x.games >= 8)
    .sort((a, b) => b.final - a.final)) {
    const list = byRole.get(r.role) ?? [];
    // les mieux classés, plus tous les joueurs de 1re division (ceux sans club
    // sont toujours proposés, même un peu plus bas)
    // (plus les joueurs que les modèles mettent en avant, même plus bas au score)
    const bestBand = Math.max(0, ...Object.values(bandsOf(r.id) ?? {}).map((x) => x ?? 0));
    if (list.length >= POOL_PER_ROLE && r.tier !== "LEC" && (clubOf[r.id]?.p ?? 0) < 0.2 && (upOf[r.id]?.p ?? 0) < 0.1 && bestBand < 0.12) continue;
    list.push({
      id: r.id, name: r.name, role: r.role, team: r.current_team || r.team, league: r.league_code, tier: r.tier,
      final: r.final, age: r.age, country: r.country, photo: r.photo,
      up: upOf[r.id]?.p, club: clubOf[r.id]?.p, bands: bandsOf(r.id),
    });
    byRole.set(r.role, list);
  }

  // Imports possibles : les meilleurs joueurs disponibles des autres régions
  // suivies (sans club pour la saison suivante d'après leur mercato), par poste,
  // avec leur score ramené à l'échelle de cette région (score mondial)
  const foreign = REGION_INFO[region].top === "LCK"
    ? []
    : REGIONS.filter((r2) => r2 !== region && hasRegion(r2)).map((r2) => {
        const taken = new Set(Object.keys(signedFromMercato(getMercato(r2)?.teams ?? [], r2)));
        const rows = getRankings(r2);
        const last = Math.max(...rows.map((x) => x.season));
        const byRole: Record<string, Candidate[]> = {};
        for (const r of rows
          .filter((x) => x.season === last && x.games >= 8 && !taken.has(x.id) && (x.age === undefined || x.age <= MAX_AGE))
          .sort((a, b) => b.final - a.final)) {
          const list = (byRole[r.role] ??= []);
          if (list.length >= FOREIGN_PER_ROLE) continue;
          // Score ramené à l'échelle de la région affichée (score mondial)
          const converted = convertScore(r.final, r2, region, last, r.tier);
          if (converted === null) continue;
          list.push({
            id: r.id, name: r.name, role: r.role, team: r.current_team || r.team, league: r.league_code, tier: r.tier,
            final: converted, regional: r.final, age: r.age, country: r.country, photo: r.photo, region: r2,
          });
        }
        return { region: r2, label: REGION_INFO[r2].short, byRole };
      });

  // Nationalité des joueurs des effectifs (y compris ceux venus d'une autre région)
  const countries: Record<string, string> = {};
  for (const r of REGIONS) {
    if (!hasRegion(r)) continue;
    for (const p of Object.values(getPlayers(r))) if (p.country && !countries[p.name]) countries[p.name] = p.country;
  }

  return {
    season: mercato.season,
    generated: mercato.generated,
    teams: mercato.teams,
    pool: Object.fromEntries(byRole) as Record<string, Candidate[]>,
    countries,
    foreign,
    // signatures dans les autres régions (Noah -> BNK FEARX) : plus proposés
    abroad: publishedAbroad(region),
    // niveau de chaque club (haut / reste de la 2e ou 3e division) et libellés
    teamBands: model?.club?.bands?.teams[region] ?? {},
    bandLabels: model?.club?.bands?.labels,
    rankSeason: season,
  };
}

export default function BesoinsPage({ region }: { region: Region }) {
  if (!hasRegion(region)) return <RegionMissing region={region} />;
  const R = REGION_INFO[region];
  const data = needsData(region);
  if (!data) return <p className="text-sm text-ink-3">Pas de mercato exporté pour cette région.</p>;
  const { season: mercatoSeason, rankSeason: season } = data;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Besoins des équipes · {mercatoSeason}</h1>
        <p className="text-sm text-ink-2">
          Pour chaque équipe de la ligue choisie ({R.top} ou 2e division), les postes encore à pourvoir ou pas officialisés pour{" "}
          {mercatoSeason}, et les meilleurs joueurs disponibles à ce poste (classement {season} de l&apos;onglet Données), joueurs
          de {R.top} sans club compris. Tri au choix : score, chance de montée en {R.top} (prospects), ou chance d&apos;être recruté
          par un top club de 2e division (joueurs confirmés pour gagner tout de suite). Suit le mercato en direct.
        </p>
        <p className="mt-1 hidden text-xs text-ink-3 md:block">
          {region === "kr"
            ? "La LCK ne prend aucun import : seuls les joueurs coréens sont proposés."
            : `Règle de Riot : au moins 3 résidents dans le cinq de départ, donc 2 imports au plus. Quand les places sont prises, les imports ne sont plus proposés.${
                region === "na" || region === "br"
                  ? " LCS et CBLOL 2026 : un Brésilien est un import en LCS, un Nord-Américain un import au CBLOL ; les joueurs d'Amérique latine comptent comme résidents dans les deux (exception 2026-2027)."
                  : ""
              }`}{" "}
          Origine d&apos;après la nationalité ; exceptions (double nationalité, résidence acquise) dans{" "}
          <code>web/data/residency.json</code>.
        </p>
      </div>
      <TeamNeeds
        region={region}
        season={data.season}
        generated={data.generated}
        teams={data.teams}
        pool={data.pool}
        countries={data.countries}
        foreign={data.foreign}
        abroad={data.abroad}
        teamBands={data.teamBands}
        bandLabels={data.bandLabels}
      />
    </div>
  );
}
