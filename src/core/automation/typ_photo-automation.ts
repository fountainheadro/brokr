export type PhotoEnhancementCategoryId =
  | "technical_quality"
  | "lighting_color"
  | "decluttering"
  | "surface_retouching"
  | "structural_aesthetic";

export type PhotoEnhancementToggleId =
  // A. Corecții tehnice și calitate a imaginii
  | "upscaling_sharpening"
  | "denoising"
  | "perspective_distortion"
  | "hdr_bracketing"
  // B. Lumină, umbre și culoare
  | "white_balance"
  | "window_pull"
  | "shadow_recovery"
  | "color_grading"
  // C. Curățare de obiecte / Decluttering
  | "declutter_cables"
  | "declutter_personal_items"
  | "declutter_trash_cleaning"
  | "declutter_pet_accessories"
  | "declutter_laundry"
  | "declutter_messy_textiles_clothes"
  | "declutter_slippers_toys_sport"
  | "declutter_books_electronics_mugs"
  | "declutter_reflections"
  | "declutter_fridge_magnets"
  | "declutter_sink_dishes_sponges"
  | "declutter_countertop_clutter"
  | "declutter_toiletries"
  | "declutter_damp_towels_mats"
  | "declutter_toilet_brush_paper_scale"
  | "declutter_hallway_shoes_coats"
  | "declutter_boxes_mail_tools"
  // D. Retuș de suprafețe și detalii
  | "surface_imperfections"
  | "tv_fireplace_enhancement"
  // E. Modificări structurale și estetice
  | "virtual_staging"
  | "virtual_decluttering"
  | "surface_restyling";

export interface PhotoEnhancementToggleDef {
  id: PhotoEnhancementToggleId;
  categoryId: PhotoEnhancementCategoryId;
  subGroup?: string;
  label: string;
  promptSnippet: string;
  defaultEnabled: boolean;
}

export interface PhotoEnhancementCategoryDef {
  id: PhotoEnhancementCategoryId;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  items: PhotoEnhancementToggleDef[];
}

export interface PhotoEnhancementConfig {
  toggles: Record<PhotoEnhancementToggleId, boolean>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AgencyPhotoEnhancementConfigRecord {
  id: string;
  tenantId: string;
  photoConfig: PhotoEnhancementConfig;
  version: number;
  updatedBy: string;
  updatedAt: string;
}

export const BASE_PHOTO_ENHANCEMENT_PROMPT =
  "Enhance this interior real estate photograph realistically while preserving the room's true architecture, layout, permanent fixtures, materials, and structural integrity. Do not alter windows, doors, or structural defects.";

export const STRICT_ZERO_ADDITIONS_PROMPT =
  "STRICT ZERO-ADDITION & NO-HALLUCINATION RULE (NON-NEGOTIABLE): NEVER add, invent, or hallucinate ANY object, decoration, furniture piece, or architectural element that does not exist in the original photograph. Strictly forbidden additions include (but are not limited to): windows, doors, skylights, or wall openings (zero tolerance—never create a window where a solid wall exists), chairs, tables, sofas, lamps, vases, flowers, plants, framed photos/paintings/wall art, mirrors, cushions, rugs, curtains, appliances, or decor props. Every element in the output must already exist in the original photo.";

export const STRICT_ARCHITECTURAL_ZERO_ADDITIONS_PROMPT =
  "STRICT ARCHITECTURAL ZERO-ADDITION RULE (NON-NEGOTIABLE): NEVER add, invent, or alter architectural elements—strictly forbid adding windows, doors, wall openings, skylights, or changing room structure.";

export const STRICT_CAMERA_GEOMETRY_LOCK_PROMPT =
  "STRICT CAMERA, ANGLE & PERSPECTIVE LOCK (NO EXCEPTION): The camera viewpoint, photo angle, camera elevation/height, tilt, pitch, roll, zoom level, focal length, field of view, framing/crop, perspective angle, vanishing points, and perspective acuteness MUST NOT change at all—NO EXCEPTION. Keep exact 1:1 geometric alignment with the original photo without zooming in/out, panning, tilting, widening, or re-angling the room.";

export const STRICT_FURNITURE_SHAPE_AND_COVERS_PROMPT =
  "STRICT FURNITURE SHAPE, FIXTURE DETAILS & INTENTIONAL COVERS PRESERVATION: Preserve the exact geometric shape, silhouette, corners, edges, dimensions, legs, seams, rims, lids, colors, patterns, textures, pipes, hoses, and functional hardware of every existing furniture piece, appliance, sanitary fixture, and fixed accessory—NEVER morph, reshape, recolor, unify, smooth away, or remove functional parts. No matter how unusual, improbable, mismatched, or quirky a furniture piece, fixture, or accessory looks (for example, a two-tone toilet seat lid that is half white and half pink, mismatched cabinet doors, or unusual upholstery/finishes), ALWAYS preserve its exact original colors, color-splits, pattern, texture, and shape intact—NEVER 'normalize' or turn it plain white. A square or rectangular table must stay square or rectangular—never turned round/oval; a toilet cistern's water supply hose/pipe, valves, under-sink plumbing, and shower hoses are permanent fixtures and MUST NEVER be removed; real structural seams/contours such as the visible inner rim/lip of a closed toilet lid MUST NEVER be erased as 'extra lines' or blemishes. NEVER remove intentional home textiles or furniture covers as clutter—keep tablecloths/table covers, table runners, chair/sofa covers, fitted bedsheets/duvets, curtains, and area rugs in place (only smooth minor creases if needed, never strip them off).";

export const STRICT_EDGE_CONTINUATION_PROMPT =
  "STRICT LOCAL PATTERN & EMPTY-BACKGROUND CONTINUATION (EDGE EXTENSION & INPAINTING): Whenever minor edge extension (due to aspect-ratio matching) or decluttering inpainting must fill any area along furniture, cabinetry, shelving, walls, niches, flooring, tiles, or curtains, ALWAYS seamlessly continue ONLY what is known and immediately adjacent—NEVER invent, guess, or copy a different section from elsewhere (e.g., if a cabinet/bookcase has open shelves on top and closed doors on the bottom, extending upward must continue the adjacent open shelves—never add doors). When removing hanging clothes or clutter that covered a wall or recessed niche, fill the revealed space strictly with the plain, empty continuous vertical wall / empty niche back wall matching the surrounding wall—NEVER invent new shelves, ledges, racks, hooks, or compartments inside a revealed wall or niche.";

export const STRICT_MATERIAL_FIDELITY_PROMPT =
  "STRICT MATERIAL, COLOR & TEXTURE PRESERVATION: Faithfully preserve the exact original color, hue, finish, grain, pattern, and texture of all architectural surfaces AND all furniture, sanitaryware, and accessories—including flooring (wood, laminate, parquet, tiles, carpet), walls, accent walls, ceilings, structural beams, pillars/columns, soffits, doors, baseboards, window frames/materials, cabinets, and fixtures. Never shift or replace a surface's true color or texture (e.g., light golden/honey wood flooring must stay light golden/honey wood with the exact same plank direction, width, and grain—never darkened, repainted, or turned into a different wood species/color). Even if a structural element OR any furniture/fixture/accessory has an unusual, bold, two-tone, mismatched, or seemingly improbable color or pattern (for example, a red/burgundy painted beam near a white ceiling, or a half-white/half-pink toilet seat lid), KEEP its exact original colors, texture, and shape intact no matter what—NEVER repaint, whiten, blend, or 'normalize' it to look uniform. Only adjust brightness, contrast, and tonal balance subtly and proportionally to harmonize with the room's overall lighting and white-balance corrections.";

export const PHOTO_ENHANCEMENT_CATEGORIES: readonly PhotoEnhancementCategoryDef[] = [
  {
    id: "technical_quality",
    code: "A",
    title: "Corecții tehnice și calitate a imaginii",
    subtitle: "Technical & Quality",
    description:
      "Claritate, rezoluție, reducere zgomot, îndreptarea liniilor verticale și echilibrare HDR naturală.",
    items: [
      {
        id: "upscaling_sharpening",
        categoryId: "technical_quality",
        label: "Upscaling & Sharpening",
        promptSnippet:
          "Upscale resolution and subtly sharpen textures (wood, fabric, stone) without artifacts or over-sharpening.",
        defaultEnabled: true,
      },
      {
        id: "denoising",
        categoryId: "technical_quality",
        label: "Reducerea zgomotului (Denoising)",
        promptSnippet:
          "Remove digital noise and grain from dark corners and low-light areas while preserving fine details.",
        defaultEnabled: true,
      },
      {
        id: "perspective_distortion",
        categoryId: "technical_quality",
        label: "Corecția de perspectivă și distorsiune",
        promptSnippet:
          "Correct only subtle optical wide-angle lens barrel curvature while strictly keeping the exact original camera angle, elevation, tilt, zoom level, framing, and perspective acuteness unchanged.",
        defaultEnabled: true,
      },
      {
        id: "hdr_bracketing",
        categoryId: "technical_quality",
        label: "Îmbinare HDR (Bracketing)",
        promptSnippet:
          "Balance dynamic range as a natural HDR blend, keeping clear details in both bright highlights and deep shadows.",
        defaultEnabled: true,
      },
    ],
  },
  {
    id: "lighting_color",
    code: "B",
    title: "Lumină, umbre și culoare",
    subtitle: "Lighting, Shadows & Color",
    description:
      "Balans de alb neutru, recuperarea detaliilor prin ferestre, ridicarea umbrelor și color grading natural.",
    items: [
      {
        id: "white_balance",
        categoryId: "lighting_color",
        label: "Balans de alb și neutralizarea tentelor",
        promptSnippet:
          "Neutralize unnatural yellow/tungsten or green/blue color casts so genuinely white walls and ceilings look naturally white, without shifting the true inherent color or texture of wood floors, colored/accent walls, painted beams, pillars, doors, or window materials.",
        defaultEnabled: true,
      },
      {
        id: "window_pull",
        categoryId: "lighting_color",
        label: "Recuperarea detaliilor de pe fereastră (Window Pull)",
        promptSnippet:
          "Balance interior lighting with exterior brightness so windows are not blown out and the outdoor view remains visible.",
        defaultEnabled: true,
      },
      {
        id: "shadow_recovery",
        categoryId: "lighting_color",
        label: "Corectarea și înmuierea umbrelor",
        promptSnippet:
          "Lift shadows smoothly to reveal details and soften harsh shadows from flash or direct sunlight.",
        defaultEnabled: true,
      },
      {
        id: "color_grading",
        categoryId: "lighting_color",
        label: "Color grading subtil",
        promptSnippet:
          "Apply subtle, warm, inviting, and realistic color grading with natural saturation and contrast, adjusting tones proportionally while strictly preserving the original color and texture of floors, walls, ceilings, and window frames.",
        defaultEnabled: true,
      },
    ],
  },
  {
    id: "decluttering",
    code: "C",
    title: "Curățare de obiecte / Decluttering",
    subtitle: "Object Removal & Inpainting",
    description:
      "Eliminarea obiectelor mărunte, personale sau a dezordinii vizuale pe zone ale locuinței, păstrând mobilierul permanent.",
    items: [
      // General
      {
        id: "declutter_cables",
        categoryId: "decluttering",
        subGroup: "General",
        label: "Cabluri, prelungitoare, încărcătoare",
        promptSnippet:
          "Remove only loose electrical cables, extension cords, and device chargers—NEVER remove permanent plumbing, water supply hoses/pipes (such as toilet cistern water inlet hoses, under-sink pipes, shower hoses), radiator pipes, or fixed utility lines.",
        defaultEnabled: true,
      },
      {
        id: "declutter_personal_items",
        categoryId: "decluttering",
        subGroup: "General",
        label: "Obiecte personale (poze, chei, telecomenzi, acte)",
        promptSnippet:
          "Remove personal items including family photos, keys, remote controls, and loose documents.",
        defaultEnabled: true,
      },
      {
        id: "declutter_trash_cleaning",
        categoryId: "decluttering",
        subGroup: "General",
        label: "Coșuri de gunoi, produse curățenie (mop, aspirator)",
        promptSnippet:
          "Remove trash cans and cleaning supplies such as mops, brooms, buckets, and vacuum cleaners.",
        defaultEnabled: true,
      },
      {
        id: "declutter_pet_accessories",
        categoryId: "decluttering",
        subGroup: "General",
        label: "Accesorii animale (boluri, litiere, jucării)",
        promptSnippet:
          "Remove pet accessories including food/water bowls, litter boxes, beds, and toys.",
        defaultEnabled: true,
      },
      {
        id: "declutter_laundry",
        categoryId: "decluttering",
        subGroup: "General",
        label: "Rufe la uscat, coșuri de rufe",
        promptSnippet: "Remove drying racks, hanging laundry, and laundry baskets.",
        defaultEnabled: true,
      },
      // Living / Dormitor
      {
        id: "declutter_messy_textiles_clothes",
        categoryId: "decluttering",
        subGroup: "Living / Dormitor",
        label: "Pături/perne mototolite, haine lăsate la vedere",
        promptSnippet:
          "Remove only stray loose clothing and messy tossed blankets/pillows—NEVER remove intentional home textiles such as tablecloths/table covers, sofa/chair covers, fitted bedsheets/duvets, curtains, or rugs.",
        defaultEnabled: true,
      },
      {
        id: "declutter_slippers_toys_sport",
        categoryId: "decluttering",
        subGroup: "Living / Dormitor",
        label: "Papuci, jucării, echipament sport",
        promptSnippet: "Remove slippers, children's toys, and fitness/sports equipment.",
        defaultEnabled: true,
      },
      {
        id: "declutter_books_electronics_mugs",
        categoryId: "decluttering",
        subGroup: "Living / Dormitor",
        label: "Cărți, reviste, laptopuri, căni, sticle",
        promptSnippet:
          "Remove loose books, magazines, laptops, mugs, glasses, and water bottles.",
        defaultEnabled: true,
      },
      {
        id: "declutter_reflections",
        categoryId: "decluttering",
        subGroup: "Living / Dormitor",
        label: "Reflexii (fotograf, trepied) în oglinzi/TV",
        promptSnippet:
          "Remove reflections of the photographer, tripod, or camera flash from mirrors, windows, and TV screens.",
        defaultEnabled: true,
      },
      // Bucătărie
      {
        id: "declutter_fridge_magnets",
        categoryId: "decluttering",
        subGroup: "Bucătărie",
        label: "Magneți și poze de pe frigider",
        promptSnippet: "Remove magnets, photos, notes, and drawings from the refrigerator.",
        defaultEnabled: true,
      },
      {
        id: "declutter_sink_dishes_sponges",
        categoryId: "decluttering",
        subGroup: "Bucătărie",
        label: "Vase în chiuvetă, bureți, detergenți, lavete",
        promptSnippet:
          "Remove dishes from the sink/drying rack, sponges, dish soap, and small cleaning wipe rags next to the sink—NEVER remove tablecloths, table covers, or dining-table runners.",
        defaultEnabled: true,
      },
      {
        id: "declutter_countertop_clutter",
        categoryId: "decluttering",
        subGroup: "Bucătărie",
        label: "Electrocasnice mici în exces, borcane, condimente, ambalaje",
        promptSnippet:
          "Declutter countertops by removing excess small appliances, jars, spice bottles, and food packaging.",
        defaultEnabled: true,
      },
      // Baie
      {
        id: "declutter_toiletries",
        categoryId: "decluttering",
        subGroup: "Baie",
        label: "Șampoane, săpunuri, periuțe, creme, machiaj",
        promptSnippet:
          "Remove toiletries including shampoos, soaps, toothbrushes, creams, and makeup products.",
        defaultEnabled: true,
      },
      {
        id: "declutter_damp_towels_mats",
        categoryId: "decluttering",
        subGroup: "Baie",
        label: "Prosoape umede, halate, covorașe mototolite",
        promptSnippet: "Remove damp towels, bathrobes, and messy bath mats.",
        defaultEnabled: true,
      },
      {
        id: "declutter_toilet_brush_paper_scale",
        categoryId: "decluttering",
        subGroup: "Baie",
        label: "Perie WC, hârtie rezervă, cântar",
        promptSnippet: "Remove toilet brushes, spare toilet paper rolls, and bathroom scales.",
        defaultEnabled: true,
      },
      // Hol / Balcon
      {
        id: "declutter_hallway_shoes_coats",
        categoryId: "decluttering",
        subGroup: "Hol / Balcon",
        label: "Încălțăminte, geci, genți, umbrele",
        promptSnippet: "Remove shoes, coats, bags, and umbrellas from hallways and coat racks.",
        defaultEnabled: true,
      },
      {
        id: "declutter_boxes_mail_tools",
        categoryId: "decluttering",
        subGroup: "Hol / Balcon",
        label: "Cutii, corespondență, ghivece goale, unelte",
        promptSnippet: "Remove delivery boxes, mail, empty flower pots, and stored tools.",
        defaultEnabled: true,
      },
    ],
  },
  {
    id: "surface_retouching",
    code: "D",
    title: "Retuș de suprafețe și detalii",
    subtitle: "Surface Retouching",
    description:
      "Curățarea micilor pete, amprente sau praf și completarea ecranelor TV ori a șemineelor goale.",
    items: [
      {
        id: "surface_imperfections",
        categoryId: "surface_retouching",
        label: "Curățarea suprafețelor și micilor imperfecțiuni",
        promptSnippet:
          "Remove minor surface stains on carpets/walls, light scratches on floors, smudges on stainless steel appliances, and visible dust—NEVER erase real structural seams, joints, lids, rims, or functional fixture edges (such as the visible inner lip/rim of a closed toilet lid, door seams, or grout lines).",
        defaultEnabled: true,
      },
      {
        id: "tv_fireplace_enhancement",
        categoryId: "surface_retouching",
        label: "Ecrane TV / Șeminee",
        promptSnippet:
          "Replace blank black TV screens with a subtle, neutral image or add a realistic fire inside empty fireplaces (only when applicable).",
        defaultEnabled: false,
      },
    ],
  },
  {
    id: "structural_aesthetic",
    code: "E",
    title: "Modificări structurale și estetice",
    subtitle: "Virtual Staging & Renovation",
    description:
      "Opțiuni avansate de mobilare virtuală, golire virtuală sau împrospătare a finisajelor (activate doar intenționat).",
    items: [
      {
        id: "virtual_staging",
        categoryId: "structural_aesthetic",
        label: "Virtual Staging (mobilare virtuală)",
        promptSnippet:
          "Virtually stage empty rooms with realistic furniture matching the property's style and lighting.",
        defaultEnabled: false,
      },
      {
        id: "virtual_decluttering",
        categoryId: "structural_aesthetic",
        label: "Golirea virtuală (Virtual Decluttering)",
        promptSnippet:
          "Remove all existing old or worn furniture to showcase the empty room potential.",
        defaultEnabled: false,
      },
      {
        id: "surface_restyling",
        categoryId: "structural_aesthetic",
        label: "Restilizare de suprafețe",
        promptSnippet:
          "Refresh worn surfaces such as wall paint, flooring, or countertops with clean, modern finishes.",
        defaultEnabled: false,
      },
    ],
  },
] as const;

export const ALL_PHOTO_ENHANCEMENT_TOGGLES: readonly PhotoEnhancementToggleDef[] =
  PHOTO_ENHANCEMENT_CATEGORIES.flatMap((cat) => cat.items);

export function createDefaultPhotoEnhancementConfig(): PhotoEnhancementConfig {
  const toggles = {} as Record<PhotoEnhancementToggleId, boolean>;
  for (const item of ALL_PHOTO_ENHANCEMENT_TOGGLES) {
    toggles[item.id] = item.defaultEnabled;
  }
  return { toggles };
}

export const DEFAULT_PHOTO_ENHANCEMENT_CONFIG: PhotoEnhancementConfig =
  createDefaultPhotoEnhancementConfig();

/**
 * Strictly validates and normalizes an incoming PhotoEnhancementConfig against the
 * authoritative toggle allowlist. Unknown keys are discarded; missing keys fall back
 * to their defined defaults.
 */
export function normalizePhotoEnhancementConfig(raw: unknown): PhotoEnhancementConfig {
  const defaults = createDefaultPhotoEnhancementConfig();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const rawToggles =
    obj.toggles && typeof obj.toggles === "object"
      ? (obj.toggles as Record<string, unknown>)
      : obj;

  const toggles = { ...defaults.toggles };
  for (const item of ALL_PHOTO_ENHANCEMENT_TOGGLES) {
    if (typeof rawToggles[item.id] === "boolean") {
      toggles[item.id] = rawToggles[item.id] as boolean;
    }
  }

  return {
    toggles,
    ...(typeof obj.updatedAt === "string" ? { updatedAt: obj.updatedAt } : {}),
    ...(typeof obj.updatedBy === "string" ? { updatedBy: obj.updatedBy } : {}),
  };
}

/**
 * Counts active toggles across the whole preset or within a single category.
 */
export function countEnabledPhotoToggles(
  config: PhotoEnhancementConfig,
  categoryId?: PhotoEnhancementCategoryId
): { enabled: number; total: number } {
  const list = categoryId
    ? PHOTO_ENHANCEMENT_CATEGORIES.find((c) => c.id === categoryId)?.items || []
    : ALL_PHOTO_ENHANCEMENT_TOGGLES;
  let enabled = 0;
  for (const item of list) {
    if (config.toggles[item.id]) enabled++;
  }
  return { enabled, total: list.length };
}

/**
 * Dynamically builds the final Gemini image-enhancement prompt strictly from the
 * agency's saved boolean toggles using the server-authoritative prompt snippets.
 */
export function buildDynamicPhotoEnhancementPrompt(
  rawConfig?: PhotoEnhancementConfig | null
): {
  prompt: string;
  enabledToggleIds: PhotoEnhancementToggleId[];
  enabledCount: number;
} {
  const config = normalizePhotoEnhancementConfig(rawConfig);
  const enabledItems = ALL_PHOTO_ENHANCEMENT_TOGGLES.filter(
    (item) => config.toggles[item.id] === true
  );

  const allowSurfaceRestyling = config.toggles.surface_restyling === true;
  const allowVirtualStaging = config.toggles.virtual_staging === true;
  const allowVirtualDecluttering = config.toggles.virtual_decluttering === true;
  const lines: string[] = [
    BASE_PHOTO_ENHANCEMENT_PROMPT,
    "",
    STRICT_CAMERA_GEOMETRY_LOCK_PROMPT,
    "",
    allowVirtualStaging
      ? STRICT_ARCHITECTURAL_ZERO_ADDITIONS_PROMPT
      : STRICT_ZERO_ADDITIONS_PROMPT,
  ];

  if (!allowVirtualDecluttering) {
    lines.push("", STRICT_FURNITURE_SHAPE_AND_COVERS_PROMPT);
  }

  lines.push("", STRICT_EDGE_CONTINUATION_PROMPT);

  if (!allowSurfaceRestyling) {
    lines.push("", STRICT_MATERIAL_FIDELITY_PROMPT);
  }

  if (enabledItems.length > 0) {
    lines.push("", "Apply ONLY the following enabled enhancements:");
    for (const item of enabledItems) {
      lines.push(`- ${item.promptSnippet}`);
    }
  }

  lines.push(
    "",
    allowSurfaceRestyling
      ? "Output a clean, sharp, photorealistic real-estate listing photograph optimized for 1024px display with exact 1:1 original camera angle, elevation, tilt, zoom, and perspective (no exception), and zero invented architectural elements."
      : "Output a clean, sharp, photorealistic real-estate listing photograph optimized for 1024px display, keeping exact 1:1 original camera angle, elevation, tilt, zoom, and perspective (no exception), zero invented objects or windows, and strictly preserving the original color, hue, and texture of floors, walls, ceilings, doors, and window materials with only proportional lighting/tone adjustments."
  );

  return {
    prompt: lines.join("\n"),
    enabledToggleIds: enabledItems.map((i) => i.id),
    enabledCount: enabledItems.length,
  };
}
