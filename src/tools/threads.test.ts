import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { ThreadStatus } from "@team-plain/typescript-sdk";
import { listThreads, getThread, getThreadByRef, getThreadFields, replyToThread, markThreadAsDone, createThread, upsertThreadField, updateThreadFields, updateThreadPriority, updateThreadLabels, linkThreads, getThreadLinks, unlinkThread, deleteThreadField, changeThreadCustomer } from "./threads.js";
import { getPlainClient } from "../client.js";

// Mock the client module
vi.mock("../client.js", () => ({
  getPlainClient: vi.fn(),
  resetPlainClient: vi.fn(),
}));

// Helper to create mock thread data
const createMockThread = (overrides: Record<string, unknown> = {}) => ({
  id: "thread_123",
  title: "Test Thread",
  status: "TODO",
  priority: 1,
  customer: {
    id: "cust_123",
    email: { email: "test@example.com" },
    fullName: "Test User",
    externalId: "ext_123",
  },
  labels: [{ labelType: { id: "label_1", name: "Bug" } }],
  createdAt: { iso8601: "2024-01-01T00:00:00Z" },
  updatedAt: { iso8601: "2024-01-02T00:00:00Z" },
  threadFields: [],
  previewText: "Thread description",
  externalId: null,
  ...overrides,
});

// Helper to create mock timeline entries
const createMockNoteEntry = () => ({
  node: {
    id: "entry_1",
    timestamp: { iso8601: "2024-01-01T10:00:00Z" },
    actor: {
      __typename: "UserActor",
      user: { fullName: "Support Agent" },
    },
    entry: {
      __typename: "NoteEntry",
      text: "This is a note",
      markdown: "**This is a note**",
    },
  },
});

const createMockEmailEntry = () => ({
  node: {
    id: "entry_2",
    timestamp: { iso8601: "2024-01-01T11:00:00Z" },
    actor: {
      __typename: "CustomerActor",
      customer: { fullName: "Test Customer" },
    },
    entry: {
      __typename: "EmailEntry",
      subject: "Re: Support Request",
      markdownContent: "Thank you for your help",
      from: { email: "customer@example.com", name: "Test Customer" },
    },
  },
});

const createMockChatEntry = () => ({
  node: {
    id: "entry_3",
    timestamp: { iso8601: "2024-01-01T12:00:00Z" },
    actor: {
      __typename: "CustomerActor",
      customer: { fullName: "Test Customer" },
    },
    entry: {
      __typename: "ChatEntry",
      // ChatEntry.text is aliased to chatText in the GraphQL query (its nullable
      // String can't merge with the non-null Slack/Teams text fields), so the
      // raw response surfaces it under chatText.
      chatText: "Hello, I need help",
    },
  },
});

const createMockDiscussionEntry = () => ({
  node: {
    id: "entry_disc_1",
    timestamp: { iso8601: "2024-01-01T13:00:00Z" },
    actor: {
      __typename: "UserActor",
      user: { fullName: "Tobias Feltes" },
    },
    entry: {
      __typename: "ThreadDiscussionEntry",
      threadDiscussionId: "disc_123",
      discussionType: "SLACK",
      slackChannelName: "#issues-non-critical",
      slackMessageLink: "https://slack.com/archives/C123/p456",
      emailRecipients: null,
    },
  },
});

const createMockDiscussionMessageEntry = (overrides: Record<string, unknown> = {}) => ({
  node: {
    id: "entry_disc_msg_1",
    timestamp: { iso8601: "2024-01-01T13:05:00Z" },
    actor: {
      __typename: "MachineUserActor",
      machineUser: { fullName: "OrBot" },
    },
    entry: {
      __typename: "ThreadDiscussionMessageEntry",
      threadDiscussionId: "disc_123",
      threadDiscussionMessageId: "disc_msg_456",
      discussionType: "SLACK",
      text: "Raw text with <@U123>",
      resolvedText: "Raw text with @Tobias Feltes",
      slackMessageLink: "https://slack.com/archives/C123/p789",
      attachments: null,
      ...overrides,
    },
  },
});

const createMockDiscussionResolvedEntry = () => ({
  node: {
    id: "entry_disc_resolved_1",
    timestamp: { iso8601: "2024-01-01T14:00:00Z" },
    actor: {
      __typename: "UserActor",
      user: { fullName: "Jan Czekala" },
    },
    entry: {
      __typename: "ThreadDiscussionResolvedEntry",
      threadDiscussionId: "disc_123",
      discussionType: "SLACK",
      resolvedAt: { iso8601: "2024-01-01T14:00:00Z" },
      slackChannelName: "#issues-non-critical",
      slackMessageLink: "https://slack.com/archives/C123/p999",
    },
  },
});

describe("listThreads", () => {
  let mockClient: { getThreads: Mock; getThread: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = {
      getThreads: vi.fn(),
      getThread: vi.fn(),
    };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should return threads with pagination info", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [createMockThread()],
        pageInfo: {
          hasNextPage: true,
          hasPreviousPage: false,
          startCursor: "start",
          endCursor: "end",
        },
      },
      error: null,
    });

    const result = await listThreads({});

    expect(result.threads).toHaveLength(1);
    expect(result.threads[0]!.id).toBe("thread_123");
    expect(result.pageInfo.hasNextPage).toBe(true);
  });

  it("should map TODO status to ThreadStatus.Todo", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    await listThreads({ statuses: ["TODO"] });

    expect(mockClient.getThreads).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { statuses: [ThreadStatus.Todo] },
      })
    );
  });

  it("should map DONE status to ThreadStatus.Done", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    await listThreads({ statuses: ["DONE"] });

    expect(mockClient.getThreads).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { statuses: [ThreadStatus.Done] },
      })
    );
  });

  it("should map SNOOZED status to ThreadStatus.Snoozed", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    await listThreads({ statuses: ["SNOOZED"] });

    expect(mockClient.getThreads).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { statuses: [ThreadStatus.Snoozed] },
      })
    );
  });

  it("should ignore invalid status strings", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    await listThreads({ statuses: ["INVALID", "TODO"] });

    expect(mockClient.getThreads).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { statuses: [ThreadStatus.Todo] },
      })
    );
  });

  it("should filter threads by priority client-side", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [
          createMockThread({ id: "t1", priority: 0 }),
          createMockThread({ id: "t2", priority: 1 }),
          createMockThread({ id: "t3", priority: 2 }),
        ],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    const result = await listThreads({ priority: 1 });

    expect(result.threads).toHaveLength(1);
    expect(result.threads[0]!.id).toBe("t2");
  });

  it("should use default pagination (first: 50) when not specified", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    await listThreads({});

    expect(mockClient.getThreads).toHaveBeenCalledWith(
      expect.objectContaining({
        first: 50,
      })
    );
  });

  it("should throw error when API returns error", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: null,
      error: { message: "API Error" },
    });

    await expect(listThreads({})).rejects.toThrow(
      "Failed to list threads: API Error"
    );
  });

  it("should extract customer info correctly", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [createMockThread()],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    const result = await listThreads({});

    expect(result.threads[0]!.customer).toEqual({
      id: "cust_123",
      email: "test@example.com",
      fullName: "Test User",
      externalId: "ext_123",
    });
  });

  it("should extract labels correctly", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [createMockThread()],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    const result = await listThreads({});

    expect(result.threads[0]!.labels).toEqual([{ id: "label_1", name: "Bug" }]);
  });

  it("should handle missing optional fields", async () => {
    mockClient.getThreads.mockResolvedValue({
      data: {
        threads: [
          createMockThread({
            title: null,
            customer: null,
          }),
        ],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
      error: null,
    });

    const result = await listThreads({});

    expect(result.threads[0]!.title).toBeUndefined();
    expect(result.threads[0]!.customer).toBeUndefined();
  });
});

describe("getThread", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should return full thread details", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.id).toBe("thread_123");
    expect(result.title).toBe("Test Thread");
    expect(result.customer?.email).toBe("test@example.com");
  });

  it("should parse custom fields from threadFields", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          threadFields: [
            { key: "impact_level", stringValue: "P1" },
            { key: "tenant_id", stringValue: "tenant_abc" },
            { key: "request_feature", booleanValue: true },
          ],
          timelineEntries: { edges: [] },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.customFields.impactLevel).toBe("P1");
    expect(result.customFields.tenant).toBe("tenant_abc");
    expect(result.customFields.requestFeature).toBe(true);
  });

  it("should parse timeline entries from thread response", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: {
            edges: [createMockNoteEntry(), createMockEmailEntry(), createMockChatEntry()],
          },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toHaveLength(3);

    // Check note entry
    expect(result.timeline[0]!.entryType).toBe("NOTE");
    if (result.timeline[0]!.entryType === "NOTE") {
      expect(result.timeline[0]!.text).toBe("This is a note");
      expect(result.timeline[0]!.markdown).toBe("**This is a note**");
      expect(result.timeline[0]!.createdBy?.name).toBe("Support Agent");
      expect(result.timeline[0]!.timestamp).toBe("2024-01-01T10:00:00Z");
    }

    // Check email entry
    expect(result.timeline[1]!.entryType).toBe("EMAIL");
    if (result.timeline[1]!.entryType === "EMAIL") {
      expect(result.timeline[1]!.subject).toBe("Re: Support Request");
      expect(result.timeline[1]!.textContent).toBe("Thank you for your help");
      expect(result.timeline[1]!.from?.email).toBe("customer@example.com");
      expect(result.timeline[1]!.from?.name).toBe("Test Customer");
    }

    // Check chat entry
    expect(result.timeline[2]!.entryType).toBe("CHAT");
    if (result.timeline[2]!.entryType === "CHAT") {
      expect(result.timeline[2]!.text).toBe("Hello, I need help");
      expect(result.timeline[2]!.createdBy?.type).toBe("customer");
      expect(result.timeline[2]!.createdBy?.name).toBe("Test Customer");
    }
  });

  it("should return empty timeline when no entries", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toEqual([]);
  });

  it("should throw error when API returns error", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: null,
      error: { message: "API Error" },
    });

    await expect(getThread({ threadId: "thread_123" })).rejects.toThrow(
      "Failed to get thread: API Error"
    );
  });

  it("should throw error when thread not found", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: null },
      error: null,
    });

    await expect(getThread({ threadId: "unknown" })).rejects.toThrow(
      "Thread not found: unknown"
    );
  });

  it("should handle missing timelineEntries field", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread() },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toEqual([]);
  });
});

describe("getThreadByRef", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should return thread details when found", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { threadByRef: createMockThread({ timelineEntries: { edges: [] } }) },
      error: null,
    });

    const result = await getThreadByRef({ ref: "T-510" });

    expect(result.id).toBe("thread_123");
    expect(result.title).toBe("Test Thread");
    expect(result.customer?.email).toBe("test@example.com");
  });

  it("should parse custom fields from threadFields", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        threadByRef: createMockThread({
          threadFields: [
            { key: "impact_level", stringValue: "P1" },
            { key: "tenant_id", stringValue: "tenant_abc" },
          ],
          timelineEntries: { edges: [] },
        }),
      },
      error: null,
    });

    const result = await getThreadByRef({ ref: "T-510" });

    expect(result.customFields.impactLevel).toBe("P1");
    expect(result.customFields.tenant).toBe("tenant_abc");
  });

  it("should parse timeline entries from thread response", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        threadByRef: createMockThread({
          timelineEntries: {
            edges: [createMockChatEntry()],
          },
        }),
      },
      error: null,
    });

    const result = await getThreadByRef({ ref: "T-510" });

    expect(result.timeline).toHaveLength(1);
    expect(result.timeline[0]!.entryType).toBe("CHAT");
  });

  it("should throw error when thread not found", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { threadByRef: null },
      error: null,
    });

    await expect(getThreadByRef({ ref: "T-999" })).rejects.toThrow(
      "Thread not found: T-999"
    );
  });

  it("should throw error when API returns error", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: null,
      error: { message: "API Error" },
    });

    await expect(getThreadByRef({ ref: "T-510" })).rejects.toThrow(
      "Failed to get thread: API Error"
    );
  });
});

describe("discussion timeline entries", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should parse ThreadDiscussionEntry correctly", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: { edges: [createMockDiscussionEntry()] },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toHaveLength(1);
    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("DISCUSSION");
    if (entry.entryType === "DISCUSSION") {
      expect(entry.threadDiscussionId).toBe("disc_123");
      expect(entry.discussionType).toBe("SLACK");
      expect(entry.slackChannelName).toBe("#issues-non-critical");
      expect(entry.slackMessageLink).toBe("https://slack.com/archives/C123/p456");
    }
  });

  it("should parse ThreadDiscussionMessageEntry correctly", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: { edges: [createMockDiscussionMessageEntry()] },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toHaveLength(1);
    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("DISCUSSION_MESSAGE");
    if (entry.entryType === "DISCUSSION_MESSAGE") {
      expect(entry.threadDiscussionId).toBe("disc_123");
      expect(entry.threadDiscussionMessageId).toBe("disc_msg_456");
      expect(entry.discussionType).toBe("SLACK");
      expect(entry.text).toBe("Raw text with @Tobias Feltes");
      expect(entry.slackMessageLink).toBe("https://slack.com/archives/C123/p789");
      expect(entry.createdBy?.name).toBe("OrBot");
    }
  });

  it("should prefer resolvedText over raw text for discussion messages", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: {
            edges: [createMockDiscussionMessageEntry({
              text: "Raw text with <@U123>",
              resolvedText: "Resolved text with @Tobias Feltes",
            })],
          },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });
    const entry = result.timeline[0]!;

    if (entry.entryType === "DISCUSSION_MESSAGE") {
      expect(entry.text).toBe("Resolved text with @Tobias Feltes");
    }
  });

  it("should fall back to raw text when resolvedText is null", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: {
            edges: [createMockDiscussionMessageEntry({
              text: "Raw text with <@U123>",
              resolvedText: null,
            })],
          },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });
    const entry = result.timeline[0]!;

    if (entry.entryType === "DISCUSSION_MESSAGE") {
      expect(entry.text).toBe("Raw text with <@U123>");
    }
  });

  it("should parse ThreadDiscussionResolvedEntry correctly", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: { edges: [createMockDiscussionResolvedEntry()] },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toHaveLength(1);
    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("DISCUSSION_RESOLVED");
    if (entry.entryType === "DISCUSSION_RESOLVED") {
      expect(entry.threadDiscussionId).toBe("disc_123");
      expect(entry.discussionType).toBe("SLACK");
      expect(entry.resolvedAt).toBe("2024-01-01T14:00:00Z");
      expect(entry.slackChannelName).toBe("#issues-non-critical");
    }
  });

  it("should show discussion entries chronologically alongside other types", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: {
            edges: [
              createMockNoteEntry(),
              createMockDiscussionEntry(),
              createMockDiscussionMessageEntry(),
              createMockDiscussionResolvedEntry(),
              createMockChatEntry(),
            ],
          },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.timeline).toHaveLength(5);
    expect(result.timeline[0]!.entryType).toBe("NOTE");
    expect(result.timeline[1]!.entryType).toBe("DISCUSSION");
    expect(result.timeline[2]!.entryType).toBe("DISCUSSION_MESSAGE");
    expect(result.timeline[3]!.entryType).toBe("DISCUSSION_RESOLVED");
    expect(result.timeline[4]!.entryType).toBe("CHAT");
  });
});

describe("timeline attachments", () => {
  let mockClient: { rawRequest: Mock };

  const mockAttachment = {
    id: "att_01KWCCQ9CE16FC67RZ8P51DR96",
    fileName: "image_(2).png",
    fileSize: { kiloBytes: 370.46 },
    fileMimeType: "image/png",
  };

  const noteWithAttachment = () => ({
    node: {
      id: "entry_note_att",
      timestamp: { iso8601: "2024-01-01T10:00:00Z" },
      actor: { __typename: "UserActor", user: { fullName: "Kevin" } },
      entry: {
        __typename: "NoteEntry",
        markdown: "screenshot from kevin",
        attachments: [mockAttachment],
      },
    },
  });

  const chatWithAttachment = () => ({
    node: {
      id: "entry_chat_att",
      timestamp: { iso8601: "2024-01-01T12:00:00Z" },
      actor: { __typename: "CustomerActor", customer: { fullName: "Test Customer" } },
      entry: {
        __typename: "ChatEntry",
        chatText: "here is a screenshot",
        attachments: [mockAttachment],
      },
    },
  });

  const msTeamsEntry = () => ({
    node: {
      id: "entry_teams",
      timestamp: { iso8601: "2024-01-01T13:00:00Z" },
      actor: { __typename: "CustomerActor", customer: { fullName: "Teams User" } },
      entry: {
        __typename: "MSTeamsMessageEntry",
        text: "plain text",
        markdownContent: "**rich** message",
        msTeamsMessageLink: "https://teams.microsoft.com/l/message/123",
        attachments: [mockAttachment],
      },
    },
  });

  const discordEntry = () => ({
    node: {
      id: "entry_discord",
      timestamp: { iso8601: "2024-01-01T14:00:00Z" },
      actor: { __typename: "CustomerActor", customer: { fullName: "Discord User" } },
      entry: {
        __typename: "DiscordMessageEntry",
        markdownContent: "hello from discord",
        discordMessageLink: "https://discord.com/channels/1/2/3",
        attachments: [mockAttachment],
      },
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("exposes attachment ids on note entries so they can feed get_attachment_content", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [noteWithAttachment()] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("NOTE");
    if (entry.entryType === "NOTE") {
      expect(entry.text).toBe("screenshot from kevin");
      expect(entry.attachments).toHaveLength(1);
      expect(entry.attachments![0]).toEqual({
        id: "att_01KWCCQ9CE16FC67RZ8P51DR96",
        fileName: "image_(2).png",
        fileSizeKb: 370.46,
        mimeType: "image/png",
      });
    }
  });

  it("leaves attachments undefined on notes without files", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [createMockNoteEntry()] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("NOTE");
    if (entry.entryType === "NOTE") {
      expect(entry.attachments).toBeUndefined();
    }
  });

  it("reads chat text from the chatText alias and exposes chat attachments", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [chatWithAttachment()] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("CHAT");
    if (entry.entryType === "CHAT") {
      expect(entry.text).toBe("here is a screenshot");
      expect(entry.attachments?.[0]?.id).toBe("att_01KWCCQ9CE16FC67RZ8P51DR96");
    }
  });

  it("parses MS Teams messages instead of falling through to UNKNOWN", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [msTeamsEntry()] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("MS_TEAMS");
    if (entry.entryType === "MS_TEAMS") {
      expect(entry.text).toBe("**rich** message");
      expect(entry.messageLink).toBe("https://teams.microsoft.com/l/message/123");
      expect(entry.attachments?.[0]?.id).toBe("att_01KWCCQ9CE16FC67RZ8P51DR96");
    }
  });

  it("parses Discord messages instead of falling through to UNKNOWN", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [discordEntry()] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    const entry = result.timeline[0]!;
    expect(entry.entryType).toBe("DISCORD");
    if (entry.entryType === "DISCORD") {
      expect(entry.text).toBe("hello from discord");
      expect(entry.messageLink).toBe("https://discord.com/channels/1/2/3");
      expect(entry.attachments?.[0]?.id).toBe("att_01KWCCQ9CE16FC67RZ8P51DR96");
    }
  });
});

describe("getThreadFields", () => {
  let mockClient: { getThread: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { getThread: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should return only custom fields", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({
        threadFields: [
          { key: "posthog_session", stringValue: "session_123" },
          { key: "sentry_session", stringValue: "sentry_456" },
        ],
      }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect(result.posthogSession).toBe("session_123");
    expect(result.sentrySession).toBe("sentry_456");
    // Should not have other thread properties
    expect((result as Record<string, unknown>).id).toBeUndefined();
  });

  it("should map snake_case keys to camelCase", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({
        threadFields: [
          { key: "impact_level", stringValue: "P0" },
          { key: "notion_ticket", stringValue: "notion_123" },
          { key: "github_pr", stringValue: "https://github.com/pr/123" },
          { key: "tenant_id", stringValue: "tenant_abc" },
          { key: "app", stringValue: "web" },
          { key: "reported_from", stringValue: "https://example.com" },
          { key: "stage", stringValue: "production" },
        ],
      }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect(result.impactLevel).toBe("P0");
    expect(result.notionTicket).toBe("notion_123");
    expect(result.githubPr).toBe("https://github.com/pr/123");
    expect(result.tenant).toBe("tenant_abc");
    expect(result.affectedApp).toBe("web");
    expect(result.reportedFromUrl).toBe("https://example.com");
    expect(result.affectedStage).toBe("production");
  });

  it("should handle boolean values for requestFeature", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({
        threadFields: [{ key: "request_feature", booleanValue: true }],
      }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect(result.requestFeature).toBe(true);
  });

  it("should validate impactLevel against allowed values", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({
        threadFields: [{ key: "impact_level", stringValue: "INVALID" }],
      }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect(result.impactLevel).toBeUndefined();
  });

  it("should accept valid impactLevel values", async () => {
    const validLevels = ["P0", "P1", "P2", "RBS", "RBP", "not-a-bug"];

    for (const level of validLevels) {
      mockClient.getThread.mockResolvedValue({
        data: createMockThread({
          threadFields: [{ key: "impact_level", stringValue: level }],
        }),
        error: null,
      });

      const result = await getThreadFields({ threadId: "thread_123" });

      expect(result.impactLevel).toBe(level);
    }
  });

  it("should handle empty threadFields array", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({ threadFields: [] }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect(result).toEqual({});
  });

  it("should ignore unknown field keys", async () => {
    mockClient.getThread.mockResolvedValue({
      data: createMockThread({
        threadFields: [{ key: "unknown_field", stringValue: "value" }],
      }),
      error: null,
    });

    const result = await getThreadFields({ threadId: "thread_123" });

    expect((result as Record<string, unknown>).unknown_field).toBeUndefined();
    expect((result as Record<string, unknown>).unknownField).toBeUndefined();
  });

  it("should throw error when API returns error", async () => {
    mockClient.getThread.mockResolvedValue({
      data: null,
      error: { message: "API Error" },
    });

    await expect(getThreadFields({ threadId: "thread_123" })).rejects.toThrow(
      "Failed to get thread fields: API Error"
    );
  });

  it("should throw error when thread not found", async () => {
    mockClient.getThread.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(getThreadFields({ threadId: "unknown" })).rejects.toThrow(
      "Thread not found: unknown"
    );
  });
});

describe("replyToThread", () => {
  let mockClient: { replyToThread: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { replyToThread: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should send a reply with text content", async () => {
    mockClient.replyToThread.mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await replyToThread({
      threadId: "thread_123",
      textContent: "Thanks for reaching out!",
    });

    expect(result).toEqual({ success: true });
    expect(mockClient.replyToThread).toHaveBeenCalledWith({
      threadId: "thread_123",
      textContent: "Thanks for reaching out!",
    });
  });

  it("should send a reply with markdown content", async () => {
    mockClient.replyToThread.mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await replyToThread({
      threadId: "thread_123",
      textContent: "Thanks for reaching out!",
      markdownContent: "**Thanks** for reaching out!",
    });

    expect(result).toEqual({ success: true });
    expect(mockClient.replyToThread).toHaveBeenCalledWith({
      threadId: "thread_123",
      textContent: "Thanks for reaching out!",
      markdownContent: "**Thanks** for reaching out!",
    });
  });

  it("should throw error when API returns error", async () => {
    mockClient.replyToThread.mockResolvedValue({
      data: null,
      error: { message: "Thread not found" },
    });

    await expect(
      replyToThread({ threadId: "unknown", textContent: "Hello" })
    ).rejects.toThrow("Failed to reply to thread: Thread not found");
  });
});

describe("markThreadAsDone", () => {
  let mockClient: { markThreadAsDone: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { markThreadAsDone: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("should mark a thread as done", async () => {
    mockClient.markThreadAsDone.mockResolvedValue({
      data: { id: "thread_123", status: "DONE" },
      error: null,
    });

    const result = await markThreadAsDone({ threadId: "thread_123" });

    expect(result).toEqual({ threadId: "thread_123", status: "DONE" });
    expect(mockClient.markThreadAsDone).toHaveBeenCalledWith({
      threadId: "thread_123",
    });
  });

  it("should throw error when API returns error", async () => {
    mockClient.markThreadAsDone.mockResolvedValue({
      data: null,
      error: { message: "Thread not found" },
    });

    await expect(
      markThreadAsDone({ threadId: "unknown" })
    ).rejects.toThrow("Failed to mark thread as done: Thread not found");
  });
});

describe("createThread", () => {
  let mockClient: { createThread: Mock; upsertCustomer: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = {
      createThread: vi.fn(),
      upsertCustomer: vi.fn(),
    };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  const mockUpsertSuccess = (customerId = "cust_upserted") => {
    mockClient.upsertCustomer.mockResolvedValue({
      data: { customer: { id: customerId }, result: "CREATED" },
      error: null,
    });
  };

  const mockCreateSuccess = (overrides: Record<string, unknown> = {}) => {
    mockClient.createThread.mockResolvedValue({
      data: { id: "thread_new", title: null, status: "TODO", priority: 2, ...overrides },
      error: null,
    });
  };

  it("should upsert customer by email then create thread with returned ID", async () => {
    mockUpsertSuccess("cust_resolved");
    mockCreateSuccess({ title: "Bug report" });

    const result = await createThread({
      customerEmail: "user@example.com",
      title: "Bug report",
      markdown: "Something is broken",
    });

    expect(result).toEqual({
      threadId: "thread_new",
      title: "Bug report",
      status: "TODO",
      priority: 2,
    });
    expect(mockClient.upsertCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: { emailAddress: "user@example.com" },
      })
    );
    expect(mockClient.createThread).toHaveBeenCalledWith(
      expect.objectContaining({
        customerIdentifier: { customerId: "cust_resolved" },
        title: "Bug report",
      })
    );
  });

  it("should pass fullName to upsert when provided", async () => {
    mockUpsertSuccess();
    mockCreateSuccess();

    await createThread({
      customerEmail: "user@example.com",
      customerFullName: "Jane Doe",
      markdown: "Something is broken",
    });

    const upsertCall = mockClient.upsertCustomer.mock.calls[0]![0];
    expect(upsertCall.onCreate.fullName).toBe("Jane Doe");
    expect(upsertCall.onUpdate.fullName).toEqual({ value: "Jane Doe" });
  });

  it("should skip upsert when customerId is provided directly", async () => {
    mockCreateSuccess();

    await createThread({
      customerId: "cust_123",
      markdown: "Something is broken",
    });

    expect(mockClient.upsertCustomer).not.toHaveBeenCalled();
    expect(mockClient.createThread).toHaveBeenCalledWith(
      expect.objectContaining({
        customerIdentifier: { customerId: "cust_123" },
      })
    );
  });

  it("should create a thread with external ID", async () => {
    mockCreateSuccess();

    await createThread({
      customerExternalId: "ext_456",
      markdown: "Something is broken",
    });

    expect(mockClient.upsertCustomer).not.toHaveBeenCalled();
    expect(mockClient.createThread).toHaveBeenCalledWith(
      expect.objectContaining({
        customerIdentifier: { externalId: "ext_456" },
      })
    );
  });

  it("should throw when no customer identifier is provided", async () => {
    await expect(
      createThread({ markdown: "Something is broken" })
    ).rejects.toThrow("Provide at least one of customerEmail, customerId, or customerExternalId");
  });

  it("should throw when multiple customer identifiers are provided", async () => {
    await expect(
      createThread({
        customerEmail: "user@example.com",
        customerId: "cust_123",
        markdown: "Something is broken",
      })
    ).rejects.toThrow("Provide only one of customerEmail, customerId, or customerExternalId");
  });

  it("should pass optional fields when provided", async () => {
    mockUpsertSuccess();
    mockCreateSuccess({ title: "Bug", priority: 0 });

    await createThread({
      customerEmail: "user@example.com",
      title: "Bug",
      description: "A serious bug",
      markdown: "Details here",
      priority: 0,
      labelTypeIds: ["label_1", "label_2"],
      externalId: "my-ext-id",
    });

    expect(mockClient.createThread).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Bug",
        description: "A serious bug",
        priority: 0,
        labelTypeIds: ["label_1", "label_2"],
        externalId: "my-ext-id",
      })
    );
  });

  it("should use raw componentText format for components", async () => {
    mockUpsertSuccess();
    mockCreateSuccess();

    await createThread({
      customerEmail: "user@example.com",
      markdown: "**Hello** world",
    });

    const call = mockClient.createThread.mock.calls[0]![0];
    expect(call.components).toEqual([{ componentText: { text: "**Hello** world" } }]);
  });

  it("should pass custom thread fields when provided", async () => {
    mockUpsertSuccess();
    mockCreateSuccess({ title: "Bug", priority: 0 });

    await createThread({
      customerEmail: "user@example.com",
      markdown: "Details here",
      impactLevel: "P0",
      app: "web",
      tenantId: "tenant_abc",
      stage: "production",
      reportedFrom: "https://app.example.com/page",
      posthogSession: "https://eu.posthog.com/project/123/replay/session_1",
      sentrySession: "https://sentry.io/replays/replay_1/",
      notionTicket: "https://notion.so/ticket-123",
      githubPr: "https://github.com/org/repo/pull/42",
    });

    const call = mockClient.createThread.mock.calls[0]![0];
    expect(call.threadFields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "impact_level", stringValue: "P0" }),
        expect.objectContaining({ key: "app", stringValue: "web" }),
        expect.objectContaining({ key: "tenant_id", stringValue: "tenant_abc" }),
        expect.objectContaining({ key: "stage", stringValue: "production" }),
        expect.objectContaining({ key: "reported_from", stringValue: "https://app.example.com/page" }),
        expect.objectContaining({ key: "posthog_session", stringValue: "https://eu.posthog.com/project/123/replay/session_1" }),
        expect.objectContaining({ key: "sentry_session", stringValue: "https://sentry.io/replays/replay_1/" }),
        expect.objectContaining({ key: "notion_ticket", stringValue: "https://notion.so/ticket-123" }),
        expect.objectContaining({ key: "github_pr", stringValue: "https://github.com/org/repo/pull/42" }),
      ])
    );
  });

  it("should pass boolean request_feature field", async () => {
    mockUpsertSuccess();
    mockCreateSuccess();

    await createThread({
      customerEmail: "user@example.com",
      markdown: "Feature idea",
      requestFeature: true,
    });

    const call = mockClient.createThread.mock.calls[0]![0];
    expect(call.threadFields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "request_feature", booleanValue: true }),
      ])
    );
  });

  it("should not include threadFields when none are provided", async () => {
    mockUpsertSuccess();
    mockCreateSuccess();

    await createThread({
      customerEmail: "user@example.com",
      markdown: "Simple thread",
    });

    const call = mockClient.createThread.mock.calls[0]![0];
    expect(call.threadFields).toBeUndefined();
  });

  it("should throw with detailed error when upsert fails", async () => {
    mockClient.upsertCustomer.mockResolvedValue({
      data: null,
      error: {
        message: "Invalid email",
        type: "VALIDATION",
        code: "invalid_email",
        fields: [{ field: "email", message: "Email format is invalid", type: "VALIDATION" }],
      },
    });

    await expect(
      createThread({ customerEmail: "bad-email", markdown: "test" })
    ).rejects.toThrow("Failed to upsert customer: Invalid email | type=VALIDATION | code=invalid_email");
  });

  it("should throw with detailed error when createThread fails", async () => {
    mockUpsertSuccess();
    mockClient.createThread.mockResolvedValue({
      data: null,
      error: {
        message: "There was a validation error.",
        type: "VALIDATION",
        fields: [{ field: "components", message: "Text exceeds maximum length", type: "VALIDATION" }],
      },
    });

    await expect(
      createThread({ customerEmail: "user@example.com", markdown: "test" })
    ).rejects.toThrow("fields: components: VALIDATION (Text exceeds maximum length)");
  });
});

describe("upsertThreadField", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  const okResponse = (key: string) => ({
    data: { upsertThreadField: { result: "CREATED", threadField: { id: "tf_1", key, type: "STRING", stringValue: "v", booleanValue: null }, error: null } },
    error: null,
  });

  it("sends the identifier/type input shape and ENUM type for agent_readiness", async () => {
    mockClient.rawRequest.mockResolvedValue(okResponse("agent_readiness"));

    const res = await upsertThreadField({ threadId: "th_1", key: "agent_readiness", value: "ready-for-human" });

    expect(res).toMatchObject({ success: true, key: "agent_readiness", type: "ENUM", result: "CREATED" });
    const call = mockClient.rawRequest.mock.calls[0]![0];
    expect(call.variables.input).toEqual({
      identifier: { threadId: "th_1", key: "agent_readiness" },
      type: "ENUM",
      stringValue: "ready-for-human",
    });
  });

  it("uses BOOL + booleanValue for request_feature", async () => {
    mockClient.rawRequest.mockResolvedValue(okResponse("request_feature"));

    await upsertThreadField({ threadId: "th_1", key: "request_feature", value: "true" });

    const call = mockClient.rawRequest.mock.calls[0]![0];
    expect(call.variables.input).toEqual({
      identifier: { threadId: "th_1", key: "request_feature" },
      type: "BOOL",
      booleanValue: true,
    });
  });

  it("surfaces formatted error details on failure", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: null,
      error: { type: "bad_request", message: "Malformed query", graphqlErrors: [{ message: "bad", path: ["upsertThreadField"], extensions: { code: "BAD_USER_INPUT" } }] },
    });

    await expect(
      upsertThreadField({ threadId: "th_1", key: "impact_level", value: "P2" })
    ).rejects.toThrow("code=BAD_USER_INPUT");
  });
});

describe("updateThreadFields", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("rejects unknown keys before writing anything", async () => {
    await expect(
      updateThreadFields({ threadId: "th_1", fields: [{ key: "not_a_field", value: "x" }] })
    ).rejects.toThrow("Unknown custom field key(s): not_a_field");
    expect(mockClient.rawRequest).not.toHaveBeenCalled();
  });

  it("applies multiple allowlisted fields sequentially", async () => {
    mockClient.rawRequest.mockImplementation((req) => Promise.resolve({
      data: { upsertThreadField: { result: "UPDATED", threadField: { id: "tf", key: req.variables.input.identifier.key, type: "STRING", stringValue: "v", booleanValue: null }, error: null } },
      error: null,
    }));

    const res = await updateThreadFields({
      threadId: "th_1",
      fields: [
        { key: "agent_readiness", value: "ready-for-human" },
        { key: "impact_level", value: "P2" },
      ],
    });

    expect(res.success).toBe(true);
    expect(res.updated).toHaveLength(2);
    expect(res.updated.map((u) => u.type)).toEqual(["ENUM", "ENUM"]);
    expect(mockClient.rawRequest).toHaveBeenCalledTimes(2);
  });

  it("writes triage claim fields with ENUM owner and STRING timestamp", async () => {
    mockClient.rawRequest.mockImplementation((req) => Promise.resolve({
      data: { upsertThreadField: { result: "UPDATED", threadField: { id: "tf", key: req.variables.input.identifier.key, type: req.variables.input.type, stringValue: "v", booleanValue: null }, error: null } },
      error: null,
    }));

    const res = await updateThreadFields({
      threadId: "th_1",
      fields: [
        { key: "triage_owner", value: "local" },
        { key: "triage_claimed_at", value: "2026-08-26T12:40:00Z" },
      ],
    });

    expect(res.updated.map((u) => u.type)).toEqual(["ENUM", "STRING"]);
    const inputs = mockClient.rawRequest.mock.calls.map((c) => c[0].variables.input);
    expect(inputs[0]).toEqual({ identifier: { threadId: "th_1", key: "triage_owner" }, type: "ENUM", stringValue: "local" });
    expect(inputs[1]).toEqual({ identifier: { threadId: "th_1", key: "triage_claimed_at" }, type: "STRING", stringValue: "2026-08-26T12:40:00Z" });
  });
});

describe("deleteThreadField", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("sends the identifier input shape", async () => {
    mockClient.rawRequest.mockResolvedValue({ data: { deleteThreadField: { error: null } }, error: null });

    const res = await deleteThreadField({ threadId: "th_1", key: "triage_owner" });

    expect(res).toEqual({ success: true, threadId: "th_1", key: "triage_owner" });
    const call = mockClient.rawRequest.mock.calls[0]![0];
    expect(call.variables.input).toEqual({ identifier: { threadId: "th_1", key: "triage_owner" } });
  });

  it("throws a formatted error on failure", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { deleteThreadField: { error: { message: "not found", type: "bad_request", code: "field_not_found" } } },
      error: null,
    });

    await expect(deleteThreadField({ threadId: "th_1", key: "triage_owner" })).rejects.toThrow(
      "Failed to delete thread field 'triage_owner'"
    );
  });
});

describe("updateThreadPriority", () => {
  let mockClient: { changeThreadPriority: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { changeThreadPriority: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("calls changeThreadPriority with the numeric priority", async () => {
    mockClient.changeThreadPriority.mockResolvedValue({ data: { id: "th_1" }, error: null });

    const res = await updateThreadPriority({ threadId: "th_1", priority: 0 });

    expect(res).toEqual({ success: true, threadId: "th_1", priority: 0 });
    expect(mockClient.changeThreadPriority).toHaveBeenCalledWith({ threadId: "th_1", priority: 0 });
  });

  it("throws a formatted error on failure", async () => {
    mockClient.changeThreadPriority.mockResolvedValue({ data: null, error: { type: "forbidden", message: "nope" } });

    await expect(updateThreadPriority({ threadId: "th_1", priority: 2 })).rejects.toThrow(
      "Failed to update thread priority: nope | type=forbidden"
    );
  });
});

describe("updateThreadLabels", () => {
  let mockClient: { addLabels: Mock; removeLabels: Mock; rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { addLabels: vi.fn(), removeLabels: vi.fn(), rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("adds labels by type id", async () => {
    mockClient.addLabels.mockResolvedValue({ data: [], error: null });

    const res = await updateThreadLabels({ threadId: "th_1", add: ["lt_1", "lt_2"] });

    expect(res).toEqual({ success: true, added: 2, removed: 0 });
    expect(mockClient.addLabels).toHaveBeenCalledWith({ threadId: "th_1", labelTypeIds: ["lt_1", "lt_2"] });
  });

  it("resolves type ids to applied label instance ids before removing", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: { labels: [
        { id: "lbl_a", labelType: { id: "lt_1" } },
        { id: "lbl_b", labelType: { id: "lt_other" } },
      ] } },
      error: null,
    });
    mockClient.removeLabels.mockResolvedValue({ data: null, error: null });

    const res = await updateThreadLabels({ threadId: "th_1", remove: ["lt_1"] });

    expect(res).toEqual({ success: true, added: 0, removed: 1 });
    expect(mockClient.removeLabels).toHaveBeenCalledWith({ labelIds: ["lbl_a"] });
  });

  it("ignores remove type ids that are not applied", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: { labels: [{ id: "lbl_a", labelType: { id: "lt_1" } }] } },
      error: null,
    });

    const res = await updateThreadLabels({ threadId: "th_1", remove: ["lt_not_applied"] });

    expect(res).toEqual({ success: true, added: 0, removed: 0 });
    expect(mockClient.removeLabels).not.toHaveBeenCalled();
  });
});

describe("thread links", () => {
  let mockClient: { rawRequest: Mock };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  const mockPlainLink = (overrides: Record<string, unknown> = {}) => ({
    __typename: "PlainThreadThreadLink",
    id: "tl_1",
    threadId: "th_1",
    title: "Duplicate report",
    url: "https://app.plain.com/thread/th_2",
    status: "TODO",
    sourceType: "plain",
    sourceId: "th_2",
    description: null,
    createdAt: { iso8601: "2024-01-01T00:00:00Z" },
    updatedAt: { iso8601: "2024-01-01T00:00:00Z" },
    plainThreadId: "th_2",
    ...overrides,
  });

  const createOk = (link: Record<string, unknown>) => ({
    data: { createThreadLink: { threadLink: link, error: null } },
    error: null,
  });

  it("links two Plain threads and returns the parsed link", async () => {
    mockClient.rawRequest.mockResolvedValue(createOk(mockPlainLink()));

    const res = await linkThreads({ threadId: "th_1", linkedThreadId: "th_2" });

    expect(res.success).toBe(true);
    expect(res.threadId).toBe("th_1");
    expect(res.threadLink).toMatchObject({
      id: "tl_1",
      type: "PlainThreadThreadLink",
      ownerThreadId: "th_1",
      linkedThreadId: "th_2",
      status: "TODO",
    });
    const call = mockClient.rawRequest.mock.calls[0]![0];
    expect(call.variables.input).toEqual({
      threadId: "th_1",
      plainThread: { plainThreadId: "th_2" },
    });
  });

  it("resolves both sides from refs before creating the link", async () => {
    mockClient.rawRequest
      .mockResolvedValueOnce({ data: { threadByRef: { id: "th_1" } }, error: null })
      .mockResolvedValueOnce({ data: { threadByRef: { id: "th_2" } }, error: null })
      .mockResolvedValueOnce(createOk(mockPlainLink()));

    const res = await linkThreads({ threadRef: "T-510", linkedThreadRef: "T-511" });

    expect(res.threadId).toBe("th_1");
    const mutation = mockClient.rawRequest.mock.calls[2]![0];
    expect(mutation.variables.input).toEqual({
      threadId: "th_1",
      plainThread: { plainThreadId: "th_2" },
    });
  });

  it("sends the linearIssue shape for Linear targets", async () => {
    mockClient.rawRequest.mockResolvedValue(
      createOk(
        mockPlainLink({
          __typename: "LinearIssueThreadLink",
          plainThreadId: null,
          linearIssueId: "lin_1",
          linearIssueIdentifier: "ORB-42",
        })
      )
    );

    const res = await linkThreads({
      threadId: "th_1",
      linearIssueId: "lin_1",
      linearIssueUrl: "https://linear.app/orbit/issue/ORB-42",
    });

    expect(res.threadLink.linearIssueIdentifier).toBe("ORB-42");
    expect(res.threadLink.linkedThreadId).toBeUndefined();
    const call = mockClient.rawRequest.mock.calls[0]![0];
    expect(call.variables.input).toEqual({
      threadId: "th_1",
      linearIssue: { linearIssueId: "lin_1", linearIssueUrl: "https://linear.app/orbit/issue/ORB-42" },
    });
  });

  it("rejects a call with no link target", async () => {
    await expect(linkThreads({ threadId: "th_1" })).rejects.toThrow("Provide a link target");
    expect(mockClient.rawRequest).not.toHaveBeenCalled();
  });

  it("rejects more than one link target", async () => {
    await expect(
      linkThreads({ threadId: "th_1", linkedThreadId: "th_2", jiraIssueId: "jira_1" })
    ).rejects.toThrow("only one link target");
  });

  it("rejects a Linear target missing its url", async () => {
    await expect(linkThreads({ threadId: "th_1", linearIssueId: "lin_1" })).rejects.toThrow(
      "linearIssueId and linearIssueUrl"
    );
  });

  it("rejects linking a thread to itself", async () => {
    await expect(linkThreads({ threadId: "th_1", linkedThreadId: "th_1" })).rejects.toThrow(
      "cannot be linked to itself"
    );
    expect(mockClient.rawRequest).not.toHaveBeenCalled();
  });

  it("surfaces mutation errors from createThreadLink", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        createThreadLink: {
          threadLink: null,
          error: { message: "Already linked", type: "bad_request", code: "already_exists" },
        },
      },
      error: null,
    });

    await expect(linkThreads({ threadId: "th_1", linkedThreadId: "th_2" })).rejects.toThrow(
      "code=already_exists"
    );
  });

  it("lists links for a thread", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: {
          id: "th_1",
          links: {
            edges: [{ node: mockPlainLink() }],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
      error: null,
    });

    const res = await getThreadLinks({ threadId: "th_1" });

    expect(res.threadId).toBe("th_1");
    expect(res.links).toHaveLength(1);
    expect(res.links[0]!.linkedThreadId).toBe("th_2");
    expect(res.hasNextPage).toBe(false);
    expect(mockClient.rawRequest.mock.calls[0]![0].variables).toEqual({
      threadId: "th_1",
      first: 25,
    });
  });

  it("reports the owner thread so the far end of a link is resolvable", async () => {
    // Read from thread th_2, the far end: the same record comes back, with
    // linkedThreadId pointing at th_2 itself and ownerThreadId at th_1.
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: {
          id: "th_2",
          links: {
            edges: [{ node: mockPlainLink() }],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
      error: null,
    });

    const res = await getThreadLinks({ threadId: "th_2" });
    const link = res.links[0]!;
    const farEnd = link.linkedThreadId === "th_2" ? link.ownerThreadId : link.linkedThreadId;

    expect(link.ownerThreadId).toBe("th_1");
    expect(farEnd).toBe("th_1");
  });

  it("deletes a link by its own id", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { deleteThreadLink: { error: null } },
      error: null,
    });

    const res = await unlinkThread({ threadLinkId: "tl_1" });

    expect(res).toEqual({ success: true, threadLinkId: "tl_1" });
    expect(mockClient.rawRequest.mock.calls[0]![0].variables).toEqual({
      input: { threadLinkId: "tl_1" },
    });
  });

  it("surfaces mutation errors from deleteThreadLink", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        deleteThreadLink: {
          error: { message: "Not found", type: "not_found", code: "thread_link_not_found" },
        },
      },
      error: null,
    });

    await expect(unlinkThread({ threadLinkId: "tl_missing" })).rejects.toThrow(
      "code=thread_link_not_found"
    );
  });

  it("exposes links on getThread", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        thread: createMockThread({
          timelineEntries: { edges: [] },
          links: { edges: [{ node: mockPlainLink() }] },
        }),
      },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.links).toHaveLength(1);
    expect(result.links[0]).toMatchObject({ id: "tl_1", linkedThreadId: "th_2" });
  });

  it("returns an empty links array when a thread has none", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: { thread: createMockThread({ timelineEntries: { edges: [] } }) },
      error: null,
    });

    const result = await getThread({ threadId: "thread_123" });

    expect(result.links).toEqual([]);
  });
});

describe("changeThreadCustomer", () => {
  let mockClient: { rawRequest: Mock; getCustomerByEmail: Mock; upsertCustomer: Mock };

  const movedThread = (customer: Record<string, unknown>) => ({
    data: { changeThreadCustomer: { thread: { id: "th_1", ref: "T-510", customer }, error: null } },
    error: null,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = { rawRequest: vi.fn(), getCustomerByEmail: vi.fn(), upsertCustomer: vi.fn() };
    (getPlainClient as Mock).mockReturnValue(mockClient);
  });

  it("moves a thread to a customer given by id", async () => {
    mockClient.rawRequest.mockResolvedValue(
      movedThread({ id: "c_2", fullName: "New Owner", email: { email: "owner@example.com" } })
    );

    const res = await changeThreadCustomer({ threadId: "th_1", customerId: "c_2" });

    expect(mockClient.rawRequest.mock.calls[0]![0].variables).toEqual({
      input: { threadId: "th_1", customerId: "c_2" },
    });
    expect(res).toEqual({
      success: true,
      threadId: "th_1",
      threadRef: "T-510",
      customer: { id: "c_2", fullName: "New Owner", email: "owner@example.com" },
      customerCreated: false,
    });
    expect(mockClient.getCustomerByEmail).not.toHaveBeenCalled();
  });

  it("resolves a thread ref and a known email", async () => {
    mockClient.rawRequest
      .mockResolvedValueOnce({ data: { threadByRef: { id: "th_1" } }, error: null })
      .mockResolvedValueOnce(movedThread({ id: "c_2", fullName: "New Owner", email: null }));
    mockClient.getCustomerByEmail.mockResolvedValue({ data: { id: "c_2" }, error: null });

    const res = await changeThreadCustomer({ threadRef: "T-510", customerEmail: "owner@example.com" });

    expect(mockClient.getCustomerByEmail).toHaveBeenCalledWith({ email: "owner@example.com" });
    expect(mockClient.rawRequest.mock.calls[1]![0].variables).toEqual({
      input: { threadId: "th_1", customerId: "c_2" },
    });
    expect(res.customer.email).toBeNull();
    expect(mockClient.upsertCustomer).not.toHaveBeenCalled();
  });

  it("refuses an unknown email and does not move the thread", async () => {
    mockClient.getCustomerByEmail.mockResolvedValue({ data: null, error: null });

    await expect(
      changeThreadCustomer({ threadId: "th_1", customerEmail: "typo@example.com" })
    ).rejects.toThrow("createCustomerIfMissing");
    expect(mockClient.upsertCustomer).not.toHaveBeenCalled();
    expect(mockClient.rawRequest).not.toHaveBeenCalled();
  });

  it("creates the customer for an unknown email when asked", async () => {
    mockClient.getCustomerByEmail.mockResolvedValue({ data: null, error: null });
    mockClient.upsertCustomer.mockResolvedValue({ data: { customer: { id: "c_new" } }, error: null });
    mockClient.rawRequest.mockResolvedValue(
      movedThread({ id: "c_new", fullName: "New Person", email: { email: "new@example.com" } })
    );

    const res = await changeThreadCustomer({
      threadId: "th_1",
      customerEmail: "new@example.com",
      createCustomerIfMissing: true,
      customerFullName: "New Person",
    });

    expect(mockClient.rawRequest.mock.calls[0]![0].variables).toEqual({
      input: { threadId: "th_1", customerId: "c_new" },
    });
    expect(res.customerCreated).toBe(true);
  });

  it("needs exactly one way to name the customer", async () => {
    await expect(changeThreadCustomer({ threadId: "th_1" })).rejects.toThrow(
      "Provide customerId or customerEmail."
    );
    await expect(
      changeThreadCustomer({ threadId: "th_1", customerId: "c_2", customerEmail: "a@example.com" })
    ).rejects.toThrow("only one");
  });

  it("surfaces mutation errors from changeThreadCustomer", async () => {
    mockClient.rawRequest.mockResolvedValue({
      data: {
        changeThreadCustomer: {
          thread: null,
          error: { message: "Not found", type: "not_found", code: "customer_not_found" },
        },
      },
      error: null,
    });

    await expect(changeThreadCustomer({ threadId: "th_1", customerId: "c_missing" })).rejects.toThrow(
      "code=customer_not_found"
    );
  });
});
