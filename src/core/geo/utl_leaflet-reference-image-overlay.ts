export interface GeoReferenceImageState {
  url: string;
  fileName: string;
  centerLat: number;
  centerLng: number;
  widthMeters: number;
  aspectRatio: number;
  rotationDeg: number;
  opacityPct: number;
  locked: boolean;
  visible: boolean;
}

export const REFERENCE_IMAGE_OPACITY_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
export const MIN_REF_IMAGE_WIDTH_METERS = 100;
export const MAX_REF_IMAGE_WIDTH_METERS = 45_000;

export function clampRefImageWidth(meters: number): number {
  if (!Number.isFinite(meters)) return 2500;
  return Math.max(MIN_REF_IMAGE_WIDTH_METERS, Math.min(MAX_REF_IMAGE_WIDTH_METERS, Math.round(meters)));
}

export function normalizeRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = ((deg + 180) % 360 + 360) % 360 - 180;
  if (r === -180) r = 180;
  return Math.round(r * 10) / 10;
}

export interface ReferenceImageOverlayController {
  update: (state: GeoReferenceImageState | null) => void;
  destroy: () => void;
}

/**
 * Mounts an interactive georeferenced image overlay inside a dedicated Leaflet pane
 * at z-index 300 — strictly BETWEEN base map tiles (200) and H3 Res 10 cells (400).
 *
 * When unlocked: supports direct drag-and-drop positioning, corner drag resizing,
 * and top-handle visual rotation without shifting the map underneath.
 * When locked: becomes pointer-events: none and stays geographically anchored
 * across all zoom/pan operations while painting H3 Res 10 cells on top.
 */
export function mountReferenceImageOverlay(
  map: any,
  L: any,
  onPatchState: (patch: Partial<GeoReferenceImageState>) => void
): ReferenceImageOverlayController {
  const paneName = "brokrRefImagePane";
  let pane = map.getPane(paneName) as HTMLElement | undefined;
  if (!pane) {
    pane = map.createPane(paneName) as HTMLElement;
    pane.style.zIndex = "300";
  }

  const wrapper = document.createElement("div");
  wrapper.style.position = "absolute";
  wrapper.style.top = "0";
  wrapper.style.left = "0";
  wrapper.style.transformOrigin = "center center";
  wrapper.style.userSelect = "none";
  wrapper.style.touchAction = "none";
  wrapper.style.display = "none";
  wrapper.style.boxSizing = "border-box";

  const img = document.createElement("img");
  img.draggable = false;
  img.alt = "Imagine referință hartă";
  img.style.width = "100%";
  img.style.height = "100%";
  img.style.display = "block";
  img.style.pointerEvents = "none";
  img.style.userSelect = "none";
  wrapper.appendChild(img);

  // Corner resize handles + top rotation handle (shown only when unlocked)
  const controlsHost = document.createElement("div");
  controlsHost.style.position = "absolute";
  controlsHost.style.inset = "0";
  controlsHost.style.pointerEvents = "none";
  wrapper.appendChild(controlsHost);

  const cornerDefs: Array<{ key: string; style: Partial<CSSStyleDeclaration> }> = [
    { key: "nw", style: { top: "-7px", left: "-7px", cursor: "nwse-resize" } },
    { key: "ne", style: { top: "-7px", right: "-7px", cursor: "nesw-resize" } },
    { key: "sw", style: { bottom: "-7px", left: "-7px", cursor: "nesw-resize" } },
    { key: "se", style: { bottom: "-7px", right: "-7px", cursor: "nwse-resize" } },
  ];

  const makeHandle = (size: number, bg: string) => {
    const el = document.createElement("div");
    el.style.position = "absolute";
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.borderRadius = "9999px";
    el.style.background = bg;
    el.style.border = "2px solid #ffffff";
    el.style.boxShadow = "0 1px 4px rgba(15,23,42,0.45)";
    el.style.pointerEvents = "auto";
    return el;
  };

  for (const def of cornerDefs) {
    const handle = makeHandle(14, "#1a2b42");
    handle.dataset.refHandle = `resize-${def.key}`;
    Object.assign(handle.style, def.style);
    controlsHost.appendChild(handle);
  }

  const rotStem = document.createElement("div");
  rotStem.style.position = "absolute";
  rotStem.style.top = "-26px";
  rotStem.style.left = "50%";
  rotStem.style.width = "2px";
  rotStem.style.height = "26px";
  rotStem.style.marginLeft = "-1px";
  rotStem.style.background = "#c8a96e";
  controlsHost.appendChild(rotStem);

  const rotHandle = makeHandle(16, "#c8a96e");
  rotHandle.dataset.refHandle = "rotate";
  rotHandle.title = "Trage pentru a roti imaginea";
  rotHandle.style.top = "-34px";
  rotHandle.style.left = "50%";
  rotHandle.style.marginLeft = "-8px";
  rotHandle.style.cursor = "grab";
  controlsHost.appendChild(rotHandle);

  pane.appendChild(wrapper);

  let currentState: GeoReferenceImageState | null = null;
  let lastPxWidth = 0;
  let lastPxHeight = 0;

  const metersPerPixelAt = (lat: number, zoom: number) =>
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);

  const overlayPane = map.getPane("overlayPane") as HTMLElement | undefined;

  const setOverlayPassThrough = (passThrough: boolean) => {
    if (!overlayPane) return;
    overlayPane.style.pointerEvents = passThrough ? "none" : "";
    const canvases = overlayPane.querySelectorAll("canvas, svg");
    canvases.forEach((node) => {
      (node as HTMLElement).style.pointerEvents = passThrough ? "none" : "";
    });
  };

  const syncDomLayout = () => {
    if (!currentState || !currentState.visible || !currentState.url) {
      wrapper.style.display = "none";
      setOverlayPassThrough(false);
      return;
    }

    const zoom = map.getZoom();
    const mpp = Math.max(0.01, metersPerPixelAt(currentState.centerLat, zoom));
    const pxWidth = Math.max(24, currentState.widthMeters / mpp);
    const ratio = currentState.aspectRatio > 0 ? currentState.aspectRatio : 1;
    const pxHeight = Math.max(24, pxWidth / ratio);
    lastPxWidth = pxWidth;
    lastPxHeight = pxHeight;

    const pt = map.latLngToLayerPoint([currentState.centerLat, currentState.centerLng]);
    const left = pt.x - pxWidth / 2;
    const top = pt.y - pxHeight / 2;

    wrapper.style.display = "block";
    wrapper.style.width = `${pxWidth}px`;
    wrapper.style.height = `${pxHeight}px`;
    wrapper.style.transform = `translate3d(${left}px, ${top}px, 0) rotate(${currentState.rotationDeg}deg)`;
    img.style.opacity = String(Math.max(0, Math.min(1, currentState.opacityPct / 100)));

    if (img.src !== currentState.url) {
      img.src = currentState.url;
    }

    if (currentState.locked) {
      wrapper.style.pointerEvents = "none";
      wrapper.style.outline = "none";
      wrapper.style.cursor = "default";
      controlsHost.style.display = "none";
      setOverlayPassThrough(false);
    } else {
      wrapper.style.pointerEvents = "auto";
      wrapper.style.outline = "2px dashed #c8a96e";
      wrapper.style.outlineOffset = "0px";
      wrapper.style.cursor = "move";
      controlsHost.style.display = "block";
      setOverlayPassThrough(true);
    }
  };

  // Prevent Leaflet map drag / click / brush when interacting with unlocked image
  const stopLeafletPropagation = (ev: Event) => {
    if (!currentState || currentState.locked) return;
    ev.stopPropagation();
  };
  wrapper.addEventListener("mousedown", stopLeafletPropagation);
  wrapper.addEventListener("click", stopLeafletPropagation);
  wrapper.addEventListener("dblclick", stopLeafletPropagation);

  const onPointerDown = (e: PointerEvent) => {
    if (!currentState || currentState.locked || !currentState.visible) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    e.preventDefault();
    e.stopPropagation();

    const target = e.target as HTMLElement | null;
    const handleType = target?.dataset?.refHandle || "move";
    const startState = { ...currentState };
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startLayerPt = map.latLngToLayerPoint([startState.centerLat, startState.centerLng]);

    const rect = map.getContainer().getBoundingClientRect();
    const centerContainerPt = map.latLngToContainerPoint([startState.centerLat, startState.centerLng]);
    const centerScreenX = rect.left + centerContainerPt.x;
    const centerScreenY = rect.top + centerContainerPt.y;
    const startDistFromCenter = Math.max(
      12,
      Math.hypot(startClientX - centerScreenX, startClientY - centerScreenY)
    );
    const startAngleRad = Math.atan2(startClientY - centerScreenY, startClientX - centerScreenX);

    const wasDraggingEnabled = map.dragging && map.dragging.enabled();
    if (wasDraggingEnabled) map.dragging.disable();

    const onWindowMove = (ev: PointerEvent) => {
      ev.preventDefault();
      if (handleType === "move") {
        const dx = ev.clientX - startClientX;
        const dy = ev.clientY - startClientY;
        const nextPt = L.point(startLayerPt.x + dx, startLayerPt.y + dy);
        const nextLatLng = map.layerPointToLatLng(nextPt);
        const patch = {
          centerLat: Number(nextLatLng.lat.toFixed(6)),
          centerLng: Number(nextLatLng.lng.toFixed(6)),
        };
        currentState = { ...currentState!, ...patch };
        syncDomLayout();
        onPatchState(patch);
      } else if (handleType.startsWith("resize-")) {
        const currDist = Math.max(
          10,
          Math.hypot(ev.clientX - centerScreenX, ev.clientY - centerScreenY)
        );
        const scale = currDist / startDistFromCenter;
        const nextWidth = clampRefImageWidth(startState.widthMeters * scale);
        const patch = { widthMeters: nextWidth };
        currentState = { ...currentState!, ...patch };
        syncDomLayout();
        onPatchState(patch);
      } else if (handleType === "rotate") {
        const currAngleRad = Math.atan2(ev.clientY - centerScreenY, ev.clientX - centerScreenX);
        const deltaDeg = ((currAngleRad - startAngleRad) * 180) / Math.PI;
        const nextRot = normalizeRotationDeg(startState.rotationDeg + deltaDeg);
        const patch = { rotationDeg: nextRot };
        currentState = { ...currentState!, ...patch };
        syncDomLayout();
        onPatchState(patch);
      }
    };

    const onWindowUp = () => {
      window.removeEventListener("pointermove", onWindowMove);
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("pointercancel", onWindowUp);
      if (wasDraggingEnabled && map.dragging) map.dragging.enable();
    };

    window.addEventListener("pointermove", onWindowMove, { passive: false });
    window.addEventListener("pointerup", onWindowUp);
    window.addEventListener("pointercancel", onWindowUp);
  };

  wrapper.addEventListener("pointerdown", onPointerDown);
  map.on("move zoom viewreset moveend zoomend", syncDomLayout);

  // Keep references used so TS never flags unused locals
  void lastPxWidth;
  void lastPxHeight;

  return {
    update(nextState) {
      currentState = nextState ? { ...nextState } : null;
      syncDomLayout();
    },
    destroy() {
      setOverlayPassThrough(false);
      map.off("move zoom viewreset moveend zoomend", syncDomLayout);
      wrapper.removeEventListener("mousedown", stopLeafletPropagation);
      wrapper.removeEventListener("click", stopLeafletPropagation);
      wrapper.removeEventListener("dblclick", stopLeafletPropagation);
      wrapper.removeEventListener("pointerdown", onPointerDown);
      if (wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper);
      }
    },
  };
}
