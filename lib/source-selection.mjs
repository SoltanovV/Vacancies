const boardDomains = ["career.habr.com", "talanto.work", "trudvsem.ru", "hh.ru"];

export function isBoard(source) {
  if (source.kind === "board") return true;
  try {
    const host = new URL(source.url).hostname.toLowerCase().replace(/\.$/, "");
    return boardDomains.some(domain => host === domain || host.endsWith("." + domain));
  } catch {
    return false;
  }
}

export function selectSources(sources, scope) {
  return sources.filter(source => source.enabled !== false &&
    (scope === "all" || isBoard(source) === (scope === "boards")));
}
