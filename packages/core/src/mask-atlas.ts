// The texture of alpha masks (data-depth-shape), loaded with a page's first:
// 16 slots (5.6 MB), each a square with its own mip chain, so a wide penumbra can read
// a pre-blurred level instead of many texels.
import { MASK_COLUMNS, MASK_MIPS, MASK_ROWS, MASK_SLOT_PX, type MaskImage } from "./mask.ts";

export const createMaskAtlas = (device: GPUDevice): GPUTexture =>
  device.createTexture({
    label: "penumbra masks",
    size: [MASK_SLOT_PX * MASK_COLUMNS, MASK_SLOT_PX * MASK_ROWS],
    format: "rgba8unorm",
    mipLevelCount: MASK_MIPS,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });

/** Upload one mask, all its mip levels, into its slot. */
export function putMask(device: GPUDevice, atlas: GPUTexture, mask: MaskImage): void {
  const column = mask.slot % MASK_COLUMNS;
  const row = Math.floor(mask.slot / MASK_COLUMNS);
  mask.levels.forEach((level, mipLevel) => {
    const size = MASK_SLOT_PX >> mipLevel;
    device.queue.copyExternalImageToTexture(
      { source: level },
      { texture: atlas, mipLevel, origin: [column * size, row * size] },
      [level.width, level.height],
    );
  });
}
