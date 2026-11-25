/** Formats learned personal rules for injection into the ⚡ reflex prompts (pure; testable). */
export function rulesBlock(rules: string[]): string {
  if (!rules.length) return '';
  return `Personal preferences of this user (learned from their usage; follow them when they apply):\n${rules
    .map((r) => `- ${r}`)
    .join('\n')}\n`;
}
