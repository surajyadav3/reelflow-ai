/**
 * Accepts a Drive folder link or a bare folder ID and returns the ID.
 *   https://drive.google.com/drive/folders/<id>
 *   https://drive.google.com/drive/u/1/folders/<id>?usp=sharing
 *   https://drive.google.com/open?id=<id>
 */
const ID = /^[A-Za-z0-9_-]{10,200}$/;

export function parseFolderId(input: string): string | null {
  const value = input.trim();
  if (ID.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.hostname !== "drive.google.com") return null;

  const fromPath = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/)?.[1];
  const candidate = fromPath ?? url.searchParams.get("id");
  return candidate && ID.test(candidate) ? candidate : null;
}

export const driveFileUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;
export const driveFolderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
