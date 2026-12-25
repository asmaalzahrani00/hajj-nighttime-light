# ArcGIS Pro Workflow

Input: `hajj_ntl_grid_v9.shp` (exported by `hajj_ntl_gee.js`).
ArcGIS Pro version: 3.8.1

Parameters below are taken from the ArcGIS Pro geoprocessing history of the
project "Daily Nighttime Lights".

## 1. Prepare the data

1. Add `hajj_ntl_grid_v9.shp` to the map and project it to
   WGS 1984 UTM Zone 37N (tool: **Project**) → `hajj_grid_utm`
   (6,371 cells).
2. Convert the wide table (one field per season) into a long table with one
   record per cell per season (tool: **Transpose Fields**):

| Parameter | Value |
|---|---|
| Input table | `hajj_grid_utm` |
| Fields to transpose | `NTL_2016` … `NTL_2026` |
| Transposed field | `year_field` |
| Value field | `rad` |
| Attribute fields | `CellID`, `ARID_NDVI`, `VALID_MIN`, `VALID_MEAN` |
| Output | `hajj_grid_long` |

3. Add a date field `hajj_date` derived from `year_field` (tool:
   **Calculate Field**), and export the result as the cube input
   `hajj_grid_cube_input_v2` (6,371 cells × 11 seasons = 70,081 records).

## 2. Global spatial autocorrelation

Tool: **Spatial Autocorrelation (Global Moran's I)**

| Parameter | Value |
|---|---|
| Input field | `Mean_NTL` (mean seasonal radiance 2016–2026, from `hajj_ntl_grid_v9`) |
| Conceptualization of spatial relationships | FIXED_DISTANCE_BAND |
| Distance method | EUCLIDEAN_DISTANCE |
| Standardization | ROW |
| Distance band | 500 m |
| Result | Moran's I = 0.868, z = 97.93, p < 0.001 |

Sensitivity check: with a 1,000 m distance band, Moran's I = 0.709
(z = 158.07, p < 0.001).

## 3. Space-time cube

Tool: **Create Space Time Cube From Defined Locations**

| Parameter | Value |
|---|---|
| Input features | `hajj_grid_cube_input_v2` |
| Location ID | `CellID` |
| Temporal aggregation | NO_TEMPORAL_AGGREGATION |
| Time field | `hajj_date` |
| Time step interval | 1 year |
| Time step alignment | END_TIME |
| Variable | `rad`, empty bins filled with ZEROS |
| Output | `hajj_cube_v2.nc` |

Cube characteristics (from the tool messages): 6,371 locations, 11 time
steps (2016–2026), 70,081 observations, 0% estimated observations.
Overall data trend (Mann–Kendall on the whole cube): not significant
(statistic = 0.31, p = 0.76).

## 4. Emerging Hot Spot Analysis

Tool: **Emerging Hot Spot Analysis**, run at two neighbourhood distances
on the same cube:

| Parameter | Run 1 | Run 2 |
|---|---|---|
| Input space-time cube | `hajj_cube_v2.nc` | `hajj_cube_v2.nc` |
| Analysis variable | `RAD_NONE_ZEROS` | `RAD_NONE_ZEROS` |
| Conceptualization | FIXED_DISTANCE | FIXED_DISTANCE |
| Neighborhood distance | 500 m | 1,000 m |
| Neighborhood time step | 1 | 1 |
| Polygon analysis mask | none | none |
| Define global window | ENTIRE_CUBE | ENTIRE_CUBE |
| Output | `hajj_ehsa_v2_n500` | `hajj_ehsa_v2_n1000` |

## 5. Trend tests

Computed outside ArcGIS, in Python 3 with SciPy 1.18.1, on the seasonal
radiance of each cell (2016–2026):

| Test | SciPy function |
|---|---|
| Sen's slope (nW·cm⁻²·sr⁻¹ yr⁻¹) | `scipy.stats.theilslopes` |
| Mann–Kendall trend test (Kendall's τ between radiance and year) | `scipy.stats.kendalltau` |
| Benjamini–Hochberg FDR correction | `scipy.stats.false_discovery_control` |

Cells are flagged as a significant trend when FDR q < 0.05 and
|slope| > 1 nW·cm⁻²·sr⁻¹ yr⁻¹. Script: `hajj_ntl_trends.py`.

## 6. Hajj Light Recovery Index (HLRI)

Computed in ArcGIS Pro with **Calculate Field** (Python 3 expressions) on
the 500 m EHSA cells within the holy sites (`holy_hlri`). Results were
exported to `hlri_cells.xls`.

### 6.1 EHSA reliability weight (`EHSA_W`)

Expression: `w(!PATTERN!)`

```python
def w(p):
    if p is None:
        return 0.5
    p = p.lower()
    if "cold" in p:        return 0.5
    if "persistent" in p:  return 1.0
    if "intensifying" in p: return 0.9
    if "consecutive" in p: return 0.8
    if "new" in p:         return 0.7
    if "diminishing" in p: return 0.6
    if "oscillating" in p or "sporadic" in p: return 0.4
    if "historical" in p:  return 0.3
    return 0.5
```

| EHSA pattern | Weight |
|---|---|
| Persistent hot spot | 1.0 |
| Intensifying hot spot | 0.9 |
| Consecutive hot spot | 0.8 |
| New hot spot | 0.7 |
| Diminishing hot spot | 0.6 |
| No pattern detected, any cold spot, or missing | 0.5 |
| Oscillating or sporadic hot spot | 0.4 |
| Historical hot spot | 0.3 |

### 6.2 Index (`HLRI_2025`)

Expression: `h(!NTL_2025!, !NTL_2019!, !EHSA_W!)`

```python
def h(t, r, w):
    if t is None or r is None or r < 10:
        return None
    return (t / r) * w
```

HLRI = (NTL₂₀₂₅ / NTL₂₀₁₉) × EHSA_W. Cells with a 2019 baseline below
10 nW·cm⁻²·sr⁻¹ are excluded.

### 6.3 Recovery class (`REC_CLASS`)

Expression: `c(!HLRI_2025!, !EHSA_W!)`

```python
def c(h, w):
    if h is None: return "Excluded"
    return "Beyond 2019 level" if h > w else "Partial recovery"
```

In the manuscript, the "Partial recovery" class is reported as "Below 2019 level".

Because HLRI = ratio × EHSA_W, the condition `HLRI > EHSA_W` is equivalent
to NTL₂₀₂₅ > NTL₂₀₁₉. The class therefore records whether 2025 radiance
exceeded the 2019 level; the weight affects the ranking of cells, not the
class.

## 7. Outputs

- `hajj_ehsa_v2_n500`: EHSA pattern classification at 500 m (Figure 7a; HLRI weights)
- `hajj_ehsa_v2_n1000`: EHSA pattern classification at 1,000 m (Figure 7b; sensitivity test)
- `holy_hlri`: HLRI values and recovery classes for the 222 holy-site cells (Figure 8), exported as `data/hlri_cells.xls`
- `grid_v9_sites`: grid table with site codes (ZONE_ID), exported as `data/grid_v9_sites.xlsx` and used by `hajj_ntl_trends.py`
