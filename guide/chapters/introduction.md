# Introduction

*Plan better. Image more. Waste less clear sky.*

Clear nights are rare, and much of the work happens before you go outside:
choosing a target worth the night, knowing when it clears the trees,
seeing what the Moon will do, and guessing how many subs you'll get before
dawn. Astryx helps you decide what to image, when to image it, and how long
to image it. It searches a database of over 15,000 deep-sky objects, works out
when each one is well placed from your location, builds an imaging plan for
the night, keeps a log of your imaging projects, and analyzes the ASIAir and
PHD2 logs from your sessions.

Everything starts at [astryx.tools](https://astryx.tools). From there you can
open the browser version and start using it right away, with nothing to
install, or go to the **Downloads** page for the desktop app, available for
Windows and Linux. On Linux there's a `.deb` package for Ubuntu-based
systems, and an AppImage: a single file that runs without being installed.
To use the AppImage, make it executable (in your file manager's file
properties, or with `chmod +x` and the file's name), then open it. If it
doesn't start and the message mentions FUSE, install your distribution's
FUSE 2 package. Both versions use the same target database. Each keeps your
own data separately: to move it from one to the other, make a backup in one
and restore it in the other. The web version is a preview: [The Web
Preview](#the-web-preview) lists what the desktop app adds.

::: {.note title="Quick Start"}
Add your observing location and your equipment, and Astryx is ready to use.
You don't need to read anything else first. [Getting
Started](getting-started.md) has the details.

Click **?** at the top of the sidebar, choose **Getting Started
tutorial**, and follow along. It
walks you through both steps and takes about ten minutes.
:::

## Getting Help as You Go

Most people learn Astryx by using it, and the app is built to help with
that. Every tutorial is listed under **Tutorials** in the **?** menu,
numbered in the order they're meant to be taken, starting with Getting
Started. Each one walks you through a single view in a few minutes, and
when it finishes it offers to start the next. If you take them in order, you'll have seen
everything Astryx does. If you leave a tutorial partway through, **Resume
tutorial**, with the tutorial's name under it, at the top of the **?** menu,
picks up where you stopped. It first asks
you to open the tutorial's view, or the menu or dialog you were in, so you
can resume from anywhere in Astryx. If an update has since removed the
step you stopped at, the tutorial starts again from the beginning.
Astryx remembers your place in one tutorial only: starting another one, or
finishing it, forgets it.

Every step shows "Step N of M" in its title bar. A step that waits for you to
click a control moves on by itself if that control goes away another way, for
example when you close its dialog with Esc.

Hold the pointer over a control and a tooltip explains what it does.

This guide is for when you want more than a tooltip: what a view is for, how
to read its results, and what to do next. [Recipes](recipes.md) walks through common jobs from
start to finish, and [Something Doesn't Look Right](troubleshooting.md)
explains the most common surprises. The [Glossary](appendix-glossary.md)
defines the terms.

This guide is part of Astryx. **User Guide** in the **?** menu opens it in
the main area, with its contents beside it. **Help for this screen**, or the
**F1** key, opens the part about the view or dialog in front of you, over
it, so you can read it and carry on where you were: a dialog stays open
with whatever you typed. Its links open other parts in the same window,
**Back** returns, and **Open in the User Guide** shows the whole chapter.
**User Guide (PDF)** opens the same guide as a PDF from astryx.tools, to
save or print.

To find something, type in the search box above the contents and press
Enter; **Ctrl+F** takes you there. Every section that holds all your words
is listed, the best matches first, and the words are marked in the text.
Press Enter again for the next match and Shift+Enter for the one before,
or use the arrow buttons. Put words in quotes to find them together, as
"horizon profile". A misspelt word is read as the nearest word in the
guide, and the list says so. **Contents** puts the contents back. Click a
picture to see it full size.

## What Do You Want to Do?

Start from your question and go to the view that answers it.

| I want to… | Go to |
|:---|:---|
| Find targets by name, type, size, or catalog | [Target Selection](target-selection.md) |
| Find targets that are well placed in a given month | [Target Selection](target-selection.md), Visibility filter |
| Keep a shortlist of targets I want to image | [To Do List](todo-list.md) |
| See when during the year a target is well placed | [Yearly Observability](yearly-observability.md) |
| See the year ahead for all my targets, or for the planets | [To Do List](todo-list.md), Year's Best and Planets' Year |
| See a target's altitude through one night, with the Moon and weather | [Daily Visibility](daily-visibility.md) |
| See how a target fits my camera's field of view | [Viewfinder](viewfinder.md) |
| Find out what is best to image on a given night | [Target Optimizer](target-optimizer.md) |
| Plan the order and timing of several targets in one night | [Sequence Planner](sequence-planner.md) |
| Keep track of imaging projects and sessions | [Imaging Log](imaging-log.md) |
| Find out what went wrong, or right, in a session | [Log Analysis](log-analysis.md) |
| Check cloud cover and light pollution | [Utilities](utilities.md) |
| Save my data, or move it to another computer | [Backup and Restore](backup-restore.md) |

## Who Astryx Is For

Astryx was built by an imager who uses one-shot-color cameras and an ASIAir,
and it works best for that kind of setup. If you image in mono, or control
your rig with NINA, most of Astryx works just as well for you, but you may
find gaps, particularly in the session details that the Imaging Log
records, and in Log Analysis, which reads ASIAir and PHD2 logs.

If you'd like Astryx to work better for mono or NINA imaging, please
describe what you need, or what you can contribute, in an issue at
[github.com/sparsileg/astryx/issues](https://github.com/sparsileg/astryx/issues).

## Your Data Stays With You

Whether you use the browser version or the desktop app, everything you enter is stored on your own
computer and nowhere else. No account is needed, and your targets, plans,
and logs are never sent to a remote server.

That also means nobody else can recover your data if it's lost. Use
**Backup** in the **⚙** menu regularly, or turn on automatic backups in
**Settings**.

::: why
In the web version, your data lives in the browser, and a browser can clear
it, for example when you clear its cache. Safari may delete it after a week
without a visit, so use a different browser for Astryx. The desktop app
keeps your data in its own database, which clearing a browser doesn't touch.
Either way, keep backups: a backup is the only copy that survives a failed
disk or a lost laptop.
:::

## The Web Preview

Astryx on the web is a preview of the desktop app. It plans a night just as
the desktop app does, but it keeps your data in the browser, and a browser
can clear that data at any time, without warning. A browser also can't
reach the files on your computer. From version 2.0, new features are
generally added to the desktop app only. Bugs in the web version are still
fixed, and a backup made in either version restores in the other; data from
desktop-only features stays behind when a desktop backup is restored on the
web. The most important differences are below. In the web version, **?** →
**Web Preview…** opens this section.

| The desktop app | The web preview |
|:------------------------------|:-------------------------------------------|
| Keeps your data in a database on your computer, which clearing the browser doesn't touch. | Keeps your data in the browser, which can clear it (see above). Astryx asks the browser to keep it; Safari ignores the request unless the site is added to the Dock or Home Screen. |
| Saves backups to a folder you choose, and deletes old automatic backups beyond the number you keep. | Saves backups to the browser's downloads folder, and keeps them all. |
| Charts minor planets in the To Do List and finds their close passes, with orbits it fetches from the Minor Planet Center. | Lists minor planets by name only: a browser can't fetch their orbits. |
| Lists the asteroids in the field of a planned or logged session, with about 700,000 orbits from JPL. | Shows a note in its place: the orbits are too large a file to keep in a browser. |
| Keeps when a session's first sub started and its last one ended, which the session's asteroid list needs. | Doesn't show these times. |
| Finds targets by the text of their imaging notes. | Finds the targets that have a note, but doesn't search its text. |
| Has a [command line](appendix-command-line.md) for scripts. | No command line. |
| Asks where to save a Viewfinder snapshot. | Saves it to the downloads folder. |
| Remembers its window's size and position. | Runs in the browser's window. |
| Checks for a newer version when you ask ([New Versions](#new-versions)). | Is always the latest version. |

To move to the desktop app, make a backup in the web version (**⚙** →
**Backup**), install the desktop app from the **Downloads** page at
[astryx.tools](https://astryx.tools), and restore the backup there.

Astryx works without an internet connection, which makes it useful in the
field. A few things need a connection when you use them: the weather
forecast in Daily Visibility, the sky images in the Viewfinder, the
cloud and light-pollution websites that Utilities opens, the Wikipedia
links in a target's details, the minor planets' orbits (desktop app only,
from the Minor Planet Center), the asteroids' orbits (desktop app only, from
JPL), updates to the target database, and the check for a new version of
Astryx (desktop app only, from GitHub). These
send only your location's coordinates, or the target's position, name or
designation. Sky images you've
already viewed are kept for about two weeks, so they still work offline.
This guide is part of Astryx and works offline too; only **User Guide
(PDF)** opens from astryx.tools and needs a connection.

## New Versions

The web version is always the latest. In the desktop app, **?** → **Check
for a New Version…** asks GitHub, where Astryx is published, for the newest
version. It says **You have the latest version**, or **Version … is
available** with an **Open downloads page** button, which opens the page in
your browser.

Astryx checks for a new version of itself only when you choose this, and
never installs one: download the new version and install it over the old one.
Your data stays as it is. New versions of the target database are separate
(see [Check for Target Updates](admin-tools.md)).

## Moving Around

The sidebar on the left lists the views. Above them are the color theme and
text size, the window size (desktop app only), the location you're observing from, and the **Current Target** button. Below
them is the list of your **Pinned Targets**, with a small page beside each one that has an
[imaging note](target-selection.md). Drag the sidebar's right edge
to widen or narrow it, and double-click the edge to return to the default
width. The arrow at its top collapses it to give the views more room.

### The Current Target

Several views work on one target at a time: the Current Target, whose name
is on the button at the top of the sidebar. Daily Visibility, Yearly
Observability, and the Viewfinder all show it, so you pick a target once and
then move between those views. To change the Current Target:

- In Target Selection, click a target in the results list.
- Click a target in the [To Do List](todo-list.md).
- Click a target's name under **Pinned Targets** in the sidebar.
- Click **Daily Visibility** on a Target Optimizer result card.

The first three also open the target's **Target Details** window, with its
designations, size, coordinates, and observability, and the **Pin** and
**Add to To Do List** buttons (see [Finding Targets](target-selection.md)).
Click the **Current Target** button to open it again.

In Daily Visibility, Yearly Observability, and the Viewfinder, clicking a
pinned target doesn't open Target Details; the view switches to it at once.
Click between your Pinned Targets to compare them.

Two buttons at the top of the sidebar open the menus ([Setup and
Maintenance](admin-tools.md) has both). **⚙** holds **Settings**, your
locations and equipment, [Backup and Restore](backup-restore.md), and
target database maintenance. **?** holds the tutorials, this guide (in
Astryx and as a PDF), help for the screen you're on, **About Astryx**, and in the desktop app
**Check for a New Version…**.
