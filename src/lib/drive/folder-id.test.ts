import { describe, expect, it } from "vitest";
import { parseFolderId } from "@/lib/drive/folder-id";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz_-0123";

describe("parseFolderId", () => {
  it.each([
    [ID, ID],
    [`  ${ID}  `, ID],
    [`https://drive.google.com/drive/folders/${ID}`, ID],
    [`https://drive.google.com/drive/folders/${ID}?usp=sharing`, ID],
    [`https://drive.google.com/drive/u/1/folders/${ID}`, ID],
    [`https://drive.google.com/open?id=${ID}`, ID],
  ])("accepts %s", (input, expected) => {
    expect(parseFolderId(input)).toBe(expected);
  });

  it.each([
    "",
    "not a link",
    "short",
    `https://evil.example.com/drive/folders/${ID}`,
    `https://drive.google.com/drive/my-drive`,
    `${ID}' or '1'='1`,
  ])("rejects %s", (input) => {
    expect(parseFolderId(input)).toBeNull();
  });
});
