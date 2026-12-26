/**
 * fov-canvas.js
 * Canvas rendering for Field of View visualization
 */

const FOVCanvas = {
    canvas: null,
    ctx: null,
    showMoon: false,
    showCrosshair: false,
    dssImage: null,
    dragBox: null,       // {x, y, width, height} in canvas pixels
    dragBoxAngle: 0,     // rotation in degrees, 0 = north up
    isDragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    colors: null,        // the theme's overlay colors, read by clear() (Issue #407)
    width: 0,            // the view's size in CSS pixels, which all drawing uses;
    height: 0,           // the canvas holds devicePixelRatio times as many (Issue #433)

    /**
     * Initialize canvas
     * @param {string} canvasId - Canvas element ID
     */
    init(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) {
            console.error('Canvas element not found:', canvasId);
            return false;
        }
        this.ctx = this.canvas.getContext('2d');
        this.width = this.canvas.width;
        this.height = this.canvas.height;
        return true;
    },

    /**
     * Run a draw with its output going to another canvas, of any pixel size:
     * the view's CSS-pixel drawing is scaled to fill it, so the Snapshot is
     * the view drawn at the sky image's own resolution (Issue #433)
     * @param {HTMLCanvasElement} canvas
     * @param {function()} draw
     */
    drawOn(canvas, draw) {
        const view = this.ctx;
        this.ctx = canvas.getContext('2d');
        try {
            draw();
        } finally {
            this.ctx = view;
        }
    },

    /**
     * Set moon visibility
     * @param {boolean} show - Show moon overlay
     */
    setShowMoon(show) {
        this.showMoon = show;
    },

    /**
     * The sky's turn on the canvas: the camera's, the other way
     * @returns {number} radians, 0 = north up
     */
    skyAngle() {
        return -(this.dragBoxAngle || 0) * Math.PI / 180;
    },

    /**
     * Draw the Wider mode sky image, turned as Actual's is (Issue #537). It's
     * a square covering the view's diagonal, so it fills the view at any angle
     * @param {HTMLImageElement} img - Image to draw as background
     */
    renderBackground(img) {
        if (!this.ctx || !img) return;
        const side = Math.hypot(this.width, this.height);
        this.ctx.save();
        this.ctx.translate(this.width / 2, this.height / 2);
        this.ctx.rotate(this.skyAngle());
        this.ctx.drawImage(img, -side / 2, -side / 2, side, side);
        this.ctx.restore();
    },

    /**
     * Read the theme's overlay colors (Issue #407)
     * @returns {object} Color for each overlay, and the markers' blend mode
     */
    readColors() {
        const styles = getComputedStyle(document.documentElement);
        const read = name => styles.getPropertyValue(`--fov-${name}`).trim();
        return {
            background: read('background'),
            frame: read('frame'),
            marker: read('marker'),
            markerBlend: read('marker-blend'),
            outlineShadow: read('outline-shadow'),
            targetFill: read('target-fill'),
            targetOutline: read('target-outline'),
            moonFill: read('moon-fill'),
            moonRing: read('moon-ring'),
            moonDash: read('moon-dash'),
            widerShade: read('wider-shade'),
            annotation: read('annotation'),
            annotationCurrent: read('annotation-current'),
            annotationHalo: read('annotation-halo'),
        };
    },

    /**
     * Clear canvas. Every draw starts here, so it reads the theme's colors
     * for the rest of the draw, and sets the scale from CSS pixels to the
     * canvas's own (Issue #433)
     */
    clear() {
        if (!this.ctx) return;
        this.colors = this.readColors();
        const k = this.ctx.canvas.width / this.width;
        this.ctx.setTransform(k, 0, 0, k, 0, 0);
        this.ctx.fillStyle = this.colors.background;
        this.ctx.fillRect(0, 0, this.width, this.height);
    },

    /**
     * Size the view to the sensor's shape: as wide as its container
     * allows, no taller than FOV_VIEW_MAX_HEIGHT_VH, with a canvas of
     * devicePixelRatio times as many pixels so it's sharp on a dense screen
     * (Issue #433). A drag box keeps its place relative to the view.
     * @param {object} fovData - FOV calculation results
     */
    sizeToFrame(fovData) {
        if (!this.canvas) return;
        const aspect = fovData.tanWidthArcmin / fovData.tanHeightArcmin;
        const maxWidth = this.canvas.parentElement.clientWidth;
        const maxHeight = window.innerHeight * APP_CONFIG.FOV_VIEW_MAX_HEIGHT_VH / 100;
        const width = Math.round(Math.min(maxWidth, maxHeight * aspect));
        const height = Math.round(width / aspect);
        const pixelWidth = Math.round(width * window.devicePixelRatio);
        const pixelHeight = Math.round(height * window.devicePixelRatio);
        if (width === this.width && height === this.height
            && pixelWidth === this.canvas.width && pixelHeight === this.canvas.height) return;

        if (this.dragBox) {
            const sx = width / this.width;
            const sy = height / this.height;
            this.dragBox = {
                x: this.dragBox.x * sx,
                y: this.dragBox.y * sy,
                width: this.dragBox.width * sx,
                height: this.dragBox.height * sy
            };
        }
        this.width = width;
        this.height = height;
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
    },

    /**
     * Render the Actual view. The canvas is the sensor frame; turning the
     * camera turns the sky (image, target, moon, N marker) inside it.
     * @param {object} fovData - FOV calculation results
     * @param {object} target - The target's shape, {majorArcmin, minorArcmin,
     *   axis (radians, FOVCalculations.getAxisAngles' sky)}, and skyX/skyY:
     *   its offset from the frame's center in arcminutes; or null
     * @param {Object[]} annotations - from FOVAnnotation.annotate, or none
     * @param {boolean} [wideField] - the 15° field: the drag box is the real
     *   frame in it, and the crosshair is at its center (Issue #469)
     */
    render(fovData, target, annotations, wideField = false) {
        if (!this.ctx) return;

        this.clear();

        const width = this.width;
        const height = this.height;
        const scale = width / fovData.tanWidthArcmin;     // pixels per arcminute of the tangent plane

        this.ctx.save();
        this.ctx.translate(width / 2, height / 2);
        this.ctx.rotate(this.skyAngle());

        // The sky image is a square covering the frame's diagonal, so it
        // fills the frame at any angle
        if (this.dssImage) {
            const side = Math.hypot(fovData.tanWidthArcmin, fovData.tanHeightArcmin) * scale;
            this.ctx.drawImage(this.dssImage, -side / 2, -side / 2, side, side);
        }

        if (target) {
            this.drawTarget(target.skyX * scale, target.skyY * scale, target.majorArcmin * scale, target.minorArcmin * scale, target.axis);
        }

        if (this.showMoon) {
            const moonRadius = FOVCalculations.getFullMoonDiameter() * scale / 2;
            this.drawMoon(0, 0, moonRadius, moonRadius);
        }
        this.ctx.restore();

        // Square to the view, since the camera turns both
        const box = wideField ? this.dragBox : null;
        const center = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : { x: width / 2, y: height / 2 };
        if (box) this.strokeDragBox();
        this.drawAnnotations(annotations, scale);
        this.drawFOVBorder(width, height);
        if (this.showCrosshair) this.drawCrosshair(center.x, center.y);
        this.drawNorthMarker();
    },

    /**
     * Annotate's circles and names (Issue #465). A planet or minor planet
     * has its night's track in place of a circle: a circle round where it
     * is at dusk and at dawn, a line between them with a tick across it
     * where it is at the time shown, and the times at its ends where they
     * fit; one circle, at the time shown, when the two would touch. An
     * asteroid (`endsMarked`, Issue #531) always has both circles and their
     * times, and no tick. An object with a position angle has an ellipse
     * along it instead of a circle; its name is placed as for the circle
     * round its major axis (Issue #467). Circles are drawn least
     * important first, so the most important are on top. Names go in
     * priority order, each at the first of eight places around its circle
     * (right, left, above, below, then the corners) that stays in the
     * view and covers no name already drawn and no other circle's
     * outline; a name with no such place is left out, except the current
     * target's and a planet's or minor planet's, which take the first place
     * in the view, or beside their center. These are drawn in the current
     * target's color (Issue #469). Upright whatever the camera angle, each
     * line and name on a halo
     * @param {Object[]} annotations - from FOVAnnotation.annotate
     * @param {number} scale - pixels per arcminute
     */
    drawAnnotations(annotations, scale) {
        if (!annotations?.length) return;
        const ctx = this.ctx;
        const fontPx = SettingsManager.scaledPx(APP_CONFIG.FOV_ANNOTATION_FONT_PX);
        const gap = APP_CONFIG.FOV_ANNOTATION_LABEL_GAP_PX;
        const line = APP_CONFIG.FOV_ANNOTATION_LINE_PX;
        const halo = line + APP_CONFIG.FOV_ANNOTATION_HALO_PX;
        const toPx = point => ({ x: this.width / 2 + point.frameX * scale, y: this.height / 2 + point.frameY * scale, label: point.label });
        const circles = annotations.map(obj => ({
            obj,
            cx: this.width / 2 + obj.frameX * scale,
            cy: this.height / 2 + obj.frameY * scale,
            r: Math.max((obj.sizeArcmin ?? 0) * scale / 2, APP_CONFIG.FOV_ANNOTATION_MIN_RADIUS_PX),
            minorR: obj.axis === null ? null : Math.max(obj.minArcmin * scale / 2, APP_CONFIG.FOV_ANNOTATION_MIN_RADIUS_PX),
            track: obj.track?.map(toPx) ?? null
        }));
        // Where a track is circled and whether its times show. A short
        // track's name keeps clear of all of it
        const markRadius = APP_CONFIG.FOV_TRACK_MARK_RADIUS_PX;
        for (const circle of circles.filter(({ track }) => track)) {
            const { obj, cx, cy, track } = circle;
            const length = this.trackLengthPx(track);
            const bothEnds = obj.endsMarked || length > 2 * markRadius;
            circle.rings = bothEnds ? [track[0], track.at(-1)] : [{ x: cx, y: cy }];
            circle.tick = bothEnds && !obj.endsMarked ? { x: cx, y: cy } : null;
            circle.timed = obj.endsMarked || length >= APP_CONFIG.FOV_TRACK_TIMES_MIN_PX;
            circle.r = markRadius + (length < APP_CONFIG.FOV_TRACK_TIMES_MIN_PX
                ? Math.max(...circle.rings.map(ring => Math.hypot(ring.x - cx, ring.y - cy))) : 0);
        }
        const placed = [];
        const overlapsName = box => placed.some(other => box.x < other.x + other.w && other.x < box.x + box.w
            && box.y < other.y + other.h && other.y < box.y + box.h);
        // Whether the box covers part of a circle's outline: its nearest
        // point inside the ring's outer edge and its farthest outside the inner
        const crossesOutline = (box, c) => {
            const nearX = Math.min(Math.max(c.cx, box.x), box.x + box.w) - c.cx;
            const nearY = Math.min(Math.max(c.cy, box.y), box.y + box.h) - c.cy;
            const farX = Math.max(Math.abs(box.x - c.cx), Math.abs(box.x + box.w - c.cx));
            const farY = Math.max(Math.abs(box.y - c.cy), Math.abs(box.y + box.h - c.cy));
            return Math.hypot(nearX, nearY) <= c.r + halo / 2 && Math.hypot(farX, farY) >= c.r - halo / 2;
        };
        const inView = box => box.x >= 0 && box.y >= 0 && box.x + box.w <= this.width && box.y + box.h <= this.height;
        ctx.save();
        ctx.font = `${fontPx}px sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.lineJoin = 'round';
        ctx.setLineDash([]);
        for (const { obj, cx, cy, r, minorR, track, rings, tick } of [...circles].reverse()) {
            const color = FOVAnnotation.isEmphasized(obj) ? this.colors.annotationCurrent : this.colors.annotation;
            if (track) {
                this.drawTrack(track, rings, tick, color);
                continue;
            }
            ctx.beginPath();
            if (minorR === null) ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            else ctx.ellipse(cx, cy, r, minorR, obj.axis, 0, 2 * Math.PI);
            ctx.strokeStyle = this.colors.annotationHalo;
            ctx.lineWidth = halo;
            ctx.stroke();
            ctx.strokeStyle = color;
            ctx.lineWidth = line;
            ctx.stroke();
        }
        // A track's times at its ends, placed before the names, which keep
        // clear of them and of the ends' circles
        for (const { obj, track, rings, timed } of circles) {
            if (!timed) continue;
            for (const ring of rings) placed.push({ x: ring.x - markRadius, y: ring.y - markRadius, w: 2 * markRadius, h: 2 * markRadius });
            for (const [end, next] of [[track[0], track[1]], [track.at(-1), track.at(-2)]]) {
                const away = Math.max(Math.hypot(end.x - next.x, end.y - next.y), Number.EPSILON);
                const ux = (end.x - next.x) / away;
                const uy = (end.y - next.y) / away;
                const w = ctx.measureText(end.label).width;
                const reach = markRadius + gap;
                const ax = end.x + ux * reach;
                const ay = end.y + uy * reach;
                const box = { x: ux >= 0 ? ax : ax - w, y: ay - fontPx / 2 + uy * fontPx / 2, w, h: fontPx };
                if (!inView(box)) continue;
                placed.push(box);
                ctx.strokeStyle = this.colors.annotationHalo;
                ctx.lineWidth = halo;
                ctx.strokeText(end.label, box.x, box.y + fontPx / 2);
                ctx.fillStyle = FOVAnnotation.isEmphasized(obj) ? this.colors.annotationCurrent : this.colors.annotation;
                ctx.fillText(end.label, box.x, box.y + fontPx / 2);
            }
        }
        for (const circle of circles) {
            const { obj, cx, cy, r } = circle;
            if (!obj.labeled) continue;
            const w = ctx.measureText(obj.label).width;
            const h = fontPx;
            const reach = r + gap;
            const corner = reach * Math.SQRT1_2;
            const boxes = [
                { x: cx + reach, y: cy - h / 2 },
                { x: cx - reach - w, y: cy - h / 2 },
                { x: cx - w / 2, y: cy - reach - h },
                { x: cx - w / 2, y: cy + reach },
                { x: cx + corner, y: cy - corner - h },
                { x: cx + corner, y: cy + corner },
                { x: cx - corner - w, y: cy - corner - h },
                { x: cx - corner - w, y: cy + corner },
            ].map(box => ({ ...box, w, h })).filter(inView);
            // A current target, planet or minor planet too large for any
            // place around it has its name beside its center, kept in the view
            const beside = {
                x: Math.min(Math.max(cx + gap, 0), this.width - w),
                y: Math.min(Math.max(cy - h / 2, 0), this.height - h), w, h
            };
            const box = boxes.find(b => !overlapsName(b) && !circles.some(c => c !== circle && crossesOutline(b, c)))
                ?? (FOVAnnotation.isEmphasized(obj) ? boxes.find(b => !overlapsName(b)) ?? boxes[0] ?? beside : undefined);
            if (!box) continue;
            placed.push(box);
            const y = box.y + h / 2;
            ctx.strokeStyle = this.colors.annotationHalo;
            ctx.lineWidth = halo;
            ctx.strokeText(obj.label, box.x, y);
            ctx.fillStyle = FOVAnnotation.isEmphasized(obj) ? this.colors.annotationCurrent : this.colors.annotation;
            ctx.fillText(obj.label, box.x, y);
        }
        ctx.restore();
    },

    /** A track's length on the canvas, in pixels */
    trackLengthPx(track) {
        return track.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - track[i].x, p.y - track[i].y), 0);
    },

    /**
     * The track of a planet, minor planet (Issue #465) or asteroid (Issue
     * #531): a circle round each place in `rings`, open so the place itself
     * shows, the track's line outside them when they are its two ends, and a
     * tick across the line at `tick`
     * @param {Object[]} track - { x, y } in canvas pixels, in time order
     * @param {Object[]} rings - { x, y }: the track's two ends, or one place
     * @param {Object|null} tick - { x, y }
     */
    drawTrack(track, rings, tick, color) {
        const ctx = this.ctx;
        const width = APP_CONFIG.FOV_ANNOTATION_LINE_PX;
        const radius = APP_CONFIG.FOV_TRACK_MARK_RADIUS_PX;
        ctx.save();
        for (const [strokeStyle, lineWidth] of [[this.colors.annotationHalo, width + APP_CONFIG.FOV_ANNOTATION_HALO_PX], [color, width]]) {
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = lineWidth;
            if (rings.length > 1) {
                ctx.save();
                for (const ring of rings) {
                    ctx.beginPath();
                    ctx.rect(0, 0, this.width, this.height);
                    ctx.moveTo(ring.x + radius, ring.y);
                    ctx.arc(ring.x, ring.y, radius, 0, 2 * Math.PI);
                    ctx.clip('evenodd');
                }
                ctx.beginPath();
                ctx.moveTo(track[0].x, track[0].y);
                for (const p of track.slice(1)) ctx.lineTo(p.x, p.y);
                ctx.stroke();
                ctx.restore();
            }
            for (const ring of rings) {
                ctx.beginPath();
                ctx.arc(ring.x, ring.y, radius, 0, 2 * Math.PI);
                ctx.stroke();
            }
            if (tick) {
                // Square to the direction from the first end to the last
                const [first, last] = rings;
                const length = Math.max(Math.hypot(last.x - first.x, last.y - first.y), Number.EPSILON);
                const dx = -(last.y - first.y) / length * APP_CONFIG.FOV_TRACK_TICK_PX / 2;
                const dy = (last.x - first.x) / length * APP_CONFIG.FOV_TRACK_TICK_PX / 2;
                ctx.beginPath();
                ctx.moveTo(tick.x - dx, tick.y - dy);
                ctx.lineTo(tick.x + dx, tick.y + dy);
                ctx.stroke();
            }
        }
        ctx.restore();
    },

    /**
     * Remove all drag listeners by replacing canvas with a clone
     */
    removeDragListeners() {
        if (!this.canvas) return;
        const newCanvas = this.canvas.cloneNode(true);
        this.canvas.parentNode.replaceChild(newCanvas, this.canvas);
        this.canvas = newCanvas;
        this.ctx = newCanvas.getContext('2d');
        this.dragBox = null;
        this.isDragging = false;
        this.largeImage = null;
        this.canvas.style.cursor = 'default';
        this.canvas.classList.remove('fov-canvas-draggable');
    },

    /**
     * Setup drag event listeners on canvas, for Wider and the 15° field
     */
    setupDragListeners(onDragCallback) {
        // Once per canvas: Wider reloads its image on every telescope, sensor
        // or Sky Image change, and only the latest callback runs (Issue #331)
        this._onDrag = onDragCallback;
        if (this._dragListenersOn === this.canvas) return;
        this._dragListenersOn = this.canvas;
        // A touch on the canvas drags the frame instead of scrolling the page
        this.canvas.classList.add('fov-canvas-draggable');

        // Pointer events, so the frame drags by mouse, pen or touch; the
        // canvas captures the pointer, so a drag carries on outside it (Issue #433)
        const toCanvas = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            return {
                mx: (e.clientX - rect.left) * (this.width / rect.width),
                my: (e.clientY - rect.top) * (this.height / rect.height)
            };
        };
        // A small box, a long telescope's in the 15° field, can be grabbed
        // from a little outside it
        const inBox = ({ mx, my }) => {
            const { x, y, width, height } = this.dragBox;
            const reach = size => Math.max(size, APP_CONFIG.FOV_DRAG_MIN_GRAB_PX) / 2;
            return Math.abs(mx - (x + width / 2)) <= reach(width) && Math.abs(my - (y + height / 2)) <= reach(height);
        };

        this.canvas.addEventListener('pointerdown', (e) => {
            if (!this.dragBox || !e.isPrimary) return;
            const point = toCanvas(e);
            if (!inBox(point)) return;
            this.isDragging = true;
            this.dragOffsetX = point.mx - this.dragBox.x;
            this.dragOffsetY = point.my - this.dragBox.y;
            this.canvas.setPointerCapture(e.pointerId);
            this.canvas.style.cursor = 'grabbing';
        });

        // Moves the frame while dragging; otherwise shows the grab cursor over it
        this.canvas.addEventListener('pointermove', (e) => {
            if (!this.dragBox) return;
            const point = toCanvas(e);
            if (this.isDragging) {
                this.dragBox.x = point.mx - this.dragOffsetX;
                this.dragBox.y = point.my - this.dragOffsetY;
                this.clampDragBox();
                if (this._onDrag) this._onDrag();
                return;
            }
            this.canvas.style.cursor = inBox(point) ? 'grab' : 'default';
        });

        const endDrag = () => {
            if (!this.isDragging) return;
            this.isDragging = false;
            this.canvas.style.cursor = 'grab';
        };
        this.canvas.addEventListener('pointerup', endDrag);
        this.canvas.addEventListener('pointercancel', endDrag);
    },

    /**
     * Draw the crosshair, in the markers' blend: at the canvas center in
     * Actual, at the drag box's center in Wider and the 15° field (Issue #433)
     * @param {number} cx - Center X in canvas pixels
     * @param {number} cy - Center Y in canvas pixels
     */
    drawCrosshair(cx, cy) {
        const armLen = APP_CONFIG.FOV_CROSSHAIR_ARM_PX;
        const gapLen = APP_CONFIG.FOV_CROSSHAIR_GAP_PX;
        this.ctx.save();
        this.ctx.translate(cx, cy);
        this.ctx.globalCompositeOperation = this.colors.markerBlend;
        this.ctx.strokeStyle = this.colors.marker;
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(-armLen, 0);
        this.ctx.lineTo(-gapLen, 0);
        this.ctx.moveTo(gapLen, 0);
        this.ctx.lineTo(armLen, 0);
        this.ctx.moveTo(0, -armLen);
        this.ctx.lineTo(0, -gapLen);
        this.ctx.moveTo(0, gapLen);
        this.ctx.lineTo(0, armLen);
        this.ctx.stroke();
        this.ctx.beginPath();
        this.ctx.arc(0, 0, APP_CONFIG.FOV_CROSSHAIR_DOT_RADIUS_PX, 0, 2 * Math.PI);
        this.ctx.fillStyle = this.colors.marker;
        this.ctx.fill();
        this.ctx.restore();
    },

    /**
     * Draw the N marker just inside the frame edge, in the direction of north
     */
    drawNorthMarker() {
        const skyAngle = this.skyAngle();
        const inset = APP_CONFIG.FOV_NORTH_MARKER_INSET_PX;
        const ux = Math.sin(skyAngle);
        const uy = -Math.cos(skyAngle);
        const halfW = this.width / 2 - inset;
        const halfH = this.height / 2 - inset;
        const reach = Math.min(
            Math.abs(ux) > 1e-9 ? halfW / Math.abs(ux) : Infinity,
            Math.abs(uy) > 1e-9 ? halfH / Math.abs(uy) : Infinity
        );
        this.ctx.save();
        this.ctx.globalCompositeOperation = this.colors.markerBlend;
        this.ctx.fillStyle = this.colors.marker;
        this.ctx.font = `bold ${SettingsManager.scaledPx(13)}px sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText('N', this.width / 2 + ux * reach, this.height / 2 + uy * reach);
        this.ctx.restore();
    },

    /**
     * Draw FOV border rectangle
     * @param {number} width - Canvas width
     * @param {number} height - Canvas height
     */
    drawFOVBorder(width, height) {
        this.ctx.strokeStyle = this.colors.frame;
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(0, 0, width, height);
    },

    /**
     * Draw target shape (ellipse or circle), its major axis along its
     * position angle (Issue #467)
     * @param {number} centerX - Center X position
     * @param {number} centerY - Center Y position
     * @param {number} width - Major axis in pixels
     * @param {number} height - Minor axis in pixels
     * @param {number} axis - The major axis's direction, radians from x toward y
     */
    drawTarget(centerX, centerY, width, height, axis) {
        const radiusX = width / 2;
        const radiusY = height / 2;

        // Draw filled ellipse
        this.ctx.beginPath();
        this.ctx.ellipse(centerX, centerY, radiusX, radiusY, axis, 0, 2 * Math.PI);
        this.ctx.fillStyle = this.colors.targetFill;
        this.ctx.fill();

        // Layered outline: dark outer, dashed center (the gaps show the dark outer)
        // Dark outer
        this.ctx.beginPath();
        this.ctx.ellipse(centerX, centerY, radiusX, radiusY, axis, 0, 2 * Math.PI);
        this.ctx.strokeStyle = this.colors.outlineShadow;
        this.ctx.lineWidth = 5;
        this.ctx.setLineDash([]);
        this.ctx.stroke();

        // Dashed center
        this.ctx.beginPath();
        this.ctx.ellipse(centerX, centerY, radiusX, radiusY, axis, 0, 2 * Math.PI);
        this.ctx.strokeStyle = this.colors.targetOutline;
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([12, 8]);
        this.ctx.stroke();

        // Reset dash
        this.ctx.setLineDash([]);
    },

    /**
     * Draw draggable FOV box with crosshair for larger mode, square to the
     * view, since the camera turns both (Issue #537)
     */
    drawDragBox() {
        if (!this.dragBox) return;
        const { x, y, width, height } = this.dragBox;

        // Semi-transparent overlay outside the box: the canvas with the
        // box punched out by the even-odd fill rule
        this.ctx.save();
        this.ctx.fillStyle = this.colors.widerShade;
        this.ctx.beginPath();
        this.ctx.rect(0, 0, this.width, this.height);
        this.ctx.rect(x, y, width, height);
        this.ctx.fill('evenodd');
        this.ctx.restore();

        this.strokeDragBox();
        if (this.showCrosshair) this.drawCrosshair(x + width / 2, y + height / 2);
    },

    /**
     * The drag box's dashed border, in the markers' blend
     */
    strokeDragBox() {
        const { x, y, width, height } = this.dragBox;
        this.ctx.save();
        this.ctx.globalCompositeOperation = this.colors.markerBlend;
        this.ctx.strokeStyle = this.colors.marker;
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([6, 3]);
        this.ctx.strokeRect(x, y, width, height);
        this.ctx.setLineDash([]);
        this.ctx.restore();
    },

    /**
     * Put the drag box where the real frame is in the 15° field (Issue #469)
     * or Wider (Issue #537), at its size there
     * @param {{frameX: number, frameY: number}|null} place - its center's
     *   offset from the field's, in arcminutes; no box with none, or with
     *   the frame on the far side of the sky
     * @param {Object} frame - the real frame's FOV data
     * @param {Object} field - the view's
     */
    placeDragBox(place, frame, field) {
        if (!place || !Number.isFinite(place.frameX)) {
            this.dragBox = null;
            return;
        }
        // Each way by its own scale, as dragBoxCenter reads it: the canvas's
        // height is in whole pixels, so they differ a little
        const scaleX = this.width / field.tanWidthArcmin;
        const scaleY = this.height / field.tanHeightArcmin;
        const width = frame.tanWidthArcmin * scaleX;
        const height = frame.tanHeightArcmin * scaleY;
        this.dragBox = {
            x: this.width / 2 + place.frameX * scaleX - width / 2,
            y: this.height / 2 + place.frameY * scaleY - height / 2,
            width,
            height
        };
    },

    /**
     * Initialize the drag box at the canvas center. The box is the sensor
     * frame, a third of the Wider image each way.
     */
    initDragBox() {
        const boxW = Math.round(this.width / 3);
        const boxH = Math.round(this.height / 3);
        const cx = this.width / 2;
        const cy = this.height / 2;
        this.dragBox = {
            x: Math.round(cx - boxW / 2),
            y: Math.round(cy - boxH / 2),
            width: boxW,
            height: boxH
        };
    },

    /** Whether the drag box's center is on the canvas, where a drag keeps it */
    dragBoxInView() {
        if (!this.dragBox) return false;
        const cx = this.dragBox.x + this.dragBox.width / 2;
        const cy = this.dragBox.y + this.dragBox.height / 2;
        return cx >= 0 && cx <= this.width && cy >= 0 && cy <= this.height;
    },

    /**
     * Constrain drag box within canvas bounds
     */
    clampDragBox() {
        if (!this.dragBox) return;
        const halfW = this.dragBox.width / 2;
        const halfH = this.dragBox.height / 2;
        // Constrain center point within canvas bounds
        const cx = Math.max(0, Math.min(this.width, this.dragBox.x + halfW));
        const cy = Math.max(0, Math.min(this.height, this.dragBox.y + halfH));
        this.dragBox.x = cx - halfW;
        this.dragBox.y = cy - halfH;
    },

    /**
     * Draw draggable moon overlay. parameters are in pixels
     */
    drawMoon(centerX, centerY, radiusX, radiusY) {
        // Draw filled circle (moon is circular)
        const radius = Math.max(radiusX, radiusY); // Use larger dimension

        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
        this.ctx.fillStyle = this.colors.moonFill;
        this.ctx.fill();

        // Dark outer
        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
        this.ctx.strokeStyle = this.colors.outlineShadow;
        this.ctx.lineWidth = 5;
        this.ctx.setLineDash([]);
        this.ctx.stroke();

        // Ring
        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
        this.ctx.strokeStyle = this.colors.moonRing;
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([]);
        this.ctx.stroke();

        // Dashed center
        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
        this.ctx.strokeStyle = this.colors.moonDash;
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([12, 8]);
        this.ctx.stroke();

        // Reset dash
        this.ctx.setLineDash([]);
    }
};
