import { forgetHandler } from '../../server/api';
import type { Env } from '../../server/env';

export const onRequestPost: PagesFunction<Env> = ({ request, env }) => forgetHandler(request, env);
