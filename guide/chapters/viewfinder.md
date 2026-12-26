# Viewfinder

::: {.note title="At a glance"}
Will the whole nebula fit on your sensor, or spill off the edges? The
**Viewfinder** shows how the Current Target fits your telescope and camera, over a real image of the sky. Turn the camera, move it to a better
center, and note the angle and coordinates to use at the telescope.
:::

## What You'll See

Open **Viewfinder** in the sidebar. It shows the Current Target (see
[Introduction](introduction.md)). The view has three rows.

At the top:

- **Current Target**: the target's designation, with its common name in
  parentheses (**Object**), and its **Size** in arcminutes. A name too long
  for the card ends in "…"; point at it to see all of it. A planet or minor
  planet adds **Position** and **Closest** (see Planets and Minor Planets
  below).
- **Equipment**: the **Telescope:** and **Sensor:** lists.

In the middle is the **Field of View** card. On its left are the
**Actual** / **Wider** switch; five checkboxes: **DSS image**, **Target
size**, **Full moon**, **Crosshair**, and **Annotate**; the **Planets &
minor planets** group, for following one through the nights; **Recenter
target**; the **Rotate camera to:** control; the coordinates of the frame's
center; and the **Snapshot** button. The rest of the card is the image of
the sky with your frame on it.

At the bottom is the results card: the numbers for your telescope and
sensor together, and beside them the target's.

::: {.shot id="viewfinder-overview"}
The Viewfinder for M 31 with a telescope and sensor chosen and DSS image
ticked: Current Target and Equipment at the top, the Field of View card
with its controls beside the sky image, and the results below.
:::

## Choosing Your Equipment

Choose a telescope from **Telescope:** and a camera from **Sensor:**. The
lists hold the equipment you saved under ⚙ (see [Getting
Started](getting-started.md)); **Manage equipment…** at the foot of either
list opens the Equipment dialog. Astryx remembers your choice, so the next
time you open the Viewfinder it's already set. If you edit the chosen
telescope or sensor, the frame and results change as soon as you save it;
if you delete it, its list goes back to "Select telescope..." or "Select
sensor...".

Until both are chosen, the results card says "Select telescope and sensor
to calculate field of view."

## The Results

The equipment's figures are on the left, the target's (**Target Size** and
**Field Coverage**) on the right. The card keeps its width whatever the
figures, and the target's show "—" when its size isn't known or it's out
of the frame.

| Line | What it means |
|:----------------------|:------------------------------------------|
| Effective Focal Length | The telescope's focal length times its reducer or Barlow multiplier, in mm. |
| Field of View | How much sky the sensor covers, width × height, in degrees. |
| Resolution | How much sky each pixel covers, in arcseconds per pixel. |
| Target Size | About how many pixels the target spans on your sensor, from its catalog size. |
| Dawes Limit | The finest detail the telescope's aperture can separate, in arcseconds (116 ÷ aperture in mm). |
| Field Coverage | How much of the field's area the target fills, as the ellipse or circle drawn for it. Shown only when the target's size is known. |

If the target is large for your field, Astryx tells you so: when it spans
more than 70% of the field's shorter side, or fills more than half its
area, a message suggests an effective focal length that would leave more
room around it. The message appears once for each combination of target,
telescope, and sensor.

::: why
You are choosing a camera and wonder whether more pixels will give sharper stars. Resolution compares your camera with the sky's steadiness. On a typical
night, the stars are blurred to 2 to 4 arcseconds, so 1 to 2 arcseconds per
pixel records all the detail the sky allows. Much finer than that, and you
gain nothing but larger files and fainter pixels. Much coarser, and the
stars start to look square.
:::

## The Sky Image

With **DSS image** ticked, Astryx downloads a color image of the target's
part of the sky from the Digitized Sky Survey (DSS2) and shows it in your
frame. It builds the image from the survey's tiles, which several
observatories serve (ESA, NASA's MAST, CSIRO, CDS in Strasbourg and
China-VO); when one doesn't answer, Astryx uses the next. While a new
image downloads, a panel over the frame counts the tiles as they arrive,
and says so when a server isn't answering and Astryx tries the next one.
The frame has your sensor's shape, long side across, and fills the width
of the card. N marks
north: at the top until you turn the camera.

Images are kept on your computer for a while, so a target you've looked at
recently appears at once and works offline. An image you don't use again
within 15 days is deleted, and a Wider image within 7 days; the
next time you need it, Astryx downloads it again. Fetching a new one needs an
internet connection. A slow one only makes it slower: Astryx fetches a few
tiles at a time and gives up on a server only when it stops sending for
15 seconds. If no server answers, Astryx says "Could not load the
DSS sky image: no sky survey server answered. Check your internet
connection, or try again later." If every server stopped answering partway,
it says "the sky survey servers stopped answering in time. Your connection
may be slow; try again, or on a faster connection."

Without the image, the canvas is black and shows only the frame and the
**Target size**, **Full moon**, **Crosshair**, and **Annotate** overlays. **Wider**
works without it too: tick **Annotate** to see what's around your target.
Ticking or unticking **DSS image** in Wider leaves the frame where you
dragged it.

### The Overlays

| Checkbox | What it draws |
|:---------------|:--------------------------------------------|
| Target size | A dashed ellipse the target's catalog size, yellow (red in the Night theme), its long axis along the target's position angle, as it lies on the sky image. A target whose angle isn't known is a circle as wide as its long axis. For a planet or minor planet it can't be ticked: Annotate draws its track instead. |
| Full moon | A circle the size of the full Moon (31′), for a sense of scale. The note "Full moon outlined" appears at the bottom of the image. |
| Crosshair | A small cross at the center of the frame. |
| Annotate | The objects from the target database in the view: a circle the size of each (a small one when its size isn't known), or an ellipse along its position angle where that's known, and its name, and each planet and minor planet's track through the night. The current target is in a brighter color. An object listed in several catalogs is one circle, named with all its designations, e.g. "C 55 / NGC 7009". In Wider, the whole wider view is annotated. |

The first time you open the Viewfinder, **DSS image** is ticked and
**Target size**, **Full moon** and **Crosshair** are unticked. After that,
they stay as you left them when you choose another target or open another
view, until you close Astryx. **Annotate** and its choices are kept from
one session to the next.

Ticking **Annotate** shows its controls under it: the number of targets
in the view, and two dropdowns, **Circle** and **Name**, for how many of
them to circle and how many of those to name. Each offers 1 (the current
target), a quarter, a half and three quarters of the total, and All: with
72 targets in the view, 1, 18, 36, 54 and All. The numbers follow the
view as it changes; Astryx remembers the choice (a half, say), not the
number. Name offers no more than Circle. **Copy visible targets** puts
the circled objects' names on the clipboard, one a line.

Objects are taken in order of importance: the current target first, then
the planets and minor planets, then the rest, largest first, then
brightest. Each name
goes to the right of its circle, or to the left, above, below or at a
corner, wherever it stays in the view and covers no other name or circle.
A name with no such place is left out and its object gets a circle alone,
as do those past the Name choice. The current target is always named.

### Planets and Minor Planets

Planets and minor planets move against the stars, so Annotate places
them where they are at one time on the night shown (see Following One
Through the Nights below): on tonight, now
during its darkness, or the middle of the coming night in daytime; on any
other night, the middle of its darkness. Each is marked by its track
through the night: a circle where it is at dusk, another where it is at
dawn, and a line joining them, with a tick across it where it is at the
time shown. When the track is long enough, the dusk and dawn times are
beside the circles. A planet that moves too little in a night for the two
circles to stand apart has one circle, where it is at the time shown. Each
is named like any other object: Saturn, or Pluto (MP 134340).
Every planet and minor planet in the view is drawn as the current target
is, in its brighter color, and always circled and named, whatever the
**Circle** and **Name** choices. A minor planet is marked once its orbit
has been fetched (desktop app); see [Finding Targets](target-selection.md).

When the current target is a planet or a minor planet, the Viewfinder
centres it where it is at that time. Tick **Annotate** to see it marked:
the sky image is decades old, so the planet isn't in it. The Current
Target card adds two lines:

- **Position:** the time it's placed at, and how far it moves that night,
  e.g. "moves less than 1′ tonight".
- **Closest:** the nearest object in the view and how far away it is,
  e.g. "NGC 4586, 2.1′ away", or "Nothing else in the
  view". It follows the target as you step the night.

A minor planet's position is worked out from one saved orbit, and two
cases make it approximate. When the night shown is more than 6 months from
the date of the orbit, or the minor planet is very close to the Earth that
night, a warning appears in the Field of View card's title bar, over the
image, e.g. "⚠ Position approximate: 8 months from the orbit's epoch;
epoch scheduled to be updated 12/26/2026." The Minor Planet Center moves
every orbit to a new epoch every 200 days, and the warning names the next
date while it's still to come; Astryx fetches the new orbit after it. The
warning flashes three times as it appears, then stays. Point at it to read
all of a long one. A close approach is worth checking against JPL Horizons.

### An Asteroid's Track

Clicking an asteroid's name in the Sequence Planner's **Asteroids** card, or
in an imaging session's **Asteroids** list, opens the Viewfinder on the
target with that asteroid's track over it (desktop app only). It looks like a
planet's track, but its ends are the asteroid's first and last places while
the target is imaged, not dusk and dawn, and it has no tick. A circle marks
where it is at each end of the target's time, with the time beside it, and a
line joins the two when they're far enough apart. Those are the two places
to compare when you blink your first and last subs. An asteroid that is in
the field for only part of the time is marked where it enters or leaves.

It's drawn whether or not **Annotate** is ticked, and the Current Target card
has an **Asteroid:** line with its name, magnitude, times and speed. When
only the line shows and no track, the asteroid is outside the frame as it's
turned and centered: rotate the frame or switch to **Wider** to find it. The
track stays until you choose another target or another night.

The frame opens at the camera angle the list's **In frame** column is for,
so the two agree.

### Following an Asteroid

**Make current target**, beside an asteroid's name in either list, makes the
asteroid the current target and opens the Viewfinder on it, on the night of
the check. It then works as a minor planet from the target database does:
step the night to watch it travel over the sky image (see Following One
Through the Nights below), and the sidebar shows its name. It stays the
current target when you close Astryx, until you choose another.

Its position comes from the orbit the check found it with, so nothing is
fetched from the Minor Planet Center, and it works offline. Because it isn't
in the target database, it can't be pinned, added to the To Do List, or
given a note, and a search doesn't find it. An asteroid that is in the
target database, such as Vesta, opens as that target, without these limits.

### Following One Through the Nights

The **Planets & minor planets** group shows a planet or minor planet on
another night, so you can see where it will be on the night you plan to
image it, and what it will pass. Point at the group's title for a summary.

- **Night:** the night shown. Type a date, click the calendar icon to pick
  one, or click **Tonight** to come back to tonight (greyed out while it's
  showing). The arrows below step it: ◀ and ▶ a day, ◀◀ and ▶▶ a week. Hold
  an arrow down to keep stepping. The ← and → keys step a day too, and
  with Shift a week, unless you're typing in a box.
- **15° field:** makes the frame 15° along its long side, the shape of
  your sensor, whatever the telescope. A planet can then be followed for
  weeks without changing equipment. A dashed box shows your real frame,
  turned by the camera angle. It sits on the target and moves with it, until
  you drag it somewhere else (see *Moving the Center in the 15° Field*
  below). The results card still describes your real equipment, and
  **Wider** can't be chosen while it's on.

Stepping the night moves the target, and every planet and minor planet in
the view, to where it is that night; nothing is downloaded. With **DSS
image** ticked, the sky image and the frame stay put and the target moves
across them, so you can see it travel against the stars. With **DSS
image** unticked, there's no sky to hold still: the frame follows the
target, and the objects around it move past, unless you've dragged the
frame in Wider: there it stays where you put it. A planet or minor planet
passing a fixed target is drawn as well, so you can also choose the galaxy
and step the night to watch the planet go by.

**Recenter target**, under the group, centres the frame on the target
where it is on the night shown and loads a new sky image; in Wider, a new
Wider image. It can be clicked once the frame is off the target, after
stepping the night or dragging the frame, and it lights up once
the target nears an edge of the frame or leaves it. The Viewfinder never
recentres on its own while the sky image is shown, so the sky doesn't jump
as you step.

The night and the 15° field stay as you left them when you choose another
target or leave the Viewfinder, until you close Astryx. A night left on
tonight moves on with the calendar.

The overlays, the frame and the N marker follow the theme: in Night they're
all red, so nothing bright is drawn over the sky. The sky image itself keeps
its colors.

## Rotating the Camera

**Rotate camera to:** turns the camera the way you'd turn it on the
focuser. The frame stays upright and the sky turns, as it
would on the camera's screen; the N marker moves with the sky. Actual, Wider
and the 15° field all do this, so switching between them only zooms in or
out. A frame you've dragged stays on its place in the sky as you turn: in
Wider and the 15° field it moves across the view with the stars. If turning
takes it out of the view in Wider, Wider opens again around it. Type an
angle in degrees, or click ↺ and ↻ to turn the camera one degree at a time;
hold a button down to keep turning. ↻ turns the camera clockwise, so the
sky turns counterclockwise. With a button selected (Tab to it), Enter or
Space turns one degree too.

The angle runs from −179° to 180°, the way capture software and plate
solvers usually show it: turning past 180° carries on from −179°, and a
typed angle outside the range is shown as its equivalent inside it, so 270
becomes −90 and 400 becomes 40. The snapshot caption uses the same angle.

Use it to fit a long target along the diagonal or the long side of the
sensor, or to keep a bright star out of a corner. The angle starts at 0°
(north up) each time you open the view, unless you come from an asteroid
list: then it starts at the list's angle, and keeps the angle you turn it to
until you choose another target.

## Moving the Center: Wider

The **Actual** / **Wider** switch at the top of the Field of View controls changes what
the canvas shows:

- **Actual** shows your field, centered on the target, or on the center you
  chose in Wider or the 15° field.
- **Wider** shows the sky three times as wide, centered on the same
  center as Actual and turned the same way, with your field as a dashed frame you can drag with the
  mouse, or with a finger on a touch screen. The pointer becomes a hand over the frame.
  The **Center:** coordinates beside the view follow the frame as you drag.
  You can drag it while the sky image is still downloading, or with **DSS
  image** unticked.

To move the center:

1. Click **Wider**.
2. Drag the frame to where you want it, and rotate it if you like.
3. Click **Actual**. The view is centered where you left the frame, with a
   new sky image if **DSS image** is ticked.

To keep going, click **Wider** again: the wider view opens around the new
center, and you can drag on from there. Step by step, you
can walk the frame as far across the sky as you like.

Once you've moved the frame far enough that the target's center is outside
it, the frame no longer shows the target, so the Current Target card says,
for example, "M 31 has left the frame", **Target size** is turned off and
can't be ticked, and the results card shows "—" for **Target Size** and
**Field Coverage**. **Recenter target** brings the frame back to the
target. A frame moved only a
little, with the target's center still inside it, keeps all of these, and
**Target size** draws the target where it now sits in the frame. Moving the
frame back over the target brings them back.
The **Center:** coordinates always show the center of your frame. Choose a target again (from the Pinned Targets, for example) to start
over from it; leaving the Viewfinder starts over too.

**Target size** and **Full moon** are turned off in Wider. **Full moon**
comes back when you return to Actual, and so does **Target size** if the
target's center is still in the frame.

Wider is limited for very wide lenses. The sky image is drawn as a flat
map of a patch of sky (a gnomonic projection, as a lens without distortion
sees it), true to scale at the frame's size. Three times that patch is a
large area for a lens as wide as 14 mm: the sky near the edges of Wider is
stretched, and the frame you drag there only approximates what Actual then
shows. For lenses of 50 mm and longer the difference is too small to see.

::: {.shot id="viewfinder-wider"}
The Viewfinder in Wider mode: the larger sky image, the dashed frame moved
off-center, the camera turned 25°, and the Center coordinates beside it.
:::

### Moving the Center in the 15° Field

For a longer move, tick **15° field**. The dashed box in it is your real
frame, where you left it in Wider, or on the target if you haven't moved it.
Drag the box as you would in Wider: the sky image stays put, nothing is
downloaded, and the **Center:** coordinates follow the box. Untick **15°
field** and the view opens on the box, with a new sky image.

The box is small with a long telescope, so get it close here and finish in
Wider. For a planet or minor planet, a box you've dragged stays where you put
it as you step the night, instead of following the target; **Recenter
target** puts it back on the target.

## The Center Coordinates

The **Center:** coordinates beside the image, for example 05h 35m 17.3s
and -05° 23′ 28.0″, are the right ascension and declination of the frame's center. With
the rotation angle, they're everything you need to reproduce the framing at
the telescope: enter it as the target position in your capture software,
and plate solving centers the mount on it.

## Snapshot

**Snapshot** shows the view as it is on screen, drawn again at the sky
image's full size (1,200 pixels along its longer side), so it's sharper than
the screen view. In Actual, that's the framing as the camera would record it. In Wider, it's the whole wider view
with the dashed frame on it, so you can see the framing in its
surroundings. **Snapshot** can't be clicked until a telescope and a camera
are chosen, since until then there's no frame to show.

**Save** keeps it as a JPEG named after the target, e.g. `Sh_2-248.jpg`.
The desktop app asks where to put it, starting in your Downloads folder;
in a browser it downloads there. **Copy** puts it on the clipboard, to paste into an
email, a chat or an image editor. Click **Close**, click outside the
image or press Escape to put it away; leaving the Viewfinder puts it away
too.

A caption at the bottom left records how to frame it again: the target's
designation and common name, the frame's center (as in the **Center** box)
and rotation, and the telescope and camera. For a planet or minor planet it
gives the night and the time it's placed at, for an asteroid's track the
asteroid, its magnitude, the night and the times, and it says "15° field" when
that's on. It's part of the image, so it's kept when you save it.

## Tips

::: tip
Check a target in the Viewfinder before you add it to your plan. If it
overflows the frame, or is a speck in the middle, another telescope may
suit it better, or it may need a mosaic.
:::

::: tip
A target listed with no size in the database shows "Unknown" in the
Current Target card. The sky image still shows it as it is; use that to
judge the fit.
:::

## Related

- [Getting Started](getting-started.md): adding telescopes and sensors.
- [Your First Night](first-night.md): framing a target as part of planning
  a night.
- [Finding Targets](target-selection.md): choosing the Current Target.
