import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { isLanguage, setLanguage } from '@shared/locales';

import { loadMeta } from './api';
import { registerCoreTools } from './core-tools';
import { registerModuleTools } from './module-tools';

const language = process.env.SENTINEL_LANGUAGE;
if (isLanguage(language)) setLanguage(language);
const meta = await loadMeta();
const server = new McpServer({ name: 'sentinel', version: '1.1.0' }); // x-release-please-version
registerCoreTools(server, meta);
registerModuleTools(server, meta.tools);
await server.connect(new StdioServerTransport());
