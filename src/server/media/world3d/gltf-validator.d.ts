declare module "gltf-validator" {
  export type ValidationMessage = { code: string; message: string; severity: 0 | 1 | 2 | 3; pointer?: string };
  export type ValidationReport = { issues: { numErrors: number; numWarnings: number; messages: ValidationMessage[]; truncated: boolean } };
  export function validateBytes(data: Uint8Array, options?: { format?: "glb" | "gltf"; maxIssues?: number; writeTimestamp?: boolean; ignoredIssues?: string[]; severityOverrides?: Record<string, number> }): Promise<ValidationReport>;
}
