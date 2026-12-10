// SPDX-License-Identifier: BSD-3-Clause
declare module 'brickwright:kcad-catalog' {
  /** File name in library/kcad-catalog (catalog.json.gz, kits/<kit>.json.gz, thumbs/<kit>.webp) → URL. */
  const files: Record<string, string>;
  export default files;
}
