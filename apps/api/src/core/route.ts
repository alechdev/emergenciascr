import { z } from "zod";

import { type ApiContext, type HttpMethod } from "./http";

export type RouteResponseDefinition = {
  description: string;
  schema?: z.ZodType;
  contentType?: string;
};

export type RouteContext<
  TParams = Record<string, unknown>,
  TQuery = Record<string, unknown>
> = ApiContext & {
  params: TParams;
  query: TQuery;
  json: (body: unknown, init?: ResponseInit) => Response;
};

export type RouteDefinition = {
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary: string;
  description?: string;
  tags?: string[];
  hidden?: boolean;
  params?: z.ZodType;
  query?: z.ZodType;
  responses: Record<number, RouteResponseDefinition>;
  cacheControl?: string;
  headers?: Record<string, string>;
  handler: (context: RouteContext) => Response | Promise<Response>;
};

type DefineRouteOptions<TParams extends z.ZodType, TQuery extends z.ZodType> = {
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary: string;
  description?: string;
  tags?: string[];
  hidden?: boolean;
  params?: TParams;
  query?: TQuery;
  responses: Record<number, RouteResponseDefinition>;
  cacheControl?: string;
  headers?: Record<string, string>;
  handler: (
    context: RouteContext<z.output<TParams>, z.output<TQuery>>
  ) => Response | Promise<Response>;
};

export function defineRoute<
  TParams extends z.ZodType = z.ZodType,
  TQuery extends z.ZodType = z.ZodType
>(options: DefineRouteOptions<TParams, TQuery>): RouteDefinition {
  return {
    ...options,
    handler: options.handler as RouteDefinition["handler"]
  };
}
