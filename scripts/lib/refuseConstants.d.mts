export interface ConstantResolver {
  /** The English `exprText` (`NAME` or `NAME.key`) comes to in `file` (absolute path), or null when it is not a plain constant. */
  english(file: string, exprText: string): string | null;
  describe(node: unknown): string;
}
export function makeResolver(root: string, read?: (file: string) => string): ConstantResolver;
