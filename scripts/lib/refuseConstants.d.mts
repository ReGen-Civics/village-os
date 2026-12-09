export interface ConstantResolver {
  /** The English `exprText` (`NAME` or `NAME.key`) comes to in `file` (absolute path), or null when it is not a plain constant. */
  english(file: string, exprText: string): string | null;
  /** What a plain constant comes to: "string", "number", or null when it is neither (or is not a plain constant). */
  kind(file: string, exprText: string): "string" | "number" | null;
  describe(node: unknown): string;
}
export function makeResolver(root: string, read?: (file: string) => string): ConstantResolver;
