# Calendar Clock for ownCloud

The ownCloud Calendar app restyled as a round, zoomable clock. The centre face
shows the server time. The outer ring shows your events for the day, month or
year (scroll to zoom). Inner rings show:

- **Moon**: phase and % lit, a moon for every day of the month, new and full moons across the year
- **Zodiac**: Western sun signs with their exact start times
- **Solstices**: the seasons between solstices and equinoxes, with the exact moments marked
- **Chinese**: the Chinese zodiac year (animal, element, stem-branch) with its lunar months and Chinese New Year

Each ring can be shown or hidden with the buttons in the toolbar.

## Install

1. Copy this repository into your ownCloud `apps/` folder as `apps/calendarclock`
   (the folder name must match the app id `calendarclock`).
2. Run `occ app:enable calendarclock`.

Requires ownCloud 11 and PHP 8.3.

## Preview

Open [`preview/preview.html`](preview/preview.html) in a browser to try the clock
with sample events, no ownCloud needed. Screenshots are in [`preview/`](preview/).

![Day view on the December solstice](preview/solstice-day.png)

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.
