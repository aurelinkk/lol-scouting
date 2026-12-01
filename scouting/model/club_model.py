"""Modèle « recrue d'un top club de 2e division » : probabilité qu'un joueur de 2e ou
3e division rejoigne la saison suivante un club du haut tiers de la 2e division de
sa région (Galions, KC Blue, Solary, G2 NORD... en Europe ; l'équivalent en LCK CL,
NACL...), venant d'un autre club.

Pour scouter comme un club d'ERL, pas seulement comme un club de LEC : un club qui
vise le titre et l'EMEA Masters recrute aussi des joueurs confirmés, plus âgés,
solides à l'international (Ruep et Carry, duo bot / support turc, chez Galions en
2027), que le modèle de montée en 1re division ne met pas en avant.

- Joueurs : 2e et 3e division, au moins pm.MIN_GAMES parties, pas en 1re division.
- Cible : la saison suivante, joueur principal d'un club du haut tiers de la 2e
  division de sa région (classement des clubs par score moyen de leurs joueurs, la
  saison du recrutement), et ce n'est pas son club actuel.
- Variables : celles du modèle de montée (score, rang, forme, âge, expérience,
  international, niveau du club, stats clés...) + score à l'EMEA Masters.
- Même méthode et même validation que le modèle de montée.

Appelé par promotion_model.py (python scout.py modele) : bloc « club » de
web/data/promotion_model.json.
"""
import io
import contextlib

import numpy as np
import pandas as pd

from scouting.model import promotion_model as pm

TOP_SHARE = 1 / 3
# Niveaux de club (division, puis rang du club dans sa division d'après le score moyen
# de ses joueurs) : un club recrute des joueurs de son niveau. KC Blue Stars (LFL2) est
# aussi fort que des clubs d'ERL1, mais n'attire pas NightSlayer : la division compte.
BANDS = {
    "erl1_top": "Haut de la 2e division",
    "erl1": "Reste de la 2e division",
    "erl2_top": "Haut de la 3e division",
    "erl2": "Reste de la 3e division",
}


def club_table(df):
    """(région, saison, équipe) -> (division, rang en % dans sa division)."""
    low = df[df["tier"].isin(["ERL1", "ERL2"])]
    team = low.groupby(["region", "season", "team", "tier"]).agg(power=("final", "mean"), n=("id", "size")).reset_index()
    team = team[team["n"] >= 3].sort_values("n").drop_duplicates(["region", "season", "team"], keep="last")
    team["pct"] = team.groupby(["region", "season", "tier"])["power"].rank(pct=True, ascending=False)
    return {(r, s, t): (tier, p) for r, s, t, tier, p in zip(team["region"], team["season"], team["team"], team["tier"], team["pct"])}


def band_of(tier, pct):
    if tier == "ERL1":
        return "erl1_top" if pct <= TOP_SHARE else "erl1"
    if tier == "ERL2":
        return "erl2_top" if pct <= 0.5 else "erl2"
    return None


def club_ranks(df):
    """(région, saison, équipe) -> rang en pourcentage parmi les clubs de 2e division."""
    return {k: p for k, (tier, p) in club_table(df).items() if tier == "ERL1"}


def labels_for(df, d, band="erl1_top", table=None):
    """1 si le joueur est, la saison suivante, joueur principal d'un club de ce niveau
    (autre que le sien). Niveau du club : celui de la saison du recrutement (sinon la
    suivante). Pour la dernière saison : inconnu (NaN)."""
    table = table or club_table(df)
    main = df.sort_values("games", ascending=False).drop_duplicates(["region", "season", "id"])
    nxt = {(r, s, i): t for r, s, i, t in zip(main["region"], main["season"], main["id"], main["team"])}
    last = int(df["season"].max())
    y = []
    for r, s, i, team in zip(d["region"], d["season"], d["id"], d["team"]):
        if s >= last:
            y.append(np.nan)
            continue
        t2 = nxt.get((r, s + 1, i))
        info = (table.get((r, s, t2)) or table.get((r, s + 1, t2))) if t2 else None
        y.append(float(bool(info) and t2 != team and band_of(*info) == band))
    return np.array(y, dtype=float)


def bands(df, d, X):
    """Un modèle par niveau de club (grille réduite) : chance de signer dans un club de
    ce niveau la saison suivante. Pour la page Besoins : candidats réalistes d'un club."""
    table = club_table(df)
    last = int(d["season"].max())
    seasons = sorted(s for s in d["season"].unique() if s < last)
    recent = [s for s in seasons if s >= pm.RECENT_FROM] or seasons
    old = [s for s in seasons if s not in recent]
    ev = d["season"].isin(recent).to_numpy()
    Xn = X.to_numpy()
    base_cols = [c for c in ("Score dans son poste", "Rang dans son poste") if c in X] + [c for c in X if c.startswith("Région")]
    cur = (d["season"] == last).to_numpy()
    out = {"labels": BANDS, "models": {}, "teams": {}}
    for band in BANDS:
        y = labels_for(df, d, band, table)
        train = (d["season"] < last).to_numpy() & ~np.isnan(y)
        yv = np.nan_to_num(y)
        best = None
        for w_old in ((0.5, 1.0) if old else (1.0,)):
            sw = np.where(d["season"].isin(old), w_old, 1.0) * train
            for lam in (3, 10, 30):
                m = pm.metrics(yv[ev], pm.backtest(d, yv, Xn, lam, recent, sw)[ev], d[ev])
                if best is None or m["logloss"] < best[0]["logloss"]:
                    best = (m, lam, w_old)
        _, lam, w_old = best
        sw = np.where(d["season"].isin(old), w_old, 1.0) * train
        p_cv = pm.backtest(d, yv, Xn, lam, recent, sw)
        if pm.lgb is not None:
            p_cv = (p_cv + pm.backtest(d, yv, Xn, lam, recent, sw, boost=True)) / 2
        cv = pm.metrics(yv[ev], p_cv[ev], d[ev])
        baseline = pm.metrics(yv[ev], pm.backtest(d, yv, X[base_cols].to_numpy(), 10, recent, sw)[ev], d[ev])
        fit = train & (sw > 0)
        p_cur = pm.Logit(lam).fit(Xn[fit], yv[fit], sw[fit]).predict(Xn[cur])
        if pm.lgb is not None:
            p_cur = (p_cur + pm.lgbm_predict(pm.lgbm_fit(Xn[fit], yv[fit], sw[fit]), Xn[cur])) / 2
        players = {}
        for (r, i), p in zip(zip(d.loc[cur, "region"], d.loc[cur, "id"]), p_cur):
            players.setdefault(r, {})[i] = round(float(p), 3)
        out["models"][band] = {"label": BANDS[band], "signings": int(yv[train].sum()), "auc": cv["auc"],
                               "baseline_auc": baseline["auc"], "players": players}
        print(f"  Recrue {BANDS[band].lower()} : {int(yv[train].sum())} arrivées apprises ; "
              f"validation AUC {cv['auc']:.3f} (score seul {baseline['auc']:.3f})")
    # Niveau de chaque club la dernière saison (pour la page Besoins)
    for (r, s, t), (tier, p) in table.items():
        if s == last:
            out["teams"].setdefault(r, {})[t] = band_of(tier, p)
    return out


def features(d, with_stats=True):
    X, rank = pm.features(d, with_stats)
    X["Score à l'EMEA Masters / international"] = d["em_score"].fillna(0).clip(-2, 2).to_numpy() * (d["em_games"].fillna(0) > 0)
    return X, rank


def build(verbose=False):
    with contextlib.redirect_stdout(io.StringIO()):
        df, _, _ = pm.load("top")
    d = pm.add_club_strength(pm.eligible(df, "top"))
    acad = pm.academies(df)
    d["academy"] = [acad.get((r, s, t), False) for r, s, t in zip(d["region"], d["season"], d["team"])]
    y = labels_for(df, d, "erl1_top")
    last = int(d["season"].max())
    train = (d["season"] < last).to_numpy() & ~np.isnan(y)
    yv = np.nan_to_num(y)
    seasons = sorted(d.loc[train, "season"].unique())
    recent = [s for s in seasons if s >= pm.RECENT_FROM] or seasons
    old = [s for s in seasons if s not in recent]
    ev = d["season"].isin(recent).to_numpy()

    results = {}
    for with_stats in (False, True):
        Xa = features(d, with_stats)[0].to_numpy()
        for w_old in (pm.OLD_WEIGHTS if old else [1.0]):
            sw = np.where(d["season"].isin(old), w_old, 1.0) * train
            for lam in (1, 3, 10, 30):
                p = pm.backtest(d, yv, Xa, lam, recent, sw)
                results[(with_stats, lam, w_old)] = pm.metrics(yv[ev], p[ev], d[ev])
    with_stats, lam, w_old = min(results, key=lambda k: results[k]["logloss"])
    sw = np.where(d["season"].isin(old), w_old, 1.0) * train
    X, rank = features(d, with_stats)
    cols = list(X.columns)
    Xn = X.to_numpy()
    mix = pm.lgb is not None
    p_cv = pm.backtest(d, yv, Xn, lam, recent, sw)
    if mix:
        p_cv = (p_cv + pm.backtest(d, yv, Xn, lam, recent, sw, boost=True)) / 2
    cv = pm.metrics(yv[ev], p_cv[ev], d[ev])
    # référence : le score seul
    base_cols = ["Score dans son poste", "Rang dans son poste"] + [c for c in cols if c.startswith("Région")]
    baseline = pm.metrics(yv[ev], pm.backtest(d, yv, X[base_cols].to_numpy(), 10, recent, sw)[ev], d[ev])
    fwd = (d["season"] == recent[-1]).to_numpy()
    fwd_tr = train & (d["season"] < recent[-1]).to_numpy() & (sw > 0)
    p_fwd = pm.Logit(lam).fit(Xn[fwd_tr], yv[fwd_tr], sw[fwd_tr]).predict(Xn[fwd])
    if mix:
        p_fwd = (p_fwd + pm.lgbm_fit_predict(Xn[fwd_tr], yv[fwd_tr], Xn[fwd], sw[fwd_tr])) / 2
    forward = pm.metrics(yv[fwd], p_fwd, d[fwd])

    fit = train & (sw > 0)
    model = pm.Logit(lam).fit(Xn[fit], yv[fit], sw[fit])
    boosters = pm.lgbm_fit(Xn[fit], yv[fit], sw[fit]) if mix else None
    cur = (d["season"] == last).to_numpy()
    p_cur = model.predict(Xn[cur])
    if mix:
        p_cur = (p_cur + pm.lgbm_predict(boosters, Xn[cur])) / 2
    contrib = model.contributions(Xn[cur])
    dc = d[cur].assign(p=p_cur)
    dc["prank"] = dc.groupby(["region", "role"])["p"].rank(ascending=False, method="first")
    players = {}
    for i, (idx, r) in enumerate(dc.iterrows()):
        c = contrib[i].copy()
        for j, name in enumerate(cols):  # regroupements, comme le modèle de montée
            if name.startswith("Rang ×"):
                c[cols.index("Rang dans son poste")] += c[j]
                c[j] = 0
            elif name == "Âge²":
                c[cols.index("Âge")] += c[j]
                c[j] = 0
            elif name == "1er de sa ligue":
                c[cols.index("Rang dans sa ligue")] += c[j]
                c[j] = 0
        factors = []
        for j in np.argsort(-np.abs(c)):
            if abs(c[j]) < 0.08:
                break
            name = cols[j]
            if name == "Score à l'EMEA Masters / international":
                text = ("Solide à l'EMEA Masters / l'international" if c[j] > 0 else "En difficulté à l'EMEA Masters") \
                    if X.loc[idx, name] != 0 else None
            else:
                text = pm.explain(name, r, X.loc[idx, name], c[j])
            if text and text not in [f[0] for f in factors]:
                factors.append([text, round(float(c[j]), 2)])
            if len(factors) == 4:
                break
        players.setdefault(r["region"], {})[r["id"]] = {
            "p": round(float(r["p"]), 4), "rank_role": int(r["prank"]), "factors": factors}

    coefs = sorted(((c_, round(float(w), 3)) for c_, w in zip(cols, model.w[1:])), key=lambda x: -abs(x[1]))
    band_models = bands(df, d, X)
    if verbose:
        for k, m in sorted(results.items()):
            print(f"  club stats={k[0]!s:5} lambda={k[1]:<3} poids anciens={k[2]:<5} AUC {m['auc']:.3f} logloss {m['logloss']:.4f}")
    print(f"  Modèle recrue top club : {int(yv[train].sum())} recrues apprises sur {int(train.sum())} joueurs "
          f"({', '.join(map(str, seasons))}) ; validation AUC {cv['auc']:.3f} (score seul {baseline['auc']:.3f}), "
          f"{cv['top3_share']:.0%} des recrues dans le top 3 prédit de leur poste ; test {recent[-1]} AUC {forward['auc']:.3f}")
    return {
        "season": last, "target": last + 1, "top_share": TOP_SHARE,
        "trained_on": [int(s) for s in seasons if s in recent or w_old > 0], "validated_on": [int(s) for s in recent],
        "model": "Régression logistique + LightGBM (moyenne)" if mix else "Régression logistique",
        "with_stats": with_stats, "lambda": lam, "old_weight": w_old,
        "validation": cv, "forward": forward, "baseline": baseline, "coefficients": coefs[:16], "players": players,
        "bands": band_models,
    }
