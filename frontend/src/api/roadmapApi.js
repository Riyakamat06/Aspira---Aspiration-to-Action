
import apiClient from "./apiClient";

const roadmapApi = {
  // Get questions for roadmap intake
  getIntakeQuestions: () =>
    apiClient.get("/roadmaps/intake/questions"),

  // Generate a new roadmap
  generateRoadmap: (answers, dreamId = null) =>
    apiClient.post("/roadmaps/generate", {
      answers,
      ...(dreamId ? { dream_id: dreamId } : {}),
    }),

  // Regenerate an existing roadmap
  regenerateRoadmap: (roadmapId, feedback, keepCompleted = true) =>
    apiClient.post(`/roadmaps/${roadmapId}/regenerate`, {
      feedback,
      keep_completed: keepCompleted,
    }),

  // Get all roadmaps
  getRoadmaps: (dreamId = null) =>
    apiClient.get(
      dreamId
        ? `/roadmaps?dream_id=${encodeURIComponent(dreamId)}`
        : "/roadmaps"
    ),

  // Get one roadmap
  getRoadmap: (roadmapId) =>
    apiClient.get(`/roadmaps/${roadmapId}`),

  // Delete roadmap
  deleteRoadmap: (roadmapId) =>
    apiClient.delete(`/roadmaps/${roadmapId}`),

  // Get roadmap readiness
  getReadiness: (dreamId) =>
    apiClient.get(`/roadmaps/readiness/${dreamId}`),

  // Preview roadmap re-planning
  previewReplan: (roadmapId) =>
    apiClient.get(`/roadmaps/${roadmapId}/replan`),

  // Apply confirmed re-planning
  applyReplan: (roadmapId) =>
    apiClient.post(`/roadmaps/${roadmapId}/replan`, {}),
};

export default roadmapApi;
