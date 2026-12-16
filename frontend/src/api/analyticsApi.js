
import apiClient from "./apiClient";

const analyticsApi = {
  // Get overall progress
  getOverallProgress: () =>
    apiClient.get("/analytics/progress"),

  // Get weekly progress for a specific dream
  getWeeklyProgress: (dreamId) =>
    apiClient.get(`/analytics/weekly/${dreamId}`),

  // Get roadmap progress
  getRoadmapProgress: (roadmapId) =>
    apiClient.get(`/analytics/roadmap/${roadmapId}`),

  // Get completed and pending task statistics
  getTaskStatistics: () =>
    apiClient.get("/analytics/task-statistics"),

  // Get dashboard summary
  getDashboardSummary: () =>
    apiClient.get("/analytics/dashboard"),
};

export default analyticsApi;
