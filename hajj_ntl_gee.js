// =====================================================================
// Hajj Nighttime-Light Series, Makkah and the Holy Sites (2016-2026)
// Google Earth Engine script - data extraction and grid export
//
// Associated manuscript:
//   A Data-Quality-Aware Spatiotemporal Data-Mining Framework for Monitoring Mass-Gathering Infrastructure with VIIRS Nighttime Light: Eleven Hajj Seasons in Makkah (2016-2026)
//   Alzahrani AA, Salman AS (in review). Earth Science Informatics. DOI: [to be added]
//
// Data:
//   - NASA Black Marble VNP46A2 (VIIRS/DNB, Suomi NPP), daily, ~463 m
//     Band: Gap_Filled_DNB_BRDF_Corrected_NTL (primary radiance series)
//   - Sentinel-2 SR Harmonized (NDVI, informational field only)
//   - JRC Global Surface Water (water mask)
//
// Method summary:
//   1. Study area: single dissolved polygon (~1,207 km2) combining the
//      built-up Makkah districts, the Haram and Holy-Sites legal
//      boundaries and the protected Hima zones.
//   2. Seasonal window: 9 nights, from Arafah-5 to Arafah+3 (inclusive).
//   3. Seasonal radiance: mean of the gap-filled band over the window.
//      Pixels < 10 nW cm-2 sr-1 and water pixels are masked; masked
//      pixels are stored as 0 in the exported grid.
//   4. Reliability: number of nights with Mandatory_Quality_Flag = 0
//      (high-quality persistent) per pixel and season. Reported as
//      VALID_MIN and VALID_MEAN across seasons; NOT used to mask data.
//   5. Export: native VIIRS pixel grid with one field per season.
//
// Outputs (Tasks tab -> Google Drive):
//   hajj_ntl_grid_v9         SHP grid: CellID, NTL_2016..NTL_2026,
//                            ARID_NDVI, VALID_MIN, VALID_MEAN
//   NTL_mean_Hajj_2016_2026  GeoTIFF, mean seasonal radiance
//
// The exported grid is the input to the ArcGIS Pro workflow
// (space-time cube, Emerging Hot Spot Analysis) described in
// ArcGIS_workflow.md.
//
// License: MIT
// =====================================================================

// ---------- 1) STUDY AREA ---------------------------------------------
// Replace with the public asset path, or upload the study-area boundary
// provided in this repository (data/Study_area_Makkah) as your own asset.
var STUDY_AREA_ASSET = 'projects/makkah-510319/assets/Study_area_Makkah';
var studyArea = ee.FeatureCollection(STUDY_AREA_ASSET);
var aoi = studyArea.geometry();

Map.centerObject(aoi, 11);
Map.addLayer(studyArea.style({color: 'red', fillColor: 'ff000022'}), {}, 'Study area');

// Sanity checks
print('Study area features:', studyArea.size());
print('Study area bounds:', aoi.bounds());
print('Study area km2:', aoi.area(100).divide(1e6));   // expect ~1207

// ---------- 2) HAJJ CALENDAR (day of Arafah, Umm al-Qura) -------------
var arafah = {
  2016: '2016-09-11', 2017: '2017-08-31', 2018: '2018-08-20',
  2019: '2019-08-10', 2020: '2020-07-30', 2021: '2021-07-19',
  2022: '2022-07-08', 2023: '2023-06-27', 2024: '2024-06-15',
  2025: '2025-06-05', 2026: '2026-05-26'
};
var YEARS = Object.keys(arafah).map(Number);

// 9 inclusive nights: Arafah-5 ... Arafah+3 (end date is exclusive)
function getWindow(year) {
  var d = ee.Date(arafah[year]);
  return {start: d.advance(-5, 'day'), end: d.advance(4, 'day')};
}

// ---------- 3) SEASONAL RADIANCE (gap-filled band) --------------------
var COL = ee.ImageCollection('NASA/VIIRS/002/VNP46A2');
var GAP_BAND = 'Gap_Filled_DNB_BRDF_Corrected_NTL';
var RAD_MIN = 10;   // uninhabited-pixel threshold (nW cm-2 sr-1)

var water = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence');
var waterMask = water.lt(50).unmask(1);

function preprocessGapFilled(year) {
  var w = getWindow(year);
  var sel = COL.filterDate(w.start, w.end).filterBounds(aoi);
  var img = sel.select(GAP_BAND).mean().clip(aoi);
  img = img.updateMask(img.gte(RAD_MIN)).updateMask(waterMask);
  return img.rename('rad').set('year', year, 'n_images', sel.size());
}

// ---------- 4) RELIABILITY: HIGH-QUALITY NIGHT COUNT ------------------
// Mandatory_Quality_Flag: 0 = high-quality persistent, 1 = high-quality
// ephemeral, 2 = poor quality, 255 = no retrieval. Only flag 0 is counted.
function qaValidDays(year) {
  var w = getWindow(year);
  var sel = COL.filterDate(w.start, w.end).filterBounds(aoi);
  var good = sel.map(function (img) {
    return img.select('Mandatory_Quality_Flag').eq(0);
  });
  return good.sum().rename('valid_d' + year).clip(aoi);
}
var validDayImgs = YEARS.map(qaValidDays);
var validStack = ee.Image.cat(validDayImgs);
var validMin  = validStack.reduce(ee.Reducer.min()).rename('VALID_MIN');
var validMean = validStack.reduce(ee.Reducer.mean()).rename('VALID_MEAN');

// ---------- 5) ARID-LAND FIELD: SENTINEL-2 NDVI P90 (informational) ---
var s2Ndvi = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(aoi).filterDate('2017-01-01', '2026-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10))
  .map(function (i) { return i.normalizedDifference(['B8', 'B4']).rename('ndvi'); });
var aridNdvi = s2Ndvi.reduce(ee.Reducer.percentile([90])).clip(aoi).rename('ARID_NDVI');

// ---------- 6) PREVIEW -------------------------------------------------
var vis = {min: 0, max: 300, palette: ['black', 'purple', 'orange', 'yellow', 'white']};
Map.addLayer(preprocessGapFilled(2019), vis, 'NTL 2019 (gap-filled)', false);
Map.addLayer(preprocessGapFilled(2024), vis, 'NTL 2024 (gap-filled)', false);
Map.addLayer(validMin, {min: 0, max: 9, palette: ['red', 'yellow', 'green']}, 'Min valid nights (all seasons)', false);

// ---------- 7) SEASONAL STACK -----------------------------------------
var yearBands = [];
var stackImgs = [];
YEARS.forEach(function (y) {
  yearBands.push('NTL_' + y);
  // Masked pixels (below threshold or water) are stored as 0
  stackImgs.push(preprocessGapFilled(y).unmask(0).clip(aoi).rename('NTL_' + y));
});
var stack = ee.Image.cat(stackImgs)
  .addBands(aridNdvi)
  .addBands(validMin)
  .addBands(validMean);

var allFields = ['CellID'].concat(yearBands).concat(['ARID_NDVI', 'VALID_MIN', 'VALID_MEAN']);

// ---------- 8) GRID EXPORT (native VIIRS pixel grid) ------------------
var nativeProj = COL.first().select(GAP_BAND).projection();
var grid = aoi.coveringGrid(nativeProj).map(function (f) { return f.set('CellID', f.id()); });
print('Grid cells:', grid.size());

var gridVals = stack.reduceRegions({
  collection: grid, reducer: ee.Reducer.mean(),
  crs: nativeProj, scale: nativeProj.nominalScale(), tileScale: 4
}).filter(ee.Filter.notNull(yearBands));

print('Grid sample (field names <= 10 chars for SHP):', gridVals.limit(2));

Export.table.toDrive({
  collection: gridVals.select(allFields, null, true),
  description: 'hajj_ntl_grid_v9', fileFormat: 'SHP'
});

// ---------- 9) MEAN SEASONAL RADIANCE RASTER (for mapping) ------------
var meanNTL = ee.ImageCollection(
  YEARS.map(function (y) {
    return preprocessGapFilled(y).unmask(0).clip(aoi);
  })
).mean().rename('NTL_mean');

Map.addLayer(meanNTL, vis, 'Mean Hajj NTL 2016-2026');

Export.image.toDrive({
  image: meanNTL.toFloat(),
  description: 'NTL_mean_Hajj_2016_2026',
  region: aoi,
  scale: 463.83,
  crs: 'EPSG:4326',
  maxPixels: 1e9
});
