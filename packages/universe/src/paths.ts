/**
 * Pure path helpers over POSIX-style absolute paths. They use no Node module, so the model can load in a browser.
 * Windows paths are not supported (the module refuses to run there).
 */

/** Unicode form and case that make two spellings of one path compare equal. */
export function fold(path: string, caseSensitive: boolean): string {
  const normal = path.normalize("NFC");
  return caseSensitive ? normal : normal.toLowerCase();
}

/** Collapses `.`, `..` and repeated slashes of an absolute path. `..` at the top stays at the top. */
export function normalizeAbsolute(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

/** Makes `input` absolute: `~` is `home`, a relative path is relative to `base`. */
export function resolvePath(base: string, input: string, home: string): string {
  if (input === "~") return normalizeAbsolute(home);
  if (input.startsWith("~/")) return normalizeAbsolute(`${home}/${input.slice(2)}`);
  if (input.startsWith("/")) return normalizeAbsolute(input);
  return normalizeAbsolute(`${base}/${input}`);
}

/** True when `child` is `parent` or lies inside it. Both must be absolute and normalized. */
export function isWithin(child: string, parent: string, caseSensitive: boolean): boolean {
  const c = fold(child, caseSensitive);
  const p = fold(parent, caseSensitive);
  if (p === "/") return true;
  return c === p || c.startsWith(`${p}/`);
}

/** Number of folders in an absolute path: a longer path is a more specific one. */
export function depth(path: string): number {
  return path === "/" ? 0 : path.split("/").length - 1;
}
