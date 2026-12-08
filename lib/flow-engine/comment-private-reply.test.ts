import { describe, it, expect, vi, beforeEach } from "vitest";
import { createFakeSupabase } from "./fake-supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import type { FlowExecutionContext } from "./types";

const { sendMessage, sendPrivateReply } = vi.hoisted(() => ({
  sendMessage: vi.fn(async () => ({ messageId: "m1" })),
  sendPrivateReply: vi.fn(async (_args: Record<string, unknown>) => undefined),
}));

vi.mock("@/lib/messaging", () => ({
  createMessagingProvider: () => ({ sendMessage, sendPrivateReply }),
}));

const { executeFlow } = await import("./engine");

const nodes = [
  { id: "t", type: "trigger", data: {} },
  { id: "first", type: "sendMessage", data: { messages: [{ text: "Te mandei o link" }] } },
];
const edges = [{ id: "e1", source: "t", target: "first" }];

function run(lateConversationId: string | null, fromComment = true) {
  const fake = createFakeSupabase({
    rows: {
      flows: [{ id: "flow-1", nodes, edges, status: "published" }],
      channels: [{ platform: "facebook", late_account_id: "acct-1" }],
      conversations: [{ late_conversation_id: lateConversationId }],
      contacts: [{ last_interaction_at: new Date().toISOString() }],
      workspaces: [{ late_api_key_encrypted: "enc:v1:fake" }],
      flow_sessions: [{ id: "sess-1" }],
      analytics_events: [],
      messages: [],
    },
  });
  const context = {
    workspaceId: "ws-1",
    triggerId: "trig-1",
    sourceCommentLogId: fromComment ? "log-1" : null,
    flowId: "flow-1",
    channelId: "channel-1",
    contactId: "contact-1",
    conversationId: "conv-1",
    incomingMessage: { text: "#rd" },
    variables: { comment_id: "c-1", post_id: "p-1" },
  } as unknown as FlowExecutionContext;
  return executeFlow(fake.client as unknown as SupabaseClient<Database>, context);
}

beforeEach(() => vi.clearAllMocks());

describe("a flow started by a comment", () => {
  it("opens with a private reply even when an old DM conversation exists", async () => {
    // The Facebook test of 07/12/2026: the channel sync had imported an old
    // Messenger chat, the engine sent a plain DM, and Meta refused it for the
    // closed 24-hour window.
    await run("old-dm-conversation");
    expect(sendPrivateReply).toHaveBeenCalledTimes(1);
    expect(sendPrivateReply.mock.calls[0][0]).toMatchObject({ commentId: "c-1", postId: "p-1" });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("still opens with a private reply when there is no DM conversation", async () => {
    await run(null);
    expect(sendPrivateReply).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("answers a later reply as a plain DM, not a second private reply", async () => {
    // A button tap resumes the run with comment_id restored from the
    // session. Facebook allows one private reply per comment.
    await run("dm-opened-by-the-private-reply", false);
    expect(sendPrivateReply).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });
});
