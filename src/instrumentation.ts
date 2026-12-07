import { createOnRequestError } from '@posthog/next';
import { getPostHogServer } from './lib/posthog-server';

export function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    getPostHogServer();
  }
}

export const onRequestError = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN
  ? createOnRequestError({
      apiKey: process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    })
  : undefined;
