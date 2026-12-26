import { z } from 'zod';

export type Result<T, E = Error> = { success: true; data: T } | { success: false; error: E };

export interface MCPTool<TArgs = any, TResult = unknown> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType<any>;
  execute(args: TArgs, signal?: AbortSignal): Promise<Result<TResult>>;
}

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string };

/** Returned by a tool that builds its own content blocks (e.g. photos) instead of plain JSON. */
export class RichContent {
  constructor(readonly blocks: ContentBlock[]) {}
}

export const createResult = <T>(data: T): Result<T> => ({ success: true, data });

export const createError = <T>(error: Error | string): Result<T> => ({
  success: false,
  error: error instanceof Error ? error : new Error(error),
});
