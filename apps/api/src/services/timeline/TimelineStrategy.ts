import { Publication, TimelineKind } from '@oomfy/shared';

export interface TimelineQueryContext {
  userId?: string;
  cursor?: string | null;
  olderId?: string | null;
  limit: number;
  requestId?: string;
}

export interface TimelinePageResult {
  items: Publication[];
  next_cursor: string | null;
}

export interface TimelineStrategy {
  readonly kind: TimelineKind;
  getPosts(ctx: TimelineQueryContext): Promise<TimelinePageResult>;
}

export class TimelineStrategyRegistry {
  private readonly strategies = new Map<TimelineKind, TimelineStrategy>();

  constructor(strategies: TimelineStrategy[]) {
    for (const strategy of strategies) {
      this.strategies.set(strategy.kind, strategy);
    }
  }

  public get(kind: TimelineKind): TimelineStrategy {
    const strategy = this.strategies.get(kind);
    if (!strategy) {
      throw new Error(`Timeline strategy '${kind}' not registered.`);
    }
    return strategy;
  }
}
