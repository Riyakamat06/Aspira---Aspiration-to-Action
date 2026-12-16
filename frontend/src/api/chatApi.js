
import apiClient from "./apiClient";

const chatApi = {
  // Send a message to the chatbot
  sendMessage: (message, dreamId = null) =>
    apiClient.post("/chat", {
      message,
      ...(dreamId ? { dream_id: dreamId } : {}),
    }),

  // Get previous chat messages
  getChatHistory: () =>
    apiClient.get("/chat/history"),

  // Send a message using streaming
  streamMessage: (message, dreamId = null) =>
    apiClient.post("/chat/stream", {
      message,
      ...(dreamId ? { dream_id: dreamId } : {}),
    }),
};

export default chatApi;
