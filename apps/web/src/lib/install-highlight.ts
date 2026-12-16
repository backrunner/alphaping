// Only the syntax used by the two installer templates. Keep unmatched text verbatim.
const patterns = {
  unix: /(?<string>'[^']*'|\\')|(?<variable>\$\{[^}]+\}|\$[\w@]+|\b(?:actual|script)(?==))|(?<keyword>\b(?:if|then|else|fi|trap|set|exit)\b)|(?<command>\b(?:mktemp|curl|command|sha256sum|shasum|echo|id|sudo|sh)\b)|(?<option>--?[\w.-]+)|(?<number>\b\d+\b)/g,
  windows:
    /(?<string>'(?:''|[^'])*')|(?<variable>\$\w+)|(?<keyword>\b(?:try|throw|if|finally)\b|-bor|-cne)|(?<command>\b(?:Join-Path|Invoke-WebRequest|Get-FileHash|Remove-Item)\b|\[[\w.]+\])|(?<option>-\w+)|(?<number>\b\d+\b)/g,
};

export function highlightInstallCommand(mode: keyof typeof patterns, command: string) {
  const parts: { kind: string; text: string }[] = [];
  let offset = 0;
  for (const match of command.matchAll(patterns[mode])) {
    if (match.index > offset)
      parts.push({ kind: "plain", text: command.slice(offset, match.index) });
    const kind = Object.keys(match.groups ?? {}).find((key) => match.groups?.[key] !== undefined);
    parts.push({ kind: kind ?? "plain", text: match[0] });
    offset = match.index + match[0].length;
  }
  if (offset < command.length) parts.push({ kind: "plain", text: command.slice(offset) });
  return parts;
}
