# Calendar Clock for ownCloud

The ownCloud Calendar app restyled as a round, zoomable clock. The centre face
shows the server time. The outer ring shows your events for the day, month or
year (scroll to zoom). Inner rings show:

- **Moon**: phase and % lit, a moon for every day of the month, new and full moons across the year
- **Zodiac**: Western sun signs with their exact start times
- **Solstices**: the seasons between solstices and equinoxes, with the exact moments marked
- **Chinese**: the Chinese zodiac year (animal, element, stem-branch) with its lunar months and Chinese New Year

Each ring can be shown or hidden with the buttons in the toolbar.

![Day view on the December solstice](preview/solstice-day.png)

## Installation

### Requirements

- ownCloud 11
- PHP 8.3
- Shell access to the server, as the user that runs the web server (often `www-data`)

In the commands below, `/var/www/owncloud` is the ownCloud folder. Change it to
match your server, and run `occ` as the web server user, for example
`sudo -u www-data php occ ...`.

### 1. Get the app into `apps/calendarclock`

The folder **must** be named `calendarclock`, because that is the app id.
Any other name (for example `cloud-calendar-clock` or `calendar-clock`) makes
ownCloud fail to load the app.

**Option A: clone from Git**

```sh
cd /var/www/owncloud/apps
sudo -u www-data git clone https://git.save-internet.com/save-internet/cloud-calendar-clock.git calendarclock
```

**Option B: from a release tarball**

```sh
cd /var/www/owncloud/apps
sudo -u www-data tar xzf /path/to/calendarclock-2.3.0.tar.gz
```

The tarball already contains a `calendarclock/` folder.

Then check that the files belong to the web server user:

```sh
sudo chown -R www-data:www-data /var/www/owncloud/apps/calendarclock
```

### 2. Enable the app

```sh
cd /var/www/owncloud
sudo -u www-data php occ app:enable calendarclock
```

Or, as an admin in the web interface: **Settings → Admin → Apps**, show
disabled apps, and enable **Calendar Clock**.

### 3. Open it

Calendar Clock appears in the app menu (top left). It uses the same CalDAV
calendars as the stock Calendar app, so your existing calendars and events show
up straight away. The **Classic view** button in the corner switches to the
usual grid, and **Clock view** switches back.

## Updating

**Git:**

```sh
cd /var/www/owncloud/apps/calendarclock
sudo -u www-data git pull
cd /var/www/owncloud
sudo -u www-data php occ upgrade
```

**Tarball:** delete `apps/calendarclock`, extract the new tarball in its place,
then run `sudo -u www-data php occ upgrade`.

A new version number can make ownCloud show an "update needed" page until
`occ upgrade` (or the web updater) has run. After updating, reload the page
with Ctrl+F5 (Cmd+Shift+R on a Mac) so the browser fetches the new files.

## Moving from the old `calendar-clock` app (2.2.0 and earlier)

Versions up to 2.2.0 used the app id `calendar-clock`, which caused an
**Internal Server Error**. To move to this version:

1. Delete the old folder: `sudo rm -rf /var/www/owncloud/apps/calendar-clock`.
   Don't try to disable it with `occ` first, because `occ` can crash on it too.
2. Install this version as described above.
3. Optional clean-up of the old app's settings:
   `sudo -u www-data php occ config:app:delete calendar-clock enabled`

## Uninstalling

```sh
cd /var/www/owncloud
sudo -u www-data php occ app:disable calendarclock
sudo rm -rf apps/calendarclock
```

Your calendars and events are stored by ownCloud's CalDAV server, not by this
app, so they stay put.

## Troubleshooting

- **Internal Server Error:** check that the folder is named `calendarclock`
  and that no old `calendar-clock` folder is left in `apps/`. Then look at the
  newest lines of the ownCloud log:

  ```sh
  sudo -u www-data php occ log:owncloud   # shows where the log file is
  tail -n 50 /var/www/owncloud/data/owncloud.log
  ```

  Look for `calendarclock`, `Class "OCA\...` not found, `ResourceNotFoundException`
  or `Error PHP`. The web server's PHP error log can also help.
- **"App can't be installed because of unfulfilled dependencies":** the server
  doesn't match the requirements above (ownCloud 11, PHP 8.3).
- **The clock doesn't show, only the classic grid:** click **Clock view** in the
  corner, then hard-reload the page (Ctrl+F5).
- **A ring is missing:** turn it back on with the Moon, Zodiac, Solstices or
  Chinese buttons in the toolbar. The choice is saved per browser.

## Preview

Open [`preview/preview.html`](preview/preview.html) in a browser to try the clock
with sample events, no ownCloud needed. Screenshots are in [`preview/`](preview/).

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.
