import type { Env } from '../../../server/env';
import { routeVariant } from '../../../server/variants';

export const onRequestPost: PagesFunction<Env> = ({ request, env, params }) => {
  const path = Array.isArray(params.path) ? params.path : [String(params.path ?? '')];
  return routeVariant(request, env, path);
};
