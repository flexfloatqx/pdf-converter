const imageTypes = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

export function fileExtension(name) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}
export const fileMime = name => imageTypes[fileExtension(name)] ?? 'application/pdf';
export const maxFiles = 20;
export const maxInputBytes = 100 * 1024 * 1024;

export function supportsFile(tool, file) {
  const ext = fileExtension(file.name);
  return tool === 'cimg' ? Object.hasOwn(imageTypes, ext) : ext === 'pdf';
}

export async function validateFile(tool, file) {
  if (!supportsFile(tool, file)) throw new Error('Select a supported file type.');
  const header = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const text = new TextDecoder('latin1').decode(header);
  const ext = fileExtension(file.name);
  const startsWith = signature => signature.every((byte, offset) => header[offset] === byte);

  let matches;
  switch (ext) {
    case 'pdf': matches = text.includes('%PDF-'); break;
    case 'jpg':
    case 'jpeg': matches = startsWith([0xff, 0xd8, 0xff]); break;
    case 'png': matches = startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
    case 'webp': matches = text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP'; break;
    case 'gif': matches = text.startsWith('GIF87a') || text.startsWith('GIF89a'); break;
  }

  if (!matches) throw new Error('The selected file does not match its extension.');
}

export async function isAnimatedImage(file) {
  const ext = fileExtension(file.name);
  if (ext === 'gif') return true;
  if (ext === 'webp') {
    const header = new Uint8Array(await file.slice(12, 21).arrayBuffer());
    return new TextDecoder().decode(header.subarray(0, 4)) === 'VP8X' && Boolean(header[8] & 2);
  }
  if (ext !== 'png') return false;

  // APNG declares animation before the first IDAT chunk.
  const view = new DataView(await file.arrayBuffer());
  for (let offset = 8; offset + 12 <= view.byteLength;) {
    const size = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    if (type === 0x6163544c) return true; // acTL
    if (type === 0x49444154 || type === 0x49454e44) return false; // IDAT or IEND
    if (size > view.byteLength - offset - 12) break;
    offset += size + 12;
  }
  return false;
}
