interface SpacingFinding {
  file: string;
  line: number;
  selector: string;
  property: string;
  pixels: string[];
  optical: boolean;
}

export function auditSpacing(root?: string): { count: number; findings: SpacingFinding[] };
