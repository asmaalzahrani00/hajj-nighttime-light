# -*- coding: utf-8 -*-
"""
Hajj nighttime-light analysis (v9 grid, 2016–2026)
Per-site means, percentage difference (PD), correlations with pilgrim counts,
urban-control ratio, Sen's slope, Mann–Kendall test and Benjamini–Hochberg FDR.

Associated manuscript:
  Alzahrani AA, Salman AS (in review). Earth Science Informatics. DOI: [to be added]

Requirements: Python 3, pandas, numpy, scipy (>= 1.11 for false_discovery_control;
              results were produced with SciPy 1.18.1), openpyxl
Input : data/grid_v9_sites.xlsx  (exported from ArcGIS: CellID, ZONE_ID, NTL_2016 … NTL_2026)
        Built by spatially joining hajj_ntl_grid_v9 (6,371 cells) with the
        holy-site boundaries.
        ZONE_ID: 1 = Mina, 2 = Muzdalifah, 3 = Arafat, empty = outside the holy sites
Output: v9_means.csv, v9_cell_trends_fdr.csv (printed summaries in the console)

Notes:
  - Cells below the 10 nW·cm-2·sr-1 threshold are stored as 0 (see hajj_ntl_gee.js)
    and are included in the site means.
  - Urban control = cells outside the holy sites that are lit (> 0) in every season.
  - The FDR correction is applied across all cells; cells with a constant
    series (Mann–Kendall p = NaN) are set to p = 1 before the correction.
  - Mann–Kendall is computed as Kendall's tau between radiance and year.

License: MIT
"""
import numpy as np
import pandas as pd
from scipy import stats
from scipy.stats import false_discovery_control

INPUT = "data/grid_v9_sites.xlsx"     # change the path/name if needed

# ---------------------------------------------------------------- data
d = pd.read_excel(INPUT)
Y = np.arange(2016, 2027)
C = [f"NTL_{y}" for y in Y]
d["site"] = d["ZONE_ID"].map({1: "Mina", 2: "Muzdalifah", 3: "Arafat"}).fillna("Urban")

# Official pilgrim counts (GASTAT), 2016–2026
P = np.array([1862909, 2352122, 2371675, 2489406, 1000, 58745,
              926062, 1845045, 1833164, 1673230, 1707301], float)

# ---------------------------------------------------------------- site means
M = {}
for s in ["Arafat", "Mina", "Muzdalifah"]:
    M[s] = d.loc[d.site == s, C].mean().values
u = d.loc[d.site == "Urban", C]
M["Urban control"] = u[(u > 0).all(axis=1)].mean().values      # persistently lit cells only
M["Holy (3 sites)"] = d.loc[d.site != "Urban", C].mean().values
pd.DataFrame({s: np.round(v, 1) for s, v in M.items()}, index=Y).to_csv("v9_means.csv")

# ---------------------------------------------------------------- percentage difference
i2019 = 3
print("Percentage difference relative to 2019 (%)")
print(pd.DataFrame({s: np.round((v / v[i2019] - 1) * 100, 1) for s, v in M.items()}, index=Y))
print("\nPercentage difference relative to the 2016–2019 mean (%)")
print(pd.DataFrame({s: np.round((v / v[:4].mean() - 1) * 100, 1) for s, v in M.items()}, index=Y))

# ---------------------------------------------------------------- correlations with pilgrims
print("\nCorrelation with pilgrim counts")
keep = ~np.isin(Y, [2020, 2021])
for s, v in M.items():
    r, p = stats.pearsonr(P, v)
    rh, ph = stats.spearmanr(P, v)
    r2, p2 = stats.pearsonr(P[keep], v[keep])
    rh2, ph2 = stats.spearmanr(P[keep], v[keep])
    print(f"{s:15s} all: r={r:.2f} (p={p:.3f}) rho={rh:.2f} (p={ph:.3f}) | "
          f"excl. 2020–21: r={r2:.2f} (p={p2:.3f}) rho={rh2:.2f} (p={ph2:.3f})")

# ---------------------------------------------------------------- urban-control ratio
print("\nControl-adjusted PD (site / urban control, relative to 2019, %)")
for s in ["Arafat", "Mina", "Muzdalifah"]:
    ratio = M[s] / M["Urban control"]
    print(f"{s:11s}", " ".join(f"{x:+.1f}" for x in (ratio / ratio[i2019] - 1) * 100))

# ---------------------------------------------------------------- site-mean trend
print("\nSite-mean trend: Sen's slope and Mann–Kendall")
for s, v in M.items():
    slope = stats.theilslopes(v, Y)[0]
    tau, p = stats.kendalltau(Y, v)            # Mann–Kendall test = Kendall's tau against time
    print(f"{s:15s} Sen = {slope:+.2f} nW·cm-2·sr-1 yr-1   tau = {tau:.2f}   p = {p:.3f}")

# ---------------------------------------------------------------- per-cell trend + FDR
X = d[C].values.astype(float)
d["sen"] = [stats.theilslopes(x, Y)[0] for x in X]
mk = np.array([stats.kendalltau(Y, x) for x in X])
d["tau"], d["mk_p"] = mk[:, 0], mk[:, 1]
# constant series give p = NaN; treat them as non-significant before the FDR correction
d["q"] = false_discovery_control(d["mk_p"].fillna(1.0).values, method="bh")

sig_raw = (d.mk_p < 0.05) & (d.sen.abs() > 1)
sig_fdr = (d.q < 0.05) & (d.sen.abs() > 1)
print(f"\nCells with |slope| > 1 and p < 0.05 (uncorrected): {sig_raw.sum()}")
print(f"Cells with |slope| > 1 and q < 0.05 (FDR):         {sig_fdr.sum()} "
      f"({(sig_fdr & (d.sen > 0)).sum()} increasing, {(sig_fdr & (d.sen < 0)).sum()} decreasing)")
print("FDR-significant cells by site:")
print(d[sig_fdr].site.value_counts())
print("Minimum q in Arafat:", round(d.loc[d.site == "Arafat", "q"].min(), 3))

d[["CellID", "site", "sen", "tau", "mk_p", "q"]].to_csv("v9_cell_trends_fdr.csv", index=False)
print("\nSaved: v9_means.csv, v9_cell_trends_fdr.csv")
