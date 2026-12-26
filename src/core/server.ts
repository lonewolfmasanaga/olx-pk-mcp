import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { OlxClient } from '../olx/client.js';
import { createTools } from '../tools/tools.js';
import { ToolRegistry } from './tool-registry.js';
import { RichContent } from './types.js';

// Some model APIs (Gemini's, for one) refuse a tool whose schema has these. Arguments are still checked by zod.
const UNPORTABLE = new Set(['$schema', 'propertyNames', 'exclusiveMinimum']);
export const portableSchema = (schema: z.ZodType) =>
  JSON.parse(
    JSON.stringify(z.toJSONSchema(schema, { io: 'input' }), (key, value) => (UNPORTABLE.has(key) ? undefined : value))
  ) as { type: 'object' };

export class OlxPkServer {
  private readonly registry = new ToolRegistry();
  private readonly server: Server;

  constructor(
    version: string,
    private readonly client = new OlxClient()
  ) {
    this.server = new Server({ name: 'olx-pk-mcp', version }, { capabilities: { tools: {} } });
    for (const tool of createTools(this.client)) this.registry.register(tool);

    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: this.registry.getAllTools().map(tool => ({
        name: tool.name,
        description: tool.description,
        inputSchema: portableSchema(tool.inputSchema),
        annotations: { readOnlyHint: true, openWorldHint: true },
      })),
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async request => {
      const tool = this.registry.get(request.params.name);
      if (!tool) throw new Error(`Tool not found: ${request.params.name}`);
      const result = await tool.execute(request.params.arguments ?? {});
      if (!result.success) {
        return { isError: true, content: [{ type: 'text' as const, text: result.error.message }] };
      }
      if (result.data instanceof RichContent) return { content: result.data.blocks };
      return { content: [{ type: 'text' as const, text: JSON.stringify(result.data, null, 1) }] };
    });
  }

  connect(transport: Transport): Promise<void> {
    return this.server.connect(transport);
  }

  close(): Promise<void> {
    return this.client.close();
  }
}
