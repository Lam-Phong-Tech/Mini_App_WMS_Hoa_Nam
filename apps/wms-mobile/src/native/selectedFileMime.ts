/** Canonicalize the image/jpg alias emitted by the pinned iOS image-picker SDK.
 * This does not infer MIME from an extension or admit an unsupported format.
 */
export function selectedFileMime(value: unknown): string {
  if (typeof value !== 'string') return '';
  const mime=value.split(';')[0].trim().toLowerCase();
  return mime==='image/jpg'?'image/jpeg':mime;
}
