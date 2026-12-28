# Shasta ski forecast

A seven-day ski weather page for Mt. Shasta Ski Park. Personal and non-commercial. Not affiliated with the park.

Site: https://mikaelwitte.github.io/shasta-ski-forecast/

- `index.html`: the page. It shows a saved forecast if `data/latest.json` is missing.
- `scripts/update.mjs`: collects forecasts, station data, lift status, chain controls and alerts.
- `.github/workflows/update.yml`: runs hourly and publishes to GitHub Pages.
- `log/`: hourly gauge data from Old Ski Bowl and one forecast per day, used for verification.

To update by hand: Actions > Update forecast > **Run workflow**.

## Verification
Each morning's next-day liquid range (82 GEFS and ECMWF members) is scored against the Old Ski Bowl gauge at 7,617 ft.
After 15 wet days the page offers a station-adjusted range: sum of observed / sum of forecast medians, limited to 0.5 to 2.
Gauges under-catch snow in wind, so treat the factor as provisional.

## Sources
Open-Meteo (CC BY 4.0) from NOAA GFS, GEFS, NBM and ECMWF; National Weather Service; Mount Shasta Avalanche Center;
Mt. Shasta Ski Park; Caltrans CWWP2.
