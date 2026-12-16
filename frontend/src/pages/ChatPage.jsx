
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import chatApi from "../api/chatApi";
import useAuth from "../hooks/useAuth";

const suggestions = [
  "How can I become a Web Developer?",
  "What skills are required for Data Science?",
  "Suggest projects for beginners.",
  "How should I prepare for placements?",
];

const welcomeMessage = {
  role: "assistant",
  text: "Hello! 👋 Welcome to ASPIRA Career Assistant. I'm here to help you explore career paths, learn new skills and plan your future. What would you like to know?",
  sources: [],
  tools_used: [],
};

function getHistoryMessages(response) {
  const data = response?.data ?? response;

  const history = Array.isArray(data)
    ? data
    : data?.messages ||
      data?.history ||
      data?.chats ||
      [];

  if (!Array.isArray(history)) return [];

  const result = [];

  history.forEach((item, index) => {
    if (!item) return;

    if (item.user_message || item.assistant_response) {
      if (item.user_message) {
        result.push({
          id: `${index}-user`,
          role: "user",
          text: item.user_message,
        });
      }

      if (item.assistant_response) {
        result.push({
          id: `${index}-assistant`,
          role: "assistant",
          text: item.assistant_response,
          sources: item.sources || [],
          tools_used: item.tools_used || [],
        });
      }

      return;
    }

    const role =
      item.role || item.sender || item.message_role;

    const text =
      item.text || item.content || item.message;

    if (text && ["user", "assistant"].includes(role)) {
      result.push({
        id: item.id || item._id || `${index}-${role}`,
        role,
        text,
        sources: Array.isArray(item.sources)
          ? item.sources
          : [],
        tools_used: Array.isArray(item.tools_used)
          ? item.tools_used
          : [],
      });
    }
  });

  return result;
}

function ChatPage() {
  const navigate = useNavigate();
  const messagesEndRef = useRef(null);
  const { userId } = useAuth();

  const [messages, setMessages] = useState([
    welcomeMessage,
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      if (!userId) {
        setMessages([welcomeMessage]);
        setIsLoadingHistory(false);
        return;
      }

      try {
        setIsLoadingHistory(true);
        setError("");

        const response = await chatApi.getChatHistory();

        if (cancelled) return;

        const historyMessages = getHistoryMessages(response);

        setMessages(
          historyMessages.length
            ? [welcomeMessage, ...historyMessages]
            : [welcomeMessage]
        );
      } catch (err) {
        if (!cancelled) {
          setMessages([welcomeMessage]);
          setError(
            err.message || "Unable to load previous chat messages."
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingHistory(false);
        }
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isTyping]);

  const sendMessage = async (message = input) => {
    const question = message.trim();

    if (!question || isTyping || isLoadingHistory) return;

    if (!userId) {
      setError("Please log in to use ASPIRA Career Assistant.");
      return;
    }

    setError("");
    setInput("");

    setMessages((previous) => [
      ...previous,
      {
        id: `user-${Date.now()}`,
        role: "user",
        text: question,
      },
    ]);

    setIsTyping(true);

    try {
      const response = await chatApi.sendMessage(question);
      const data = response?.data ?? response;

      const reply =
        data?.reply ||
        data?.response ||
        data?.message ||
        data?.answer ||
        data?.content;

      if (!reply) {
        throw new Error("No reply was returned by the chat service.");
      }

      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          text:
            typeof reply === "string"
              ? reply
              : JSON.stringify(reply),
          sources: Array.isArray(data?.sources)
            ? data.sources
            : [],
          tools_used: Array.isArray(data?.tools_used)
            ? data.tools_used
            : [],
        },
      ]);
    } catch (err) {
      setError(
        err.message ||
          "Unable to connect to ASPIRA AI. Please try again."
      );
    } finally {
      setIsTyping(false);
    }
  };

  const clearChat = () => {
    setMessages([welcomeMessage]);
    setInput("");
    setError("");
  };

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <button
          type="button"
          style={styles.back}
          onClick={() => navigate("/dreams")}
        >
          ← Back to Dashboard
        </button>

        <header style={styles.header}>
          <div style={styles.avatar}>✧</div>

          <div>
            <span style={styles.eyebrow}>
              ASPIRA CAREER ASSISTANT
            </span>
            <h1>Your Career Companion</h1>
            <p style={styles.subtitle}>
              Explore possibilities. Discover skills. Plan your future.
            </p>
          </div>
        </header>

        <section style={styles.chatCard}>
          <div style={styles.chatHeader}>
            <div style={styles.botInfo}>
              <div style={styles.smallHeaderAvatar}>✧</div>
              <div>
                <strong>ASPIRA AI Assistant</strong>
                <p>Career guidance companion</p>
              </div>
            </div>

            <div style={styles.headerActions}>
              <span style={styles.online}>● Assistant</span>
              <button
                type="button"
                style={styles.clearButton}
                onClick={clearChat}
                disabled={isTyping}
              >
                Clear view
              </button>
            </div>
          </div>

          <div style={styles.messages}>
            {isLoadingHistory && (
              <p style={styles.loading}>
                Loading your previous conversations...
              </p>
            )}

            {messages.map((message) => (
              <div
                key={message.id || `${message.role}-${message.text}`}
                style={{
                  ...styles.messageRow,
                  justifyContent:
                    message.role === "user"
                      ? "flex-end"
                      : "flex-start",
                }}
              >
                {message.role === "assistant" && (
                  <div style={styles.smallAvatar}>✧</div>
                )}

                <div
                  style={{
                    ...styles.messageGroup,
                    alignItems:
                      message.role === "user"
                        ? "flex-end"
                        : "flex-start",
                  }}
                >
                  <div
                    style={{
                      ...styles.bubble,
                      ...(message.role === "user"
                        ? styles.userBubble
                        : styles.assistantBubble),
                    }}
                  >
                    {message.text}
                  </div>

                  {message.role === "assistant" &&
                    message.sources?.length > 0 && (
                      <div style={styles.sources}>
                        <strong>📚 Sources</strong>

                        {message.sources.map((source, index) => (
                          <a
                            key={source.id || index}
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={styles.sourceLink}
                          >
                            {source.title || "Source"} ↗
                          </a>
                        ))}
                      </div>
                    )}

                  {message.role === "assistant" &&
                    message.tools_used?.length > 0 && (
                      <small style={styles.tools}>
                        Tools used: {message.tools_used.join(", ")}
                      </small>
                    )}
                </div>
              </div>
            ))}

            {isTyping && (
              <div style={styles.messageRow}>
                <div style={styles.smallAvatar}>✧</div>
                <div style={styles.typingBubble}>
                  ASPIRA is thinking...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {error && (
            <div style={styles.error} role="alert">
              ⚠️ {error}
            </div>
          )}

          {messages.length === 1 && !isLoadingHistory && (
            <div style={styles.suggestions}>
              <p style={styles.suggestionTitle}>✨ Try asking:</p>

              <div style={styles.suggestionList}>
                {suggestions.map((suggestion) => (
                  <button
                    type="button"
                    key={suggestion}
                    style={styles.suggestion}
                    onClick={() => sendMessage(suggestion)}
                    disabled={isTyping}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            style={styles.inputArea}
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage();
            }}
          >
            <input
              style={styles.input}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask anything about your career..."
              disabled={isTyping || isLoadingHistory}
            />

            <button
              type="submit"
              style={styles.sendButton}
              disabled={
                !input.trim() || isTyping || isLoadingHistory
              }
            >
              Send ↑
            </button>
          </form>
        </section>

        <p style={styles.disclaimer}>
          ASPIRA AI Career Assistant – Your companion for career
          planning and skill development.
        </p>
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #f7f6ff, #f4f6fc)",
    padding: "35px 20px",
  },
  container: {
    maxWidth: "900px",
    margin: "0 auto",
  },
  back: {
    border: "none",
    background: "transparent",
    color: "#6558d3",
    fontWeight: "600",
    cursor: "pointer",
    marginBottom: "25px",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "18px",
    marginBottom: "25px",
  },
  avatar: {
    width: "60px",
    height: "60px",
    background: "linear-gradient(135deg, #887ce9, #5144bd)",
    color: "white",
    borderRadius: "17px",
    display: "grid",
    placeItems: "center",
    fontSize: "30px",
    flexShrink: 0,
  },
  eyebrow: {
    color: "#6558d3",
    fontSize: "11px",
    fontWeight: "700",
    letterSpacing: "2px",
  },
  subtitle: {
    color: "#85869a",
    fontSize: "13px",
    lineHeight: 1.6,
  },
  chatCard: {
    background: "white",
    border: "1px solid #ececf4",
    borderRadius: "18px",
    overflow: "hidden",
    boxShadow: "0 8px 30px rgba(50,40,100,0.06)",
  },
  chatHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    padding: "20px 25px",
    borderBottom: "1px solid #eeeeF5",
  },
  botInfo: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  smallHeaderAvatar: {
    width: "40px",
    height: "40px",
    borderRadius: "13px",
    background: "#eeedff",
    color: "#6558d3",
    display: "grid",
    placeItems: "center",
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: "15px",
  },
  online: {
    color: "#299b72",
    fontSize: "12px",
  },
  clearButton: {
    border: "1px solid #e8e4fa",
    background: "#faf9ff",
    color: "#6558d3",
    padding: "8px 12px",
    borderRadius: "9px",
    cursor: "pointer",
  },
  messages: {
    minHeight: "300px",
    maxHeight: "450px",
    overflowY: "auto",
    padding: "25px",
    display: "flex",
    flexDirection: "column",
    gap: "18px",
    background: "#fcfcff",
  },
  loading: {
    textAlign: "center",
    color: "#85869a",
    fontSize: "13px",
  },
  messageRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: "10px",
  },
  messageGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    maxWidth: "85%",
  },
  smallAvatar: {
    width: "30px",
    height: "30px",
    borderRadius: "10px",
    background: "#eeedff",
    color: "#6558d3",
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
  },
  bubble: {
    padding: "13px 16px",
    borderRadius: "13px",
    fontSize: "14px",
    lineHeight: 1.8,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  assistantBubble: {
    background: "#f0efff",
    color: "#42415c",
    borderTopLeftRadius: "3px",
  },
  userBubble: {
    background: "linear-gradient(135deg, #7567df, #5144bd)",
    color: "white",
    borderTopRightRadius: "3px",
  },
  sources: {
    background: "#f8f7ff",
    border: "1px solid #e8e4fa",
    borderRadius: "10px",
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    fontSize: "12px",
    color: "#5144bd",
  },
  sourceLink: {
    color: "#6558d3",
    textDecoration: "none",
    overflowWrap: "anywhere",
  },
  tools: {
    color: "#85869a",
    fontSize: "11px",
  },
  typingBubble: {
    background: "#f0efff",
    color: "#85869a",
    padding: "12px 15px",
    borderRadius: "12px",
    fontSize: "12px",
  },
  suggestions: {
    padding: "18px 22px",
    borderTop: "1px solid #eeeeF5",
  },
  suggestionTitle: {
    color: "#5144bd",
    fontSize: "13px",
    fontWeight: "600",
  },
  suggestionList: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  suggestion: {
    padding: "9px 12px",
    border: "1px solid #e4e1fa",
    borderRadius: "20px",
    background: "white",
    color: "#6558d3",
    fontSize: "12px",
    cursor: "pointer",
  },
  inputArea: {
    display: "flex",
    gap: "10px",
    padding: "18px",
    borderTop: "1px solid #eeeeF5",
  },
  input: {
    flex: 1,
    minWidth: 0,
    border: "1px solid #dedee9",
    borderRadius: "10px",
    padding: "13px",
    fontSize: "14px",
  },
  sendButton: {
    border: "none",
    borderRadius: "10px",
    padding: "0 20px",
    background: "#6558d3",
    color: "white",
    fontWeight: "600",
    cursor: "pointer",
  },
  error: {
    margin: "12px 20px",
    padding: "12px",
    background: "#fff0f0",
    color: "#c0392b",
    borderRadius: "9px",
    fontSize: "13px",
  },
  disclaimer: {
    textAlign: "center",
    color: "#85869a",
    fontSize: "12px",
    marginTop: "18px",
  },
};

export default ChatPage;
