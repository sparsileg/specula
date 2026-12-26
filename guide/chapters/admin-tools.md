# Setup and Maintenance

::: {.note title="At a glance"}
The **⚙** button at the top of the sidebar opens the setup and data menu:
your settings, locations and equipment, backups, and the maintenance jobs
you do now and then. The **?** button beside it opens the tutorials and
this guide.
:::

## What You'll See

Click **⚙** at the top of the sidebar. The menu has three groups:

| Item | What it does |
|:------------------------------|:----------------------------------------------------|
| Settings | Defaults used across Astryx; see [Getting Started](getting-started.md). |
| Locations | Adds, changes, and removes your locations and their horizon profiles. |
| Equipment | Adds, changes, and removes telescopes, sensors, and filters. |
| Backup | Saves some or all of your data to a file; see [Backup and Restore](backup-restore.md). |
| Restore | Loads a backup file. |
| Maintenance | A submenu: **Recalculate Best Months**, **Check for Target Updates**, and **Reload Target Database**. |

You can also open Locations from **Manage locations…** at the foot of the
location list in the sidebar, and Equipment from **Manage equipment…** at
the foot of the telescope and sensor lists in the Viewfinder and the dust
mote calculator. [Getting Started](getting-started.md) covers both dialogs.

Click **?** for the tutorials: **Getting Started tutorial**, every tutorial
under **Tutorials**, and, when you left one partway through, **Resume
tutorial** with its name under it. **User Guide** opens this guide in
Astryx, **Help for this screen** (or **F1**) opens the part of it about the
view or dialog you're in, and **User Guide (PDF)** opens it as a PDF.
In the desktop app, **Check for a New Version…** says whether a newer
Astryx is out (see [New Versions](introduction.md#new-versions)).
**About Astryx** shows the versions and where your data is kept. See
[Getting Help as You Go](introduction.md#getting-help-as-you-go).

## Recalculate Best Months

Each target's **Best Month**, **Peak Altitude**, and **Observable** months
depend on where you are, so Astryx works them out for each of your
locations and stores them with the targets. The Visibility filter in
Target Selection, the To Do List's Best Month and Year's Best, and the summary
line in Yearly Observability all use them.

You rarely need to start this yourself. Astryx calculates Best Months on
its own when you choose a location in the sidebar that doesn't have them
yet, and when it starts; a message at the bottom of the screen shows the
progress.

When you change **Min Altitude** in Settings, Astryx calculates them again
for every location that has them, one location after another, without
asking. **Cancel** in the progress message stops the rest; Astryx finishes
them the next time it starts, or when you choose one of those locations in
the sidebar.

After Astryx's target database has been updated, it calculates them again
on its own for every location that had them, one location after another.

When you change a location's coordinates or time zone, Astryx calculates
its Best Months again as soon as you save.

To calculate them again yourself:

1. Click **⚙**, then **Maintenance**, then **Recalculate Best Months**.
2. Under **Location:**, choose a location, or **All Locations**.
3. Click **Calculate**.

A progress bar shows each target as it's done, with an estimate of the time
left. Click **Cancel** to stop; a location's Best Months are saved only
once it's finished.

When it's done, the dialog shows how many targets were checked, how many
are **Visible targets** from the location, and how many are **Not meeting
criteria**, that is, never well placed there.

[Best Month Calculation](appendix-best-months.md) explains how the months
are chosen.

::: why
Best Months take time to calculate: every target, for every night of the
year. Working them out once and storing them is what lets the Visibility
filter search all of the over 15,000 targets instantly.
:::

## Reload Target Database

Replaces every target with a fresh copy of the newest target database, the
same one **Check for Target Updates** would install. Astryx asks first, then
restarts and recalculates Best Months for every location that had them.
Your locations, equipment, Pinned Targets, To Do List, notes on targets, and
Imaging Log are kept.

Use it if the targets ever look wrong, for example after an import.

## Check for Target Updates

Astryx's target database is updated from time to time with corrections and
new objects. **Check for Target Updates** compares your copy with the
latest:

- "Target database is already up to date" means there's nothing to do.
- Otherwise Astryx downloads the new database and reloads. Best Months are
  then calculated again for every location that had them, starting with the
  one chosen in the sidebar. If the download or the save fails, your
  current target database is kept.

It needs an internet connection. The version of your target database is
the number after "t" at the bottom of the sidebar, for example "v1.132.0
d9 t1798264866" (s8 in place of d9 on the desktop app).

The desktop app also checks astryx.tools each time it starts. When a newer
target database is there, Astryx asks whether to update now. **Yes**
downloads it and reloads, and Best Months are calculated again as above.
**No** changes nothing, and Astryx asks again the next time it starts.
Offline, the check is skipped without a message.

## Related

- [Getting Started](getting-started.md): locations, horizon profiles, and
  equipment.
- [Best Month Calculation](appendix-best-months.md): how Best Months are
  chosen.
- [The Target Database](appendix-target-database.md): where the targets
  come from.
