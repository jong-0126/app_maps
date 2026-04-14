import { API_BASE_URL } from "../config/env";
import type {
  AddressCandidate,
  SavedSchedule,
  TravelPriority,
  TripPlan,
} from "../types/naver";

type JsonResponse<T> = {
  ok: boolean;
  data?: T;
  error?: string;
};

async function requestJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  const payload = (await response.json()) as JsonResponse<T>;

  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(payload.error || "네이버 API 응답을 불러오지 못했습니다.");
  }

  return payload.data;
}

export function searchAddress(query: string) {
  return requestJson<AddressCandidate[]>(
    `/api/geocode?query=${encodeURIComponent(query.trim())}`
  );
}

export function requestDrivePlan(input: {
  origin: AddressCandidate;
  destination: AddressCandidate;
  arrivalAt: string;
  bufferMinutes: number;
  priority: TravelPriority;
}) {
  const params = new URLSearchParams({
    startLng: String(input.origin.coordinate.longitude),
    startLat: String(input.origin.coordinate.latitude),
    goalLng: String(input.destination.coordinate.longitude),
    goalLat: String(input.destination.coordinate.latitude),
    arrivalAt: input.arrivalAt,
    bufferMinutes: String(input.bufferMinutes),
    priority: input.priority,
    originTitle: input.origin.title,
    destinationTitle: input.destination.title,
  });

  return requestJson<TripPlan>(`/api/drive-plan?${params.toString()}`);
}

export function checkApiHealth() {
  return requestJson<{ configured: boolean; service: string }>("/health");
}

export function createSavedSchedule(input: {
  title: string;
  origin: AddressCandidate;
  destination: AddressCandidate;
  arrivalAt: string;
  bufferMinutes: number;
}): SavedSchedule {
  return {
    id: `schedule-${Date.now().toString(36)}`,
    title: input.title,
    origin: input.origin,
    destination: input.destination,
    arrivalAt: input.arrivalAt,
    bufferMinutes: input.bufferMinutes,
  };
}
