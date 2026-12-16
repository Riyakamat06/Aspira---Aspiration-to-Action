
import { useEffect, useRef, useState } from "react";
import chatApi from "../api/chatApi";
import "./ChatWindow.css";

function unwrapResponse(response) {
  return response?.data ?? response;
}

function ChatWindow({ dreamId = null }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [conversationId, setConversationId] = useState(null);
  const [error, setError] = useState("");

  const bottomRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      try {
        setHistoryLoading(true);

        const response = await chatApi.getChatHistory();
        const data = unwrapResponse(response);

        const history = Array.isArray(data)
          ? data
          : data?.messages || data?.history || [];

        if (cancelled) return;

        setConversationId(
          data?.conversation_id ||
          data?.conversationId ||
          null
        );

        setMessages(
          history.map((item, index) => ({
            id: item.id || item._id || index,
            role:
              item.role === "user" || item.sender === "user"
                ? "user"
                : "assistant",
            content:
              item.content ||
              item.message ||
              item.reply ||
              "",
          })).filter((item) => item.content)
        );
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load chat history.");
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    }

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, loading]);

  const sendMessage = async (event) => {
    event.preventDefault();

    const text = input.trim();

    if (!text || loading) return;

    setError("");
    setInput("");

    setMessages((previous) => [
      ...previous,
      {
        id: `user-${Date.now()}`,
        role: "user",
        content: text,
      },
    ]);

    setLoading(true);

    try {
      const response = await chatApi.sendMessage(
        text,
        dreamId,
        conversationId
      );

      const data = unwrapResponse(response);

      const reply =
        data?.reply ||
        data?.response ||
        data?.message ||
        data?.answer ||
        data?.content;

      const newConversationId =
        data?.conversation_id ||
        data?.conversationId ||
        data?.conversation?.id;

      if (newConversationId) {
        setConversationId(newConversationId);
      }

      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content:
            typeof reply === "string"
              ? reply
              : "The server returned an unexpected response.",
        },
      ]);
    } catch (err) {
      setError(
        err.message || "Unable to send your message. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const clearChat = () => {
    setMessages([]);
    setError("");
  };

  return (
    <div className="chat-window">
      <div className="chat-header">
        <div className="chat-avatar">✦</div>

        <div>
          <h3>ASPIRA AI Assistant</h3>
          <span>Career guidance companion</span>
        </div>

        <span className="online-dot"></span>

        <button
          type="button"
          onClick={clearChat}
          disabled={loading}
        >
          Clear
        </button>
      </div>

      <div className="chat-messages">
        {historyLoading && (
          <div className="message assistant">
            <div className="message-bubble">
              Loading chat history...
            </div>
          </div>
        )}

        {!historyLoading && messages.length === 0 && (
          <div className="message assistant">
            <div className="message-bubble">
              Hello! 👋 Welcome to ASPIRA. What career goal can I help you with today?
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`message ${message.role}`}
          >
            <div className="message-bubble">
              {message.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="message assistant">
            <div className="message-bubble typing">
              Thinking...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <p role="alert" className="chat-error">
          {error}
        </p>
      )}

      <form
        className="chat-input-area"
        onSubmit={sendMessage}
      >
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about your career..."
          disabled={loading || historyLoading}
        />

        <button
          type="submit"
          disabled={loading || historyLoading || !input.trim()}
        >
          ➤
        </button>
      </form>
    </div>
  );
}

export default ChatWindow;
