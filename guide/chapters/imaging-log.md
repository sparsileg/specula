# Imaging Log

::: {.note title="At a glance"}
How much integration do you have on M 31 so far, and which nights did it
come from? The **Imaging Log** records what you've imaged. A **project** is one image
you're working toward, such as a single target or a mosaic, and each night
you spend on it is a **session**. **Programs** track a list of targets you
want to work through, such as the Messier catalog. **Reports** and
**Activity** show your progress.
:::

## What You'll See

Open **Imaging Log** in the sidebar. It has four tabs:

| Tab | What it holds |
|:-----------|:------------------------------------------------------------|
| Projects | Your projects, each with its sessions. |
| Programs | Lists of targets to work through, with your progress on each. |
| Reports | Summaries: which catalogs you've covered, progress on each program, and your projects by status. |
| Activity | A calendar of the nights you imaged. |

::: {.shot id="imaging-log-projects"}
The Projects tab with three project cards, one of them opened to show its
sessions table.
:::

## Projects

### Creating a Project

1. On the **Projects** tab, click **+ New Project**.
2. Type a **Project Name**, for example "Horsehead Nebula Region".
3. Under **Targets**, type part of a designation or common name, and click
   the target in the list. Add as many as the image covers; a mosaic or a
   field with several objects can have more than one.
4. Leave **Status** at **Planning**, or choose where the project stands.
5. Click **Save Project**.

A target's other designations appear next to it, for example "(also: NGC
1976)". **Remove** takes a target out of the project.

Add each object once, under any of its names. IC 410, Sh 2-236 and LBN 807
are all the Tadpole Nebula: a project on IC 410 counts as imaged for Sh 2-236
and LBN 807 too, in Programs and in Reports. Astryx doesn't let you add a
second name of an object already in the project; it tells you which name is
there. A project saved with two names of one object before Astryx checked
says so, in its form and with **Same object twice** on its card: remove the
extra names, or the object is counted more than once.

The project form also has:

- **Published Image Link**: a web address for the finished image, for
  example on AstroBin. It must start with http:// or https://.
- **Notes**: anything you want to remember about the project. Click
  **Expand** for a larger box.

### The Project Card

Each project is a card. Its lines show:

- the name, with a link to the published image if you added one,
- **Targets** and **Sessions**: how many of each,
- the integration so far, by filter, for example "L: 6.5h  Ha: 3.0h"
  (under an hour it's in minutes, "45m", and under a minute in seconds,
  "20s"),
- the **Status**, and the date the project was last changed (**Modified**).

**Edit Project** opens the project form again. **Delete Project** deletes
the project and all its sessions, after asking.

Click the card to open its **Imaging Sessions**: a table of the sessions,
oldest first, with each one's **Date**, **Filter**, **Exposures**,
**Integration**, and **Location**. Click the card again to close it.

### Status

A project moves through five steps:

| Status | Meaning |
|:----------------------|:------------------------------------------------|
| Planning | You haven't started imaging. |
| Acquiring Data | You're collecting exposures. |
| Acquisition Complete | You have all the data you want. |
| Processing | You're working on the image. |
| Completed | The image is finished. |

Only **Completed** projects count as imaged in Programs and Reports.

### Finding a Project

- **Search** finds projects by name or by target designation, including a
  target's other designations: "IC 410" finds a project on LBN 807. It
  searches all projects, whatever the Status filter says.
- **Status** shows projects at one status. It starts at **All But
  Completed**, so finished projects are out of the way; choose **All
  Statuses** to see everything.
- **Sort By** orders the list by **Last Modified** (newest or oldest),
  **Name** (A-Z or Z-A), or **Status**.

## Sessions

### Adding a Session

1. Click a project to open it, then click **+ Add Session**.
2. Fill in the **Equipment** section: **Date**, **Location**, **Telescope**,
   **Sensor**, and **Filter**, and if you like, the camera's settings. The
   Date is the evening the night began, and starts at tonight: logged
   before noon, that's last night.
3. Click **Calculate Moon Data** to fill in the Moon.
4. Set the night's **Clouds**, **Smoke**, **Seeing**, and
   **Transparency**.
5. Under **Acquisition**, enter the **Sub Length (seconds)** and **Original
   Exposures**.
6. Click **Save Session**.

A new session copies the location, telescope, sensor, filter, and sub
length from the project's most recent session, so a second night on the
same target takes only a few changes.

To change a session later, click its row in the project's table. To
delete it, click **Delete** in its row. **Asteroids**, beside it, is
described below.

::: note
A session needs a **Date**, a **Location**, a **Telescope**, a **Sensor**, a
**Filter**, a **Sub Length**, and at least one **Original Exposure** before
it can be saved, and its date can't be in the future. If
you record the session before you start imaging, enter the number of
exposures you plan, for example from the Sequence Planner, and correct it
in the morning.
:::

### The Session Fields

| Section | Fields |
|:---------------------|:------------------------------------------------------|
| Equipment | **Date**, **Location**, **Telescope**, **Sensor**, **Filter**, plus **Rotation (°)** (the camera angle your plate solver reported, which the session's **Asteroids** list uses too), **Temp Setpoint (°C)**, **Bin**, **Gain**, and **Offset**. |
| Moon & Conditions | **Moon Set**, **Moon Rise**, **Illumination (%)**, **Angle from Moon (°)**, and the four condition lists. A number you leave blank stays blank; it isn't saved as 0. |
| Acquisition | **Sub Length (seconds)**, **Original Exposures**, **Used**, and **Integration Time**, which Astryx works out. In the desktop app also **First sub started** and **Last sub ended** (see [When the Subs Were Taken](#when-the-subs-were-taken)). |
| Notes | Anything about the night. Notes are kept as plain text; if you write them in Markdown, they render when you paste them into a Markdown document. |

The equipment lists hold what you saved under ⚙ (see [Getting
Started](getting-started.md)). The condition lists start at **Unknown**:

| List | Choices |
|:-------------|:------------------------------------------------------|
| Clouds | None, Intermittent, Hazy |
| Smoke | None, Light, Moderate |
| Seeing | Poor, Below Average, Average, Good, Excellent |
| Transparency | Poor, Below Average, Average, Good, Excellent |

### When the Subs Were Taken

In the desktop app, **First sub started** and **Last sub ended** record
when the session's subs were taken, as 24-hour times on the location's
clock. Both are optional; the session's **Asteroids** list needs them.

- The date each time falls on is shown under it. A session's **Date** is the
  evening the night began, so a time before noon is on the next day: in a
  session dated December 26, 01:15 is December 27.
- Once **First sub started** has a time, Astryx fills in **Last sub ended**:
  the time the **Original Exposures** take, plus 2 minutes for every 30
  minutes of subs for dithering, autofocus, and the like. For example, 120
  exposures of 180s from 18:30 end at 00:54.
- If the night went differently, type the real time over it. Astryx then
  leaves it alone; empty the box to have it worked out again at the next
  change.
- **Last sub ended** must be after **First sub started**, and before noon the
  next day.

A new session starts with both empty.

### Asteroids in a Session

Click **Asteroids** in a session's row to list the asteroids that were in
the field that night. It's the Sequence Planner's check (see
[Asteroids](sequence-planner.md#asteroids)) with the session's own
telescope, sensor, location, date, and sub length, and it's in the desktop
app only.

1. With several targets in the project, choose the **Target**.
2. Check the times shown: the session's **First sub started** and **Last sub
   ended** (see [When the Subs Were Taken](#when-the-subs-were-taken)). The
   closer they are to the truth, the better the positions. A session without
   them can't be checked: click **Edit session…** to enter them, save, and
   click **Asteroids** again.
3. Click **Check for asteroids**. The list, the **Magnitude limit**, and the
   orbits work as they do in the Sequence Planner. **In frame** uses the
   session's **Rotation (°)**. Without one it shows "—", and the list is
   brightest first.

Click an asteroid's name to see its track in the Viewfinder, which switches to
the session's telescope and sensor and is turned to its Rotation. **Make
current target** beside the name follows the asteroid itself through the
nights instead.

For an HDR set logged as several sessions, check the one with the longest
subs: it shows the faintest asteroids.

### The Moon

**Calculate Moon Data** needs the **Date** and **Location**. It uses the
project's first target, and fills in:

- **Moon Rise** and **Moon Set**, in the location's local time, between
  noon on the date and noon the next day. When only one of them falls in
  that window, the other is the rise just before it or the set just after
  it, so both are filled in,
- **Illumination (%)**, the Moon's illuminated fraction over the night, and
- **Angle from Moon (°)**, the closest the Moon comes to the target while
  the target is above your Min Altitude. A planet or a minor planet is
  taken where it is at each time; a minor planet with no orbit (and in
  the web app, for now) leaves the field as it is, saying why.

### Exposures and Integration

**Original Exposures** is how many exposures you took. **Used** is how many
you kept after throwing out the bad ones: trailed stars, clouds, satellite
trails you couldn't remove. It can't be more than Original Exposures.

**Integration Time** is Used times Sub Length, for example "115 × 300s =
9.6h". Only **Used** exposures count: the project card, the sessions table,
and the integration by filter all show 0 for a session until you fill in
Used.

::: why
You have spent a few nights on a target and wonder whether that is enough. Integration time, the total exposure you stack, is what decides how deep
and smooth an image gets. Doubling it improves the signal-to-noise ratio by
about 40%. The log adds it up for each filter, so you can see which filter
needs another night.
:::

## Programs

A program is a list of targets you want to image over months or years. Its
progress counts the targets that are in a **Completed** project, under any
of their designations: a Completed project on NGC 1976 counts toward M 42
in a Messier program.

### Creating a Program

Click **New Program**, type a **Program Name**, and choose a **Program
Type**:

- **Catalog Pattern** covers a numbered catalog: choose a **Catalog
  Prefix** and type the **Maximum Number**. For example, M and 110 make the
  Messier catalog, and Sh 2- and 313 the Sharpless catalog. Targets that don't exist in the database still count
  toward the total. Each number counts once: NGC 5194 and NGC 5194A are
  the same entry, and a number above the Maximum Number doesn't count, so
  a program never passes 100%.
- **Manual List** takes a **Target List**, one designation per line. Astryx
  matches each line against the database, including other designations,
  and shows which lines **Matched** and which **Failed**. **Copy Missing
  Targets as CSV** copies the failed lines so you can fix them. An object
  listed twice, or under two designations such as M 31 and NGC 224, becomes
  one program target, under the first designation given.

Click **Save Program**. A Manual List's dialog stays open to show the
matches: correct the failed lines and click it again to update the program.
To make a program from a filter in Target
Selection instead, use **Create Imaging Program** (see [Finding
Targets](target-selection.md)).

### The Program Card

Each program shows its **Targets**, how many are **Imaged** and what
percentage that is, how many are **Remaining**, a status (**Not Started**,
**Started**, or **Complete**), and a progress bar. **Edit Program** and
**Delete Program** change or remove it.

::: note
Adding a target to a project warns you if its number is above a Catalog
Pattern program's Maximum Number, for example NGC 7841 in a program that
stops at 7840.
:::

## Reports

The **Reports** tab has three cards:

| Report | What it shows |
|:-------------------|:--------------------------------------------------------|
| Catalog Coverage | For each catalog Astryx knows (those you can filter by in Target Selection), how many targets you've imaged. A target counts once in its own catalog and once in each other catalog one of its other designations is in, so M 31 counts in Messier and NGC. Designations in other catalogs, such as LBN or Mel, aren't counted. |
| Program Progress | Each program's progress, with **Targets Completed** (click a project's name to go to it) and, for a Manual List, **Targets yet to be imaged**. |
| Project Status | For each status, how many projects, targets, and sessions. |

Catalog Coverage and Program Progress count only **Completed** projects.

## Activity

The **Activity** tab is a calendar of one year, a square for each day,
like the contribution calendar on GitHub. A day you imaged is colored; the
brighter the color, the more integration you collected that night, compared
with your other nights that year. Like the rest of the Imaging Log, it counts
**Used** exposures. A session whose subs haven't been processed yet
(**Used** is 0) counts the subs you took instead, until you enter Used, and
its night is marked with a dot; the legend calls it **Not processed yet
(shaded by subs taken)**. Hold the pointer over a day to see each session's
used and taken subs. Drag the slider above the calendar to choose the year.

::: {.shot id="imaging-log-activity"}
The Activity tab for a year with several dozen imaging nights.
:::

## Tips

::: tip
Create a project when you start planning a target, not after the first
night. Its Planning status reminds you it's in the queue, and the first
session copies nothing until there is one.
:::

::: tip
Set a project to **Completed** when the image is finished. That's what
moves your programs and Catalog Coverage forward.
:::

## Related

- [Your First Night](first-night.md): recording a night as part of the
  routine.
- [Finding Targets](target-selection.md): making a program from a filter.
- [Getting Started](getting-started.md): locations, telescopes, sensors, and
  filters.
