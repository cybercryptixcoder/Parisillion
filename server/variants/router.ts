// Routes POST /api/v/<variant>/<action> to the variant's handler.
// Each variant registers a map of actions; every handler gets the parsed body.

import { json, readJson, type Env } from '../env';
import { Fail, failResponse } from './kit';

export type Action = (request: Request, env: Env, body: any) => Promise<Response>;

const VARIANT_ACTIONS: Record<string, Record<string, Action>> = {};

export function register(variant: string, actions: Record<string, Action>) {
  VARIANT_ACTIONS[variant] = actions;
}

export async function routeVariant(request: Request, env: Env, path: string[]): Promise<Response> {
  try {
    const [variant, action] = path;
    const fn = variant && action ? VARIANT_ACTIONS[variant]?.[action] : undefined;
    if (!fn || path.length !== 2) throw new Fail(404, 'Unknown request.');
    const body = await readJson(request, 16_000);
    if (body === null) throw new Fail(400, 'That request didn’t make sense.');
    return await fn(request, env, body);
  } catch (e) {
    return failResponse(e);
  }
}

export { json };
