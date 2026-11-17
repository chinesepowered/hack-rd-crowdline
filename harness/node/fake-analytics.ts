// Stand-in for `@devvit/analytics/server/reddit`. Records every Journeys
// event so the harness and tests can check the instrumentation.

export type JourneyEvent = {
  type: 'App.Ready' | 'Journey.Start' | 'Journey.Progress' | 'Journey.Interaction' | 'Journey.End';
  journeyId: string;
  detail: Record<string, unknown>;
  at: number;
};

export const journeyEvents: JourneyEvent[] = [];

const RECEIPT = {
  status: 'JOURNEY_RECEIPT_VALID',
  message: 'Harness: recorded locally (real journeys need Reddit allowlisting).',
} as const;

let seq = 0;

const record = (type: JourneyEvent['type'], journeyId: string, detail: Record<string, unknown>) => {
  journeyEvents.push({ type, journeyId, detail, at: Date.now() });
  return { receipt: RECEIPT };
};

export const telemetry = {
  async startJourney() {
    const journeyId = `harness-journey-${++seq}`;
    record('Journey.Start', journeyId, {});
    return { journeyId, receipt: RECEIPT };
  },
  async appReady() {
    return record('App.Ready', '', {});
  },
  async journeyProgress(request: { journeyId: string; progress: number; action?: string; actionDetails?: string }) {
    return record('Journey.Progress', request.journeyId, {
      progress: request.progress,
      action: request.action,
      actionDetails: request.actionDetails,
    });
  },
  async journeyInteraction(request: { journeyId: string; action: string; actionDetails?: string }) {
    return record('Journey.Interaction', request.journeyId, {
      action: request.action,
      actionDetails: request.actionDetails,
    });
  },
  async endJourney(request: { journeyId: string; complete: boolean; game?: { win: boolean; score: number } }) {
    return record('Journey.End', request.journeyId, {
      complete: request.complete,
      game: request.game,
    });
  },
};

export const resetJourneys = (): void => {
  journeyEvents.length = 0;
};
