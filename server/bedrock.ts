// The real Bedrock caller, built lazily. Nothing here runs unless TRIAGE_MODE=bedrock AND a report is being
// triaged: deps.ts passes `createBedrockModelCall` as a factory, and triageService only calls the factory in
// bedrock mode, so rules mode never loads the AI SDK or constructs a client.
//
// Pattern from the skill's integration-aws.md: Vercel AI SDK 7 with the Amazon Bedrock provider, the region
// from BEDROCK_REGION, and the model from BEDROCK_MODEL_ID (the inference profile pinned by `--arn`).
import type { Config } from './config';
import type { ModelCall } from './types';

export function createBedrockModelCall(config: Pick<Config, 'BEDROCK_REGION' | 'BEDROCK_MODEL_ID'>): ModelCall {
  const region = config.BEDROCK_REGION;
  const modelId = config.BEDROCK_MODEL_ID;
  if (!region || !modelId) throw new Error('Bedrock is not configured (BEDROCK_REGION and BEDROCK_MODEL_ID).');
  let model: unknown;
  return async ({ system, prompt, signal }) => {
    const [{ generateText }, { createAmazonBedrock }, { fromNodeProviderChain }] = await Promise.all([
      import('ai'),
      import('@ai-sdk/amazon-bedrock'),
      import('@aws-sdk/credential-providers'),
    ]);
    model ??= createAmazonBedrock({ region, credentialProvider: fromNodeProviderChain() })(modelId);
    const { text } = await generateText({
      model: model as Parameters<typeof generateText>[0]['model'],
      instructions: system,
      prompt,
      temperature: 0,
      maxOutputTokens: 500,
      abortSignal: signal,
    });
    return text;
  };
}
