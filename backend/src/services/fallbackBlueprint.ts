import {
  ProductBlueprintSchema,
  type ProductBlueprint,
} from "@forma3d/shared";

export interface FallbackBlueprintInput {
  jobId: string;
  originalName: string;
  aspectRatio: number;
  dominantColors: string[];
  userPrompt?: string;
}

function cleanProductTitle(originalName: string, userPrompt?: string): string {
  if (userPrompt && userPrompt.trim().length >= 4) {
    const trimmed = userPrompt.trim();
    return trimmed.length > 52 ? `${trimmed.slice(0, 49)}...` : trimmed;
  }
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!base) return "Sản Phẩm TMĐT 3D Studio";
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function buildFallbackBlueprint(
  input: FallbackBlueprintInput
): ProductBlueprint {
  const primary = input.dominantColors[0] || "#2c313c";
  const secondary = input.dominantColors[1] || "#1c2028";
  const accent = input.dominantColors[2] || "#d4a459";

  const clampedRatio = Math.max(0.6, Math.min(1.6, input.aspectRatio || 1));
  const width = Number((1.45 * Math.sqrt(clampedRatio)).toFixed(2));
  const height = Number((1.45 / Math.sqrt(clampedRatio)).toFixed(2));
  const depth = Number(Math.max(0.55, Math.min(0.95, width * 0.56)).toFixed(2));

  const blueprint: ProductBlueprint = {
    id: `bp-${input.jobId}`,
    productName: cleanProductTitle(input.originalName, input.userPrompt),
    brandStyle: "E-Commerce Interactive Studio",
    category: "generic",
    summary:
      "Mô hình 3D tương tác được tái dựng tức thì từ hình ảnh sản phẩm tải lên, giữ nguyên nhận diện mặt trước kèm cấu trúc đa lớp hỗ trợ xoay 360°, tách lớp và tùy biến vật liệu.",
    dimensionsCm: {
      width: Number((width * 12).toFixed(1)),
      height: Number((height * 12).toFixed(1)),
      depth: Number((depth * 12).toFixed(1)),
    },
    lightingPreset: "studio-bright",
    parts: [
      {
        id: "hero-relief",
        name: "Mặt hiển thị sản phẩm chính",
        role: "Lớp bề mặt chiếu trực tiếp hình ảnh sản phẩm gốc",
        geometryType: "reliefPlane",
        position: [0, 0.06, depth * 0.5 + 0.04],
        rotation: [0, 0, 0],
        scale: [width * 0.94, height * 0.94, 0.04],
        explodeVector: [0, 0.05, 0.92],
        textureRole: "heroFront",
        material: {
          color: "#ffffff",
          finish: "satin",
          metalness: 0.05,
          roughness: 0.32,
          opacity: 1,
        },
      },
      {
        id: "product-body",
        name: "Khối thân chính sản phẩm",
        role: "Cấu trúc khung chính đồng bộ theo bảng màu chủ đạo",
        geometryType: "roundedBox",
        position: [0, 0.06, 0],
        rotation: [0, 0, 0],
        scale: [width, height, depth],
        explodeVector: [0, 0, 0],
        textureRole: "solid",
        material: {
          color: primary,
          finish: "satin",
          metalness: 0.2,
          roughness: 0.38,
          opacity: 1,
        },
      },
      {
        id: "accent-bezel",
        name: "Viền gia cố kim loại",
        role: "Đường viền bảo vệ cạnh và tạo điểm nhấn phản chiếu",
        geometryType: "roundedBox",
        position: [0, 0.06, depth * 0.45],
        rotation: [0, 0, 0],
        scale: [width * 1.04, height * 1.04, 0.08],
        explodeVector: [0, 0.1, 0.46],
        textureRole: "solid",
        material: {
          color: accent,
          finish: "metallic",
          metalness: 0.88,
          roughness: 0.24,
          opacity: 1,
        },
      },
      {
        id: "back-shell",
        name: "Ốp lưng bảo vệ mặt sau",
        role: "Lớp vỏ sau hoàn thiện chống bám vân tay",
        geometryType: "roundedBox",
        position: [0, 0.06, -depth * 0.46],
        rotation: [0, 0, 0],
        scale: [width * 0.96, height * 0.96, 0.12],
        explodeVector: [0, 0, -0.78],
        textureRole: "solid",
        material: {
          color: secondary,
          finish: "matte",
          metalness: 0.12,
          roughness: 0.62,
          opacity: 1,
        },
      },
      {
        id: "top-module",
        name: "Cụm chi tiết đỉnh trên",
        role: "Điểm hoàn thiện mặt trên hoặc nắp khóa",
        geometryType: "cylinder",
        position: [0, height * 0.5 + 0.14, 0],
        rotation: [0, 0, 0],
        scale: [width * 0.28, 0.22, depth * 0.44],
        explodeVector: [0, 0.84, 0],
        textureRole: "solid",
        material: {
          color: accent,
          finish: "metallic",
          metalness: 0.9,
          roughness: 0.2,
          opacity: 1,
        },
      },
      {
        id: "lower-base",
        name: "Đế cân bằng chống trượt",
        role: "Chân đế cố định sản phẩm khi trưng bày",
        geometryType: "cylinder",
        position: [0, -height * 0.5 - 0.06, 0],
        rotation: [0, 0, 0],
        scale: [width * 0.52, 0.14, depth * 0.68],
        explodeVector: [0, -0.72, 0],
        textureRole: "solid",
        material: {
          color: "#1c1f26",
          finish: "matte",
          metalness: 0.15,
          roughness: 0.72,
          opacity: 1,
        },
      },
    ],
    colorVariants: [
      {
        id: "original-palette",
        name: "Bảng Màu Gốc Từ Ảnh",
        swatchHex: primary,
        partColors: [
          { partId: "product-body", color: primary, finish: "satin" },
          { partId: "back-shell", color: secondary, finish: "matte" },
          { partId: "accent-bezel", color: accent, finish: "metallic" },
          { partId: "top-module", color: accent, finish: "metallic" },
        ],
      },
      {
        id: "obsidian-edition",
        name: "Đen Obsidian Studio",
        swatchHex: "#1c1f24",
        partColors: [
          { partId: "product-body", color: "#20242c", finish: "satin" },
          { partId: "back-shell", color: "#15171c", finish: "matte" },
          { partId: "accent-bezel", color: "#d4af63", finish: "metallic" },
          { partId: "top-module", color: "#d4af63", finish: "metallic" },
        ],
      },
      {
        id: "alabaster-silver",
        name: "Trắng Sứ & Bạch Kim",
        swatchHex: "#ebe8e1",
        partColors: [
          { partId: "product-body", color: "#ebe8e1", finish: "glossy" },
          { partId: "back-shell", color: "#d6d3cb", finish: "satin" },
          { partId: "accent-bezel", color: "#c4cbd4", finish: "metallic" },
          { partId: "top-module", color: "#c4cbd4", finish: "metallic" },
        ],
      },
    ],
    hotspots: [
      {
        id: "hs-front-hero",
        title: "Bề Mặt Hiển Thị Gốc",
        category: "feature",
        description:
          "Giữ nguyên họa tiết, màu sắc và tỷ lệ từ hình ảnh sản phẩm thương mại điện tử tải lên.",
        specValue: `Tỷ lệ ${clampedRatio}:1`,
        position: [width * 0.25, 0.22, depth * 0.56],
        targetPartId: "hero-relief",
      },
      {
        id: "hs-body",
        title: "Khung Thân Chính",
        category: "material",
        description:
          "Tự động trích xuất tông màu chủ đạo từ ảnh gốc và áp dụng vật liệu PBR có thể tùy biến trực tiếp.",
        specValue: `Màu chủ đạo ${primary}`,
        position: [-width * 0.45, 0.02, depth * 0.15],
        targetPartId: "product-body",
      },
      {
        id: "hs-bezel",
        title: "Viền Gia Cố Kim Loại",
        category: "craftsmanship",
        description:
          "Hoàn thiện bề mặt kim loại phản xạ theo đèn studio, có thể tách lớp riêng biệt ở chế độ Exploded View.",
        specValue: "Metallic PBR",
        position: [width * 0.52, -0.2, depth * 0.48],
        targetPartId: "accent-bezel",
      },
      {
        id: "hs-base",
        title: "Kích Thước Tổng Thể Ước Lượng",
        category: "dimension",
        description:
          "Bật khung kích thước (cm) trong tab Studio để quan sát tỷ lệ 3 chiều trực quan.",
        specValue: `${(width * 12).toFixed(1)} × ${(height * 12).toFixed(1)} × ${(depth * 12).toFixed(1)} cm`,
        position: [0, -height * 0.52, depth * 0.35],
        targetPartId: "lower-base",
      },
    ],
  };

  return ProductBlueprintSchema.parse(blueprint);
}
