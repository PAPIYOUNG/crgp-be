import { SetMetadata } from '@nestjs/common';

export const DEMO_ALLOWED_KEY = 'DEMO_ALLOWED';

/*
 * Marks a non-GET handler as allowed while DEMO_MODE is enabled.
 * Use only for handlers that do not persist data (e.g. login).
 */
export function DemoAllowed() {
  return SetMetadata(DEMO_ALLOWED_KEY, true);
}
