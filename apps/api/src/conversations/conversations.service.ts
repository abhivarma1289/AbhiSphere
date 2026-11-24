import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CHAT_PROVIDER,
  type ChatMessage,
  type ChatProvider,
} from '../ai/providers/chat-provider';
import {
  Conversation,
  ConversationDocument,
  StoredMessage,
} from './schemas/conversation.schema';

/** How many of the LATEST messages we send to the AI each turn (the context window). */
const HISTORY_LIMIT = 20;

const SYSTEM_PROMPT =
  "You are AbhiSphere's personal assistant. Be friendly, clear and concise. " +
  'Use markdown (lists, bold) when it helps readability.';

/** First words of the first message → chat title (an AI-generated title comes later). */
function titleFrom(message: string): string {
  const oneLine = message.replace(/\s+/g, ' ').trim();
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}…` : oneLine;
}

@Injectable()
export class ConversationsService {
  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<ConversationDocument>,
    @Inject(CHAT_PROVIDER) private readonly chat: ChatProvider,
  ) {}

  // ─────────────── plumbing: list / open / delete ───────────────

  /** Sidebar list — titles only, NOT the messages (could be huge). */
  list(userId: string) {
    return this.conversationModel
      .find({ userId })
      .select('title createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
  }

  async findOne(userId: string, id: string) {
    const doc = await this.conversationModel
      .findOne({ _id: id, userId })
      .lean();
    if (!doc) throw new NotFoundException('Conversation not found');
    return doc;
  }

  /** Real delete — gone from the database, not just hidden. */
  async remove(userId: string, id: string) {
    const res = await this.conversationModel.deleteOne({ _id: id, userId });
    if (res.deletedCount === 0)
      throw new NotFoundException('Conversation not found');
    return { ok: true };
  }

  async removeAll(userId: string) {
    const res = await this.conversationModel.deleteMany({ userId });
    return { deleted: res.deletedCount };
  }

  /**
   * Saves MY message. New chat (no id) → creates the conversation.
   * Runs BEFORE streaming starts, so a wrong id is a normal 404 (not a broken stream).
   */
  async addUserMessage(
    userId: string,
    conversationId: string | undefined,
    content: string,
  ) {
    const message = { role: 'user' as const, content, createdAt: new Date() };

    if (!conversationId) {
      return this.conversationModel.create({
        userId,
        title: titleFrom(content),
        messages: [message],
      });
    }

    const doc = await this.conversationModel.findOneAndUpdate(
      { _id: conversationId, userId }, // 🔒 only MY conversation
      { $push: { messages: message } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Conversation not found');
    return doc;
  }

  // ─────────────── 🧠 AI part — YOUR TODOs ───────────────

  /**
   * Stored messages → what we send to the AI (playground 09's `history`).
   * Only the LAST `HISTORY_LIMIT` messages — so cost and size stop growing forever.
   */
  buildContext(messages: StoredMessage[]): ChatMessage[] {
    return messages.slice(-HISTORY_LIMIT).map((message) => ({
      role: message.role,
      content: message.content,
    }));
  }

  /**
   * Streams the AI's reply piece by piece, then SAVES the full reply in the conversation.
   * The controller does `for await (const piece of streamReply(...))` → sends each piece as SSE.
   */
  async *streamReply(
    userId: string,
    conversation: { _id: unknown; messages: StoredMessage[] },
  ): AsyncGenerator<string> {
    // a) Build conversation context
    const messages = this.buildContext(conversation.messages);

    // b) Store the complete AI response
    let full = '';

    try {
      // c) Stream response from AI
      for await (const piece of this.chat.stream({
        system: SYSTEM_PROMPT,
        messages,
      })) {
        full += piece;
        yield piece;
      }
    } finally {
      // d) Save response even if streaming is interrupted
      if (full) {
        await this.conversationModel.updateOne(
          {
            _id: conversation._id,
            userId,
          },
          {
            $push: {
              messages: {
                role: 'assistant',
                content: full,
                createdAt: new Date(),
              },
            },
          },
        );
      }
    }
  }
}
