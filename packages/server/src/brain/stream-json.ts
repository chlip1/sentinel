import type { RateLimitInfo } from '../limits/usage-report';

/** The parts of Claude Code's stream-json output that Sentinel reads. */

export interface ContentBlock {
  type: string;
  name?: string;
  input?: Record<string, unknown>;
  text?: string;
}

export interface StreamEvent {
  type: string;
  content_block?: { type: string };
  delta?: { type: string; text?: string };
}

export type StreamMessage =
  | { type: 'system'; subtype?: string; session_id?: string; model?: string; cwd?: string }
  | { type: 'stream_event'; event: StreamEvent; parent_tool_use_id?: string | null }
  | { type: 'assistant'; message?: { content?: ContentBlock[] }; parent_tool_use_id?: string | null }
  | { type: 'result'; subtype?: string; duration_ms?: number; num_turns?: number; result?: string }
  | { type: 'rate_limit_event'; rate_limit_info?: RateLimitInfo }
  | { type: 'control_response' }
  | { type: 'user' };
