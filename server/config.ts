// Server configuration, read once from the environment.
//
// Amplify injects AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY (every deployment), BUCKET_NAME and
// BUCKET_REGION (the `s3` integration, named `--name storage` with no --prefix), and BEDROCK_REGION /
// BEDROCK_MODEL_ID (the `bedrock` integration, when connected with --arn). TRIAGE_MODE, BEDROCK_DAILY_CAP and
// APP_URL are plain variables set with `aws amplifygen3 var set` (docs/backend.md).
import { z } from 'zod';

const schema = z.object({
  AMPLIFY_BACKEND_URL: z.string().url(),
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: z.string().min(1),
  BUCKET_NAME: z.string().min(3).optional(),
  BUCKET_REGION: z.string().min(1).optional(),
  TRIAGE_MODE: z.enum(['rules', 'bedrock']).default('rules'),
  BEDROCK_REGION: z.string().min(1).optional(),
  BEDROCK_MODEL_ID: z.string().min(1).optional(),
  BEDROCK_DAILY_CAP: z.coerce.number().int().min(0).max(1000).default(20),
  /** Calls per day across ALL users. The per-user cap cannot stop many accounts; this does. */
  BEDROCK_GLOBAL_DAILY_CAP: z.coerce.number().int().min(0).max(100000).default(200),
  BEDROCK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(15000),
  /** The site's own origin, used to build invite links. Falls back to AMPLIFY_APP_URL, then the request's Origin. */
  APP_URL: z.string().url().optional(),
  AMPLIFY_APP_URL: z.string().url().optional(),
});

export type Config = z.infer<typeof schema>;

/** Reads and validates the environment; throws one readable error listing every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`).join('; ');
    throw new Error(`Invalid server configuration: ${problems}`);
  }
  const cfg = parsed.data;
  if (cfg.TRIAGE_MODE === 'bedrock' && !(cfg.BEDROCK_REGION && cfg.BEDROCK_MODEL_ID)) {
    // Fail closed to the free mode rather than refusing to start: a missing integration must never take the API down.
    return { ...cfg, TRIAGE_MODE: 'rules' };
  }
  return cfg;
}
