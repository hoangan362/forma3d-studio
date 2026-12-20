import { z } from "zod";

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const ProductCategorySchema = z.enum([
  "footwear",
  "audio",
  "bottle",
  "watch",
  "bag",
  "electronics",
  "furniture",
  "eyewear",
  "appliance",
  "generic",
]);
export type ProductCategory = z.infer<typeof ProductCategorySchema>;

export const LightingPresetSchema = z.enum([
  "studio-bright",
  "luxury-dark",
  "warm-editorial",
  "daylight-loft",
]);
export type LightingPreset = z.infer<typeof LightingPresetSchema>;

export const GeometryTypeSchema = z.enum([
  "roundedBox",
  "cylinder",
  "capsule",
  "sphere",
  "torus",
  "cone",
  "reliefPlane",
]);
export type GeometryType = z.infer<typeof GeometryTypeSchema>;

export const MaterialFinishSchema = z.enum([
  "matte",
  "satin",
  "glossy",
  "metallic",
  "glass",
  "leather",
  "fabric",
]);
export type MaterialFinish = z.infer<typeof MaterialFinishSchema>;

export const TextureRoleSchema = z.enum(["heroFront", "wrapLabel", "solid"]);
export type TextureRole = z.infer<typeof TextureRoleSchema>;

export const PartMaterialSchema = z.object({
  color: z.string(),
  finish: MaterialFinishSchema,
  metalness: z.number().min(0).max(1),
  roughness: z.number().min(0).max(1),
  opacity: z.number().min(0.05).max(1),
});
export type PartMaterial = z.infer<typeof PartMaterialSchema>;

export const ProductPartSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string(),
  geometryType: GeometryTypeSchema,
  position: Vec3Schema,
  rotation: Vec3Schema,
  scale: Vec3Schema,
  explodeVector: Vec3Schema,
  textureRole: TextureRoleSchema,
  material: PartMaterialSchema,
});
export type ProductPart = z.infer<typeof ProductPartSchema>;

export const PartColorOverrideSchema = z.object({
  partId: z.string().min(1),
  color: z.string(),
  finish: MaterialFinishSchema,
});
export type PartColorOverride = z.infer<typeof PartColorOverrideSchema>;

export const ColorVariantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  swatchHex: z.string(),
  partColors: z.array(PartColorOverrideSchema),
});
export type ColorVariant = z.infer<typeof ColorVariantSchema>;

export const HotspotCategorySchema = z.enum([
  "material",
  "dimension",
  "feature",
  "craftsmanship",
]);
export type HotspotCategory = z.infer<typeof HotspotCategorySchema>;

export const HotspotItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: HotspotCategorySchema,
  description: z.string(),
  specValue: z.string(),
  position: Vec3Schema,
  targetPartId: z.string(),
});
export type HotspotItem = z.infer<typeof HotspotItemSchema>;

export const ProductBlueprintSchema = z.object({
  id: z.string().min(1),
  productName: z.string().min(1),
  brandStyle: z.string(),
  category: ProductCategorySchema,
  summary: z.string(),
  dimensionsCm: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
    depth: z.number().positive(),
  }),
  lightingPreset: LightingPresetSchema,
  parts: z.array(ProductPartSchema).min(3).max(18),
  colorVariants: z.array(ColorVariantSchema).min(1).max(6),
  hotspots: z.array(HotspotItemSchema).min(1).max(8),
});
export type ProductBlueprint = z.infer<typeof ProductBlueprintSchema>;

export type GenerationMode = "auto" | "hybrid-instant" | "hybrid-glb" | "fast-local";
export type External3DProvider = "none" | "fal" | "tripo" | "meshy";
export type ProductViewAngle = "front" | "back" | "left" | "right";

export type AgentName =
  | "system"
  | "sharp"
  | "codex"
  | "antigravity"
  | "image-to-3d";

export type AgentStepStatus =
  | "pending"
  | "running"
  | "done"
  | "skipped"
  | "fallback"
  | "error";

export interface AgentTraceStep {
  id: string;
  agent: AgentName;
  title: string;
  status: AgentStepStatus;
  detail: string;
  durationMs?: number;
  timestamp: string;
}

export interface JobRecord {
  id: string;
  mode: GenerationMode;
  provider: External3DProvider;
  status: "queued" | "running" | "ready" | "error";
  imageUrl: string;
  imageUrls?: Partial<Record<ProductViewAngle, string>>;
  viewCount?: number;
  dominantColors: string[];
  aspectRatio: number;
  glbUrl: string | null;
  blueprint: ProductBlueprint | null;
  trace: AgentTraceStep[];
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface HealthResponse {
  ok: boolean;
  codexAvailable: boolean;
  antigravityAvailable: boolean;
  antigravityEngine: string;
  configuredProviders: External3DProvider[];
  defaultGlbProvider: External3DProvider;
}

export interface RefineRequest {
  instruction: string;
  blueprint: ProductBlueprint;
  preferredAgent?: "codex" | "antigravity";
}
