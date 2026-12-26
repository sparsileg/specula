/**
 * tutorial-viewfinder.js
 * Viewfinder tutorial definition.
 *
 * Covers: equipment selection, DSS sky survey image, overlays (target size,
 * full moon, crosshair, annotate), following planets and minor planets
 * through the nights, Recenter target, calculation results, camera rotation, Actual vs
 * Wider modes, drag-to-reframe, coordinate display, snapshot, and
 * practical planning workflow.
 *
 * Modal  — use when there is no specific element to point at
 * Callout — use when pointing at a specific element in the current DOM
 */

const TUTORIAL_VIEWFINDER = {
    id: 'viewfinder',
    title: 'Viewfinder',
    nextTutorial: 'target-optimizer',
    steps: [

        {
            id: 'intro',
            type: 'modal',
            title: 'Viewfinder',
            body: 'The Viewfinder answers the most important question before an imaging session: <em>how will this target look through my telescope and sensor?</em><br><br>It calculates your exact field of view, overlays it on a real color sky survey image of your target, and lets you rotate and reframe until you have the composition you want — all before you go outside.<br><br>This tutorial takes about 9 minutes.',
            target: null,
            position: 'center',
            waitFor: 'next',
            highlight: false
        },
        {
            id: 'open-viewfinder',
            type: 'callout',
            title: 'Open Viewfinder',
            body: 'Click <strong>Viewfinder</strong> in the left navigation panel to open the view.',
            target: '#sidebar-viewfinder',
            position: 'right',
            waitFor: 'click',
            highlight: true
        },
        {
            id: 'layout',
            type: 'modal',
            title: 'Layout Overview',
            body: 'The Viewfinder has three rows.<br><br>At the top are the <strong>Current Target</strong> and <strong>Equipment</strong> cards.<br><br>The <strong>Field of View</strong> card fills the middle row: its controls on the left, and the canvas on the right — a visual representation of your sensor\'s field of view, north always up, optionally overlaid on a real DSS2 color sky survey image.<br><br>Below it, the results card shows the calculated numbers.',
            target: null,
            position: 'center',
            waitFor: 'next',
            highlight: false
        },
        {
            id: 'current-target',
            type: 'callout',
            title: 'Current Target',
            body: 'The Viewfinder always works on the <strong>Current Target</strong> — the object selected from Target Selection, Pinned Targets, or the To Do List. The target\'s designator, common name, and angular size are shown here.<br><br>If there is no Current Target selected, navigate to Target Selection first and select one, then return here.',
            target: '#fov-target-info',
            position: 'bottom',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'equipment',
            type: 'callout',
            title: 'Equipment Selection',
            body: 'Select the telescope and sensor you plan to use. Astryx calculates field of view from the telescope\'s focal length and multiplier (reducer or Barlow) combined with the sensor\'s pixel size and resolution — all drawn from the equipment you entered under ⚙ → Equipment. <strong>Manage equipment…</strong> at the foot of either dropdown opens it from here.<br><br>Your last used combination is saved and restored between sessions.',
            target: '#fov-telescope-sensor',
            // Left, so the box doesn't cover the dropdowns' lists
            position: 'left',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'dss-image',
            type: 'callout',
            title: 'DSS Sky Survey Image',
            body: 'When checked, Astryx fetches a real <strong>DSS2 color sky survey image</strong> centered on your target and uses it as the canvas background. You see the actual stars and nebulosity your sensor will capture — not a simulated representation.<br><br>Images are cached locally so returning to the same target is instant. Fetching a new image requires an internet connection.',
            target: '#fov-show-dss',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'target-size',
            type: 'callout',
            title: 'Target Size Overlay',
            body: 'When checked, draws a <strong>yellow dashed ellipse</strong> on the canvas representing the catalogued angular size of the target. The ellipse lies along the target\'s position angle, the way its long axis points on the sky; a target whose angle isn\'t known is drawn as a circle as wide as its long axis.<br><br>This immediately shows whether the target fits comfortably within your frame, nearly fills it, or overflows it. If the target is large relative to your field, Astryx will suggest a shorter effective focal length that would frame it better.<br><br>This overlay is helpful when you do not have an internet connection to retrieve a DSS image. The overlay will give you a general idea of how the target size matches your telescope/sensor combination.',
            target: '#fov-show-target',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'full-moon',
            type: 'callout',
            title: 'Full Moon Overlay',
            body: 'When checked, draws a <strong>yellow dashed circle</strong> representing the angular diameter of a full moon — approximately 31 arcminutes — at the center of the frame.<br><br>The full moon is a universally familiar reference. Comparing your target size to the moon circle gives you an immediate sense of scale: is this target smaller than the moon, the same size, or much larger?',
            target: '#fov-show-moon',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'crosshair',
            type: 'callout',
            title: 'Crosshair',
            body: 'When checked, draws a small crosshair at the center of the frame. In <strong>Actual</strong> mode it marks the center of your sensor. In <strong>Wider</strong> mode it marks the center of the draggable frame, and in the <strong>15° field</strong> the center of the dashed box.<br><br>Useful for confirming that a specific star or the core of a galaxy will land precisely at the center of your sensor.',
            target: '#fov-show-crosshair',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'annotate',
            type: 'callout',
            title: 'Annotate',
            body: 'When checked, circles the objects from the target database that are in the view, each the size of the object (an ellipse along its position angle where that\'s known), and names them wherever a name fits. Your current target is in a brighter color. In <strong>Wider</strong> mode the whole wider view is annotated.<br><br>Under the checkbox, the number of targets in the view, and how many of them to <strong>Circle</strong> and to <strong>Name</strong>: your target alone, a quarter, a half, three quarters, or all, the current target first, then the larger and brighter. <strong>Copy visible targets</strong> copies the circled ones\' names.<br><br>Useful for spotting a neighbouring galaxy or nebula you could fit into the same frame. Astryx remembers these choices, and the annotations appear in a Snapshot.',
            target: '#fov-annotate',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'planets',
            type: 'callout',
            title: 'Planets & Minor Planets',
            body: 'Planets and minor planets move against the stars. This group shows one on another night, so you can see where it will be when you plan to image it, and what it will pass.<br><br><strong>Night</strong> is the night shown: type a date, pick one from the calendar, or click <strong>Tonight</strong>. The arrows step it a day or a week, as do the ← and → keys (with Shift, a week). The target and every planet and minor planet in the view move; with <strong>DSS image</strong> ticked the sky stays still so you see them travel, and unticked the frame follows the target, unless you\'ve dragged it in Wider.<br><br><strong>15° field</strong> widens the frame to 15° whatever the telescope, to follow a planet for weeks. A dashed box shows your real frame, on the target until you drag it somewhere else; untick <strong>15° field</strong> and the view opens on the box.<br><br>The night and the 15° field stay as you left them until you close Astryx.',
            target: '#fov-night-control',
            position: 'right',
            width: '450px',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'recenter',
            type: 'callout',
            title: 'Recenter Target',
            body: 'Centers the frame on the target where it is on the night shown, with a new sky image. It can be clicked once the frame is off the target, after stepping the night or dragging the frame, and it lights up when the target nears an edge or leaves the frame.<br><br>Astryx never recenters on its own while the sky image is shown, so the sky doesn\'t jump as you step.',
            target: '#fov-recenter-btn',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'results',
            type: 'callout',
            title: 'Calculation Results',
            body: 'Shows the key numbers for your current equipment combination, and beside them the target\'s:<br><br><strong>Effective Focal Length</strong> — telescope focal length × multiplier<br><strong>Field of View</strong> — width × height in degrees<br><strong>Resolution</strong> — arcseconds per pixel, which determines how finely your sensor can resolve detail<br><strong>Dawes Limit</strong> — the theoretical resolving limit of the telescope aperture in arcseconds<br><strong>Target Size</strong> — about how many pixels the target spans on your sensor<br><strong>Field Coverage</strong> — how much of the field the target fills<br><br>The target\'s figures show — when its size isn\'t known or it has left the frame.',
            target: '#fov-results',
            position: 'top',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'canvas',
            type: 'callout',
            title: 'The Canvas',
            body: 'The canvas is your sensor\'s exact field of view: a white-bordered frame with the sensor\'s shape, long side across. The DSS image fills it so you can see the real star field or deep space object you will be imaging. <strong>N</strong> marks north.<br><br>Everything you see here corresponds directly to what your sensor will capture.',
            target: '#fov-canvas',
            position: 'left',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'rotation',
            type: 'callout',
            title: 'Camera Rotation',
            body: 'Use the rotation controls to simulate rotating your camera on the focuser. The frame stays upright and the sky turns, as it would on your camera\'s screen; the <strong>N</strong> marker turns with the sky. <strong>Wider</strong> mode does the same, so switching modes only zooms in or out, and a frame you\'ve dragged stays on its place in the sky.<br><br>Rotate to find the angle that best frames your target, avoids a bright star at the corner, or aligns the long axis of a galaxy with your sensor. Type an angle directly into the field, or use the ↺ and ↻ buttons — hold them down for continuous rotation.',
            target: '#fov-rotation-control',
            position: 'right',
            width: '400px',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'modes-intro',
            type: 'callout',
            title: 'Actual and Wider Modes',
            body: 'The <strong>Actual</strong> / <strong>Wider</strong> toggle at the top of the Field of View controls switches between two views of the sky.<br><br><strong>Actual</strong> — shows the exact field of view your equipment captures. This is what your imaging software will see.<br><br><strong>Wider</strong> — shows the sky across three times your field of view, with a draggable frame representing your actual sensor footprint. Use this to explore the surrounding area and choose a better framing point. With <strong>DSS image</strong> unchecked the sky is black; tick <strong>Annotate</strong> to see the objects around your target.',
            target: '#fov-mode-toggle',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'mode-toggle',
            type: 'callout',
            title: 'Actual / Wider Toggle',
            body: 'Click <strong>Wider</strong> to switch to the wider context view. Your sensor frame appears as a draggable dashed rectangle, and with <strong>DSS image</strong> checked a larger sky survey image loads behind it. Click <strong>Actual</strong> to return to a view centered on wherever you placed the frame.',
            target: '#fov-mode-toggle',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'drag-reframe',
            type: 'callout',
            title: 'Drag to Reframe',
            body: 'In Wider mode, click and drag the dashed frame to any position in the wider view. The cursor changes to a grab hand when you hover over the frame.<br><br>As you drag, the <strong>Center coordinates</strong> display beside the view updates in real time, showing the RA and Dec of the new frame center in hours/degrees format.<br><br>When you click <strong>Actual</strong>, the view is centered precisely on the position you chose, with a new sky survey image if <strong>DSS image</strong> is checked — giving you exactly the framing you planned.<br><br>Click <strong>Wider</strong> again and the wider view opens around the new center, so you can keep dragging and walk the frame across the sky. Once the frame has moved off the target, the Current Target card says the target has left the frame and <strong>Target size</strong> is turned off, since the target no longer describes what you\'re looking at. <strong>Recenter target</strong> brings the frame back to it.',
            target: '#fov-canvas',
            position: 'left',
            waitFor: 'next',
            highlight: false
        },
        {
            id: 'center-coords',
            type: 'callout',
            title: 'Center Coordinates',
            body: 'Shows the RA and Dec of the current frame center. In Wider mode and the 15° field it updates live as you drag the frame. When you return to Actual after reframing it shows the new center point.<br><br>These coordinates are useful for entering a precise pointing position into your mount or plate-solving software to reproduce the exact framing at the telescope.',
            target: '#fov-center-coords',
            position: 'right',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'snapshot',
            type: 'callout',
            title: 'Snapshot',
            body: 'Takes a snapshot of the view as it is on screen, with a caption of the target, center, rotation and equipment, and displays it in a full-screen overlay. Use snapshots to record your planned framing, compare different rotation angles, or share a preview of your intended composition. Use Save to keep it as a JPEG named after the target, or Copy to paste it into an email, a chat or an image editor.<br><br>In Actual mode the snapshot is the whole canvas: exactly what your sensor sees at the current rotation.<br><br>In Wider mode it is the whole wider view with the dashed frame on it, so you can see your framing in its surroundings.',
            target: '#fov-snapshot-btn',
            position: 'right',
            width: '450px',
            waitFor: 'next',
            highlight: true
        },
        {
            id: 'workflow',
            type: 'modal',
            title: 'Planning Your Framing',
            body: 'A typical Viewfinder workflow before an imaging session:<br><br>1. Select your target in Target Selection<br>2. Open Viewfinder and select your telescope and sensor<br>3. Enable the DSS image to see the real sky background<br>4. Enable the Target Size overlay to check whether the target fits your frame<br>5. Compare with the Full Moon overlay for a quick size reference<br>6. Rotate the camera to your preferred composition<br>7. Switch to Wider mode and drag the frame if you want an offset center point<br>8. Take a Snapshot to record your planned framing<br>9. Note the center coordinates and rotation angle for use at the telescope<br><br>Do this beforehand and you arrive at your imaging session with a clear, tested plan.',
            target: null,
            position: 'center',
            waitFor: 'next',
            highlight: false
        },
        {
            id: 'complete',
            type: 'modal',
            title: 'Viewfinder Complete',
            body: 'You now know how to use the Viewfinder to preview your exact field of view, explore framing options with Wider mode, rotate and compose your shot, and record your plan with a Snapshot.<br><br>Return here any time you are considering a new target or equipment combination.',
            target: null,
            position: 'center',
            waitFor: 'next',
            highlight: false
        }

    ]
};
