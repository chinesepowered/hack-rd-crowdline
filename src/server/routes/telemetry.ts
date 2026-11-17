// Devvit Journeys. The analytics package ships its route adapter as an
// Express router (createTelemetryRouter), but this server is Hono, so these
// routes mirror it on the same paths and call the public server client.

import { telemetry } from '@devvit/analytics/server/reddit';
import { type Context, Hono } from 'hono';
import { isRecord } from '../../shared/schema';

export const telemetryRoutes = new Hono();

const UNSPECIFIED = {
  status: 'JOURNEY_RECEIPT_UNSPECIFIED',
  message: 'Unknown: Telemetry recording status could not be confirmed.',
} as const;

const INVALID = {
  status: 'JOURNEY_RECEIPT_INVALID',
  message: 'Invalid: Event payload was not recorded.',
} as const;

const body = async (c: Context): Promise<Record<string, unknown> | null> => {
  try {
    const value: unknown = await c.req.json();
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value : null;

const safely = async (c: Context, run: () => Promise<unknown>) => {
  try {
    return c.json(await run());
  } catch (error) {
    console.error('Telemetry error', error);
    return c.json({ error: 'Internal server error', receipt: UNSPECIFIED }, 500);
  }
};

const invalid = (c: Context, error: string) => c.json({ error, receipt: INVALID }, 400);

telemetryRoutes.post('/journey/start', (c) => safely(c, () => telemetry.startJourney()));

telemetryRoutes.post('/journey/app-ready', (c) => safely(c, () => telemetry.appReady()));

telemetryRoutes.post('/journey/progress', async (c) => {
  const b = await body(c);
  const journeyId = text(b?.journeyId);
  const progress = b?.progress;
  if (!journeyId || typeof progress !== 'number' || progress < 0 || progress > 1) {
    return invalid(c, 'journeyId and a progress between 0 and 1 are required.');
  }
  return safely(c, () =>
    telemetry.journeyProgress({
      journeyId,
      progress,
      action: text(b?.action) ?? '',
      actionDetails: text(b?.actionDetails) ?? '',
    })
  );
});

telemetryRoutes.post('/journey/interaction', async (c) => {
  const b = await body(c);
  const action = text(b?.action);
  if (!action) return invalid(c, 'action is required.');
  return safely(c, () =>
    telemetry.journeyInteraction({
      journeyId: text(b?.journeyId) ?? '',
      action,
      actionDetails: text(b?.actionDetails) ?? '',
    })
  );
});

telemetryRoutes.post('/journey/end', async (c) => {
  const b = await body(c);
  const journeyId = text(b?.journeyId);
  if (!journeyId) return invalid(c, 'journeyId is required.');
  const game = isRecord(b?.game) ? b.game : null;
  return safely(c, () =>
    telemetry.endJourney({
      journeyId,
      complete: b?.complete === true,
      ...(game
        ? {
            game: {
              win: game.win === true,
              score: typeof game.score === 'number' ? game.score : 0,
            },
          }
        : {}),
    })
  );
});
