import {
  ProductBlueprintSchema,
  type LightingPreset,
  type MaterialFinish,
  type ProductBlueprint,
  type ProductPart,
  type Vec3,
} from "@forma3d/shared";

export interface AntigravityRunResult {
  blueprint: ProductBlueprint;
  durationMs: number;
  summary: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function tunePbrMaterial(part: ProductPart): ProductPart["material"] {
  const m = { ...part.material };
  switch (m.finish) {
    case "glass":
      m.metalness = clamp(m.metalness, 0, 0.12);
      m.roughness = clamp(m.roughness, 0.02, 0.16);
      m.opacity = clamp(m.opacity, 0.2, 0.68);
      break;
    case "metallic":
      m.metalness = clamp(Math.max(m.metalness, 0.82), 0.82, 0.98);
      m.roughness = clamp(m.roughness, 0.12, 0.38);
      m.opacity = 1;
      break;
    case "glossy":
      m.metalness = clamp(m.metalness, 0.04, 0.35);
      m.roughness = clamp(m.roughness, 0.05, 0.22);
      break;
    case "matte":
    case "leather":
    case "fabric":
      m.metalness = clamp(m.metalness, 0, 0.15);
      m.roughness = clamp(Math.max(m.roughness, 0.56), 0.56, 0.95);
      break;
    case "satin":
      m.metalness = clamp(m.metalness, 0.05, 0.45);
      m.roughness = clamp(m.roughness, 0.24, 0.52);
      break;
  }
  return m;
}

/**
 * Antigravity 3D QA & PBR Architect:
 * Deterministic, instantaneous post-processing pass over Codex Vision blueprints.
 * Ensures clean PBR response, valid hotspot anchors, non-overlapping Exploded View vectors,
 * and strips stray photo-billboard `reliefPlane` parts from non-generic multi-part assemblies.
 */
export function refineBlueprintWithAntigravity(params: {
  blueprint: ProductBlueprint;
  dominantColors: string[];
  userPrompt?: string;
}): AntigravityRunResult {
  const startedAt = Date.now();
  const bp = params.blueprint;

  const hasSolidGeometry = bp.parts.some((p) => p.geometryType !== "reliefPlane");
  const filteredParts =
    bp.category !== "generic" && hasSolidGeometry
      ? bp.parts.filter((p) => p.geometryType !== "reliefPlane")
      : bp.parts;

  const baseParts = filteredParts.length >= 3 ? filteredParts : bp.parts;

  let adjustedExplodes = 0;
  const seenExplodeKeys = new Set<string>();
  const parts: ProductPart[] = baseParts.map((part, idx) => {
    let explode: Vec3 = [...part.explodeVector] as Vec3;
    const key = explode.map((v) => Math.round(v * 5)).join(",");
    if (seenExplodeKeys.has(key) && idx > 0) {
      const angle = (idx / Math.max(1, baseParts.length)) * Math.PI * 2;
      explode = [
        Number((explode[0] + Math.cos(angle) * 0.28).toFixed(3)),
        Number((explode[1] + 0.14).toFixed(3)),
        Number((explode[2] + Math.sin(angle) * 0.28).toFixed(3)),
      ];
      adjustedExplodes += 1;
    }
    seenExplodeKeys.add(explode.map((v) => Math.round(v * 5)).join(","));

    return {
      ...part,
      explodeVector: explode,
      material: tunePbrMaterial(part),
    };
  });

  const partIds = new Set(parts.map((p) => p.id));
  let fixedHotspots = 0;
  const hotspots = bp.hotspots.map((h) => {
    if (partIds.has(h.targetPartId)) return h;
    let nearest = parts[0];
    let bestDist = Infinity;
    for (const p of parts) {
      const d = dist3(h.position, p.position);
      if (d < bestDist) {
        bestDist = d;
        nearest = p;
      }
    }
    fixedHotspots += 1;
    return { ...h, targetPartId: nearest.id };
  });

  const colorVariants = bp.colorVariants.map((variant) => ({
    ...variant,
    partColors: variant.partColors.filter((pc) => partIds.has(pc.partId)),
  }));

  const validated = ProductBlueprintSchema.parse({
    ...bp,
    parts,
    hotspots,
    colorVariants,
  });

  const notes: string[] = [
    `chuẩn hóa vật liệu PBR cho ${validated.parts.length} bộ phận`,
  ];
  if (adjustedExplodes > 0) {
    notes.push(`tách lại ${adjustedExplodes} vector Exploded View trùng hướng`);
  }
  if (fixedHotspots > 0) {
    notes.push(`gắn lại ${fixedHotspots} điểm chú thích vào đúng bộ phận`);
  }
  if (baseParts.length < bp.parts.length) {
    notes.push("loại tấm ảnh nền phụ khỏi mesh 3D");
  }

  return {
    blueprint: validated,
    durationMs: Math.max(1, Date.now() - startedAt),
    summary: `Antigravity Architect đã ${notes.join(", ")}.`,
  };
}

const COLOR_KEYWORDS: Array<[RegExp, string]> = [
  [/vàng hồng|rose gold/i, "#d99b8c"],
  [/vàng|gold|champagne/i, "#d4af63"],
  [/bạc|silver|bạch kim|titanium|nhôm/i, "#c5ccd6"],
  [/đen|black|obsidian|carbon/i, "#1c1f26"],
  [/trắng|white|sứ/i, "#f2f0eb"],
  [/đỏ|red|ruby/i, "#c83e3b"],
  [/cam|orange/i, "#e06d2b"],
  [/xanh lá|xanh rêu|ngọc|green|emerald/i, "#2f7d64"],
  [/xanh dương|xanh lam|cobalt|blue|navy/i, "#2563eb"],
  [/tím|purple|violet/i, "#7c3aed"],
  [/hồng|pink|rose/i, "#d9788b"],
  [/nâu|hổ phách|amber|brown|gỗ/i, "#b87433"],
];

const FINISH_KEYWORDS: Array<[RegExp, MaterialFinish]> = [
  [/thủy tinh|trong suốt|pha lê|glass/i, "glass"],
  [/kim loại|phay xước|chrome|thép|nhôm|titanium|metallic/i, "metallic"],
  [/bóng|glossy/i, "glossy"],
  [/bán bóng|satin/i, "satin"],
  [/da|leather/i, "leather"],
  [/vải|fabric/i, "fabric"],
  [/mờ|lì|nhám|matte/i, "matte"],
];

const LIGHTING_KEYWORDS: Array<[RegExp, LightingPreset]> = [
  [/tối|obsidian|dark|luxury/i, "luxury-dark"],
  [/ấm|vàng ấm|warm|editorial/i, "warm-editorial"],
  [/tự nhiên|ban ngày|loft|daylight/i, "daylight-loft"],
  [/sáng|bright|studio sáng/i, "studio-bright"],
];

/**
 * Applies fast, deterministic Vietnamese/English material, color, and lighting refinements.
 * Returns `null` if the instruction requires full generative 3D geometry editing via Codex.
 */
export function tryApplyQuickRefinementWithAntigravity(params: {
  blueprint: ProductBlueprint;
  instruction: string;
}): AntigravityRunResult | null {
  const startedAt = Date.now();
  const text = params.instruction.trim();
  const hexMatch = text.match(/#[0-9a-fA-F]{6}\b/);
  const matchedColor =
    hexMatch?.[0] ?? COLOR_KEYWORDS.find(([re]) => re.test(text))?.[1];
  const matchedFinish = FINISH_KEYWORDS.find(([re]) => re.test(text))?.[1];
  const matchedLighting = LIGHTING_KEYWORDS.find(([re]) => re.test(text))?.[1];

  if (!matchedColor && !matchedFinish && !matchedLighting) {
    return null;
  }

  const lower = text.toLowerCase();
  const matchedParts = params.blueprint.parts.filter((p) => {
    const tokens = p.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 2);
    return tokens.some((tok) => lower.includes(tok));
  });

  const targetIds = new Set(
    (matchedParts.length > 0 ? matchedParts : params.blueprint.parts).map(
      (p) => p.id
    )
  );

  const updatedParts = params.blueprint.parts.map((part) => {
    if (!targetIds.has(part.id)) return part;
    const nextPart: ProductPart = {
      ...part,
      material: {
        ...part.material,
        ...(matchedColor ? { color: matchedColor } : {}),
        ...(matchedFinish ? { finish: matchedFinish } : {}),
      },
    };
    return {
      ...nextPart,
      material: tunePbrMaterial(nextPart),
    };
  });

  const validated = ProductBlueprintSchema.parse({
    ...params.blueprint,
    lightingPreset: matchedLighting ?? params.blueprint.lightingPreset,
    parts: updatedParts,
  });

  return {
    blueprint: validated,
    durationMs: Math.max(1, Date.now() - startedAt),
    summary: `Antigravity đã cập nhật nhanh (${targetIds.size} bộ phận${matchedLighting ? `, ánh sáng ${matchedLighting}` : ""}) theo yêu cầu: "${text}"`,
  };
}
