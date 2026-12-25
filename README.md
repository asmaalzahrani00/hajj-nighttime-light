# Hajj Nighttime-Light Series: Makkah and the Holy Sites (2016–2026)

Code and data supporting the manuscript:

> Alzahrani AA, Salman AS (in review) A Data-Quality-Aware Spatiotemporal Data-Mining Framework for Monitoring Mass-Gathering Infrastructure with VIIRS Nighttime Light: Eleven Hajj Seasons in Makkah (2016–2026). Earth Science Informatics. https://doi.org/[to be added]

## Overview

This repository contains the workflow used to derive seasonal nighttime-light
radiance for Makkah and its holy sites (Mina, Muzdalifah and Arafat) across
eleven Hajj seasons (2016–2026) from NASA Black Marble VNP46A2, and to analyse
its spatiotemporal patterns.

## Repository contents

| File | Description |
|---|---|
| `hajj_ntl_gee.js` | Google Earth Engine script: seasonal radiance, reliability fields and grid export |
| `ArcGIS_workflow.md` | ArcGIS Pro steps and parameters: spatial autocorrelation, space-time cube, Emerging Hot Spot Analysis |
| `hajj_ntl_trends.py` | Python: site means, percentage difference, correlation with pilgrim counts, urban-control adjustment, Sen's slope, Mann–Kendall and FDR |
| `data/Study_area_Makkah.zip` | Study-area boundary (~1,207 km²), Shapefile |
| `data/Holy_sites.zip` | Boundaries of Mina, Muzdalifah and Arafat (ZONE_ID 1–3), Shapefile |
| `data/grid_v9_sites.xlsx` | Input table for `hajj_ntl_trends.py` (6,371 cells with site codes) |
| `data/hlri_cells.xls` | HLRI values and recovery classes for the 222 holy-site cells |
| HLRI | Computed in ArcGIS Pro with Calculate Field; see Section 6 of `ArcGIS_workflow.md` |

## How to reproduce

1. **Study area.** Upload `data/Study_area_Makkah.zip` to your Earth Engine
   assets (Assets → New → Shape files), then update `STUDY_AREA_ASSET` in
   `hajj_ntl_gee.js`.
2. **Earth Engine.** Paste `hajj_ntl_gee.js` into the
   [Code Editor](https://code.earthengine.google.com), click **Run**, then run
   both tasks in the **Tasks** tab. The outputs are saved to Google Drive:
   - `hajj_ntl_grid_v9` (Shapefile): `CellID`, `NTL_2016`…`NTL_2026`,
     `ARID_NDVI`, `VALID_MIN`, `VALID_MEAN`
   - `NTL_mean_Hajj_2016_2026` (GeoTIFF)
3. **ArcGIS Pro.** Follow `ArcGIS_workflow.md`, using `hajj_ntl_grid_v9` as
   input.
4. **Trend tests.** From the repository folder, run `python hajj_ntl_trends.py` (it reads `data/grid_v9_sites.xlsx`). Outputs: `v9_means.csv` and
   `v9_cell_trends_fdr.csv`, plus summaries printed in the console.
5. **HLRI.** See Section 6 of `ArcGIS_workflow.md`; results are in `data/hlri_cells.xls`.

## Key processing choices

- **Window:** 9 nights, from Arafah−5 to Arafah+3 (inclusive).
- **Radiance:** mean of `Gap_Filled_DNB_BRDF_Corrected_NTL`. Pixels below
  10 nW·cm⁻²·sr⁻¹ and water pixels are masked and stored as 0 in the grid.
- **Reliability:** number of nights with `Mandatory_Quality_Flag = 0` per
  pixel and season. This field is informational and is not used to mask data.

## Requirements

- Google Earth Engine account
- ArcGIS Pro 3.8.1 with the Space Time Pattern Mining toolbox
- Python 3 with pandas, numpy, openpyxl and SciPy (results produced with SciPy 1.18.1)

## Data sources

- Román MO et al (2018) NASA's Black Marble nighttime lights product suite.
  Remote Sens Environ 210:113–143. https://doi.org/10.1016/j.rse.2018.03.017
- Copernicus Sentinel-2 Level-2A (Harmonized), via Google Earth Engine
- Pekel JF et al (2016) High-resolution mapping of global surface water and
  its long-term changes. Nature 540:418–422. https://doi.org/10.1038/nature20584

## Citation

If you use this code, please cite the article above and this repository:
https://doi.org/10.5281/zenodo.25631602

## License

MIT
